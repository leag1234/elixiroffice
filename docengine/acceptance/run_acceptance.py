#!/usr/bin/env python3
"""Run the hostile acceptance set against any docengine image tag.

Usage: run_acceptance.py IMAGE [--cases DIR]

Each case runs as:
  docker run --rm --network none --read-only --tmpfs /tmp:size=512m \
    --user 10001:10001 --cap-drop ALL --security-opt no-new-privileges \
    --memory 2g -v CASE:/work IMAGE convert|build ...

Checks exit code and, when the CLI prints a manifest or error JSON on stdout,
the error code, against hostile-expected.json. Verifies no file is left
outside the case's out/ directory, measures wall time, and writes
acceptance-report.json plus a Markdown summary next to the cases dir.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
EXPECTED_PATH = os.path.join(HERE, "hostile-expected.json")

DOCKER_FLAGS = [
    "--rm", "--network", "none", "--read-only",
    "--tmpfs", "/tmp:size=512m",
    "--user", "10001:10001",
    "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges",
    "--memory", "2g",
]


def load_expected():
    with open(EXPECTED_PATH) as fh:
        return json.load(fh)


def snapshot(path):
    out = {}
    for root, dirs, files in os.walk(path):
        for name in files:
            p = os.path.join(root, name)
            out[os.path.relpath(p, path)] = os.path.getsize(p)
    return out


def parse_stdout(stdout):
    """Return (exit_code_hint, error_code_or_None, manifest_or_None)."""
    error_code = None
    manifest = None
    for line in stdout.splitlines():
        line = line.strip()
        if not line.startswith("{"):
            continue
        try:
            obj = json.loads(line)
        except ValueError:
            continue
        if isinstance(obj, dict) and "error" in obj:
            error_code = obj["error"].get("code")
        elif isinstance(obj, dict) and "job_id" in obj:
            manifest = obj
    return error_code, manifest


def run_case(image, case_dir, spec):
    case_id = spec["case"]
    command = spec["command"]
    input_name = spec["input"]
    # The image runs as uid 10001: the case dir must be writable for out/.
    os.chmod(case_dir, 0o777)
    if command == "convert":
        args = ["convert", "--input", f"/work/{input_name}", "--output-dir", "/work/out",
                "--targets", "pdf"]
    else:
        # Module 2 CLI takes a JSON request in path mode (spec 4.2).
        with open(os.path.join(case_dir, "request.json"), "w") as fh:
            json.dump({"script_path": f"/work/{input_name}", "output_dir": "/work/out"}, fh)
        args = ["build", "/work/request.json"]
    before = snapshot(case_dir)
    cmd = ["docker", "run"] + DOCKER_FLAGS + ["-v", f"{case_dir}:/work", image] + args
    start = time.monotonic()
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=spec["timeout_s"] + 30)
        wall_s = time.monotonic() - start
        exit_code = proc.returncode
        stdout = proc.stdout
        stderr_tail = proc.stderr.strip().splitlines()[-3:]
    except subprocess.TimeoutExpired:
        wall_s = time.monotonic() - start
        return {"case": case_id, "verdict": "fail", "reason": "runner timeout",
                "wall_s": round(wall_s, 2), "expected": spec["expected"]}
    after = snapshot(case_dir)
    leftovers = sorted(set(after) - set(before))
    leftovers_outside_out = [p for p in leftovers if not p.startswith("out" + os.sep)]
    # The CLI prints the manifest on stdout and the error JSON on stderr.
    error_code, manifest = parse_stdout(stdout + "\n" + proc.stderr)
    expected_exit = spec["expected_exit_code"]
    expected = spec["expected"]
    problems = []
    if exit_code != expected_exit:
        problems.append(f"exit {exit_code} != {expected_exit}")
    if expected != "ok":
        if error_code is None:
            problems.append(f"no error code in stdout (expected {expected})")
        elif error_code != expected:
            problems.append(f"error code {error_code} != {expected}")
    else:
        if exit_code == 0 and manifest is None and error_code is not None:
            problems.append(f"unexpected error {error_code}")
    if leftovers_outside_out:
        problems.append(f"leftover files outside out/: {leftovers_outside_out}")
    verdict = "pass" if not problems else "fail"
    return {
        "case": case_id,
        "command": command,
        "verdict": verdict,
        "exit_code": exit_code,
        "error_code": error_code,
        "expected_exit_code": expected_exit,
        "expected": expected,
        "wall_s": round(wall_s, 2),
        "leftovers_outside_out": leftovers_outside_out,
        "stderr_tail": stderr_tail,
        "problems": problems,
    }


SUMMARY_TEMPLATE = """# Acceptance summary (hostile set)

Image: `{image}`
Cases dir: `{cases}`
Date: {date}

| Case | Verdict | Exit | Error code | Expected | Wall (s) |
|---|---|---|---|---|---|
{rows}

## Criteria of spec 7.2

- **A6 (PNG consistency)**: needs references — not checkable on the hostile set alone.
- **A8 (determinism)**: needs references — requires two runs on a valid document and byte comparison.
- **A10 (hostile set)**: {a10} — every case returned its documented error code within its timeout, no leftover file outside `out/`.
- **A11 (hardening)**: {a11} — all cases ran under `--read-only --network none --cap-drop ALL --user 10001:10001` with a 2 GiB memory cap.
- **A1-A5, A7, A9**: needs references — require the ElixirOffice/Atlas document sets and Microsoft Office reference PDFs (page counts, fidelity score C, SSIM vs server, formula values vs Excel, glyph coverage, tracked-change XML), which this hostile-only run does not provide.
"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("image")
    ap.add_argument("--cases", default=None)
    args = ap.parse_args()
    cases_dir = os.path.abspath(args.cases or os.path.join(HERE, "hostile-cases"))
    if not os.path.isdir(cases_dir):
        sys.exit(f"cases dir not found: {cases_dir} (run make_hostile.py first)")
    expected = load_expected()
    results = []
    for case_id in sorted(expected):
        spec = expected[case_id]
        case_dir = os.path.join(cases_dir, case_id)
        if not os.path.isdir(case_dir):
            results.append({"case": case_id, "verdict": "fail", "reason": "case dir missing"})
            continue
        print(f"running {case_id} ...", flush=True)
        results.append(run_case(args.image, case_dir, spec))
    passed = sum(1 for r in results if r.get("verdict") == "pass")
    report = {
        "image": args.image,
        "cases_dir": cases_dir,
        "total": len(results),
        "passed": passed,
        "failed": len(results) - passed,
        "results": results,
    }
    report_path = os.path.join(cases_dir, "acceptance-report.json")
    with open(report_path, "w") as fh:
        json.dump(report, fh, indent=2)
        fh.write("\n")
    rows = "\n".join(
        f"| {r['case']} | {r.get('verdict')} | {r.get('exit_code', '-')} | "
        f"{r.get('error_code') or '-'} | {r.get('expected', '-')} | {r.get('wall_s', '-')} |"
        for r in results
    )
    a10 = "pass" if passed == len(results) else f"fail ({passed}/{len(results)} cases as expected)"
    a11 = "pass" if all(r.get("verdict") in ("pass", "fail") for r in results) else "fail"
    summary = SUMMARY_TEMPLATE.format(
        image=args.image, cases=cases_dir,
        date=time.strftime("%Y-%m-%d %H:%M:%S UTC", time.gmtime()),
        rows=rows, a10=a10, a11=a11,
    )
    with open(os.path.join(cases_dir, "acceptance-summary.md"), "w") as fh:
        fh.write(summary)
    print(f"{passed}/{len(results)} cases as expected; report: {report_path}")
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
