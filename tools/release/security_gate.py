#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Create and enforce the two mandatory release security gates."""
import argparse
import datetime as dt
import getpass
import json
import os
from pathlib import Path
import re
import sys


GATES = {
    "S1": {"max_age_hours": 6, "purpose": "pre-build"},
    "S2": {"max_age_hours": 3, "purpose": "pre-publish"},
}
SCANNERS = (
    "osv_canonical_sources",
    "desktop_npm_audit_production",
    "trivy_plain_server_image",
    "trivy_murena_server_image",
    "electron_chromium_security_releases",
    "node_security_releases",
    "upstream_security_commits",
    "vendored_c_cpp_libraries",
    "ubuntu_usns_server_base",
)
S2_SCANNERS = (
    "electron_chromium_security_releases",
    "node_security_releases",
    "cisa_kev",
    "github_advisories_shipped_dependencies",
    "osv_delta",
)


def utc_now():
    return dt.datetime.now(dt.timezone.utc)


def iso_utc(value=None):
    stamp = value or utc_now()
    return stamp.astimezone(dt.timezone.utc).isoformat().replace("+00:00", "Z")


def parse_utc(value):
    if not isinstance(value, str) or not value.endswith("Z"):
        raise ValueError("timestamp must end in Z")
    try:
        return dt.datetime.fromisoformat(value[:-1] + "+00:00")
    except ValueError as error:
        raise ValueError("invalid UTC timestamp") from error


def validate_version(version):
    if not isinstance(version, str) or not re.fullmatch(r"[0-9]+(?:\.[0-9]+){2}(?:-rc\.[1-9][0-9]*|-security\.[1-9][0-9]*)?", version):
        raise ValueError("invalid release version")
    return version


def validate_commit(commit):
    if not isinstance(commit, str) or not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise ValueError("invalid commit")
    return commit


def record_path(root, version, gate):
    return Path(root) / "security/gates" / (validate_version(version) + "-" + gate + ".json")


def scanner_result(scanner, result, counts=None):
    if not isinstance(scanner, str) or not scanner or not isinstance(result, str):
        raise ValueError("scanner name and result are required")
    if result not in {"pass", "fail", "reviewed"}:
        raise ValueError("scanner result must be pass, fail or reviewed")
    if counts is not None and (not isinstance(counts, dict)
                               or any(not isinstance(k, str) or not isinstance(v, int) for k, v in counts.items())):
        raise ValueError("scanner counts must map names to integers")
    return {"scanner": scanner, "result": result, "counts": counts or {}}


def finding(identifier, component, severity, status, reason=""):
    if not all(isinstance(value, str) and value for value in (identifier, component, severity, status)):
        raise ValueError("finding fields are required")
    if severity not in {"critical", "high", "medium", "low", "unknown"}:
        raise ValueError("invalid finding severity")
    if status not in {"fixed", "deferred", "unresolved"}:
        raise ValueError("finding status must be fixed, deferred or unresolved")
    if status != "fixed" and not reason:
        raise ValueError("deferred or unresolved findings require a reason")
    return {"id": identifier, "component": component, "severity": severity,
            "status": status, "reason": reason}


def source_checked(name, date, result):
    if not isinstance(name, str) or not name or not isinstance(result, str) or not result:
        raise ValueError("source name and result are required")
    if not isinstance(date, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", date):
        raise ValueError("source date must use YYYY-MM-DD")
    return {"source": name, "date": date, "result": result}


def make_record(gate, version, commit, archive_sha, build_id, scanners, findings, sources, operator=None):
    if gate not in GATES:
        raise ValueError("gate must be S1 or S2")
    if not isinstance(scanners, list) or not scanners:
        raise ValueError("record requires scanner results")
    if not isinstance(findings, list) or not isinstance(sources, list):
        raise ValueError("findings and sources must be lists")
    required = set(SCANNERS if gate == "S1" else S2_SCANNERS)
    names = [item["scanner"] for item in scanners]
    if len(names) != len(set(names)) or set(names) != required:
        raise ValueError("record must contain exactly the required scanners for " + gate)
    if any(item["result"] == "fail" for item in scanners):
        raise ValueError("a failed scanner cannot be recorded as passing")
    return {
        "schema": 1,
        "gate": gate,
        "purpose": GATES[gate]["purpose"],
        "timestamp_utc": iso_utc(),
        "version": validate_version(version),
        "commit": validate_commit(commit),
        "archive_sha256": archive_sha,
        "build_id": build_id,
        "scanners": scanners,
        "findings": findings,
        "sources_checked": sources,
        "operator": operator or os.environ.get("EO_SECURITY_GATE_OPERATOR") or getpass.getuser(),
    }


def write_record(path, record):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists() or path.is_symlink():
        raise ValueError("security gate record already exists: " + path.name)
    temp = path.with_name(path.name + ".tmp")
    temp.write_text(json.dumps(record, indent=2) + "\n")
    temp.replace(path)
    return path


def load_record(path):
    try:
        data = json.loads(Path(path).read_text())
    except (OSError, json.JSONDecodeError) as error:
        raise ValueError("security gate record is missing or invalid") from error
    if not isinstance(data, dict) or data.get("schema") != 1:
        raise ValueError("unsupported security gate record")
    return data


def check_record(path, gate, version, commit, archive_sha=None, now=None):
    if gate not in GATES:
        raise ValueError("gate must be S1 or S2")
    validate_version(version)
    validate_commit(commit)
    data = load_record(path)
    expected_name = validate_version(version) + "-" + gate + ".json"
    if Path(path).name != expected_name or data.get("gate") != gate:
        raise ValueError("security gate record is for the wrong gate or version")
    if data.get("version") != version or data.get("commit") != commit:
        raise ValueError("security gate record is for another version or commit")
    if archive_sha is not None and data.get("archive_sha256") != archive_sha:
        raise ValueError("security gate record is for another source archive")
    stamp = parse_utc(data.get("timestamp_utc"))
    age = (now or utc_now()) - stamp
    if age < dt.timedelta(0):
        raise ValueError("security gate record is dated in the future")
    if age > dt.timedelta(hours=GATES[gate]["max_age_hours"]):
        raise ValueError("security gate record is older than %d hours" % GATES[gate]["max_age_hours"])
    required = set(SCANNERS if gate == "S1" else S2_SCANNERS)
    scanners = data.get("scanners")
    if not isinstance(scanners, list) or {item.get("scanner") for item in scanners} != required:
        raise ValueError("security gate record has an incomplete scanner set")
    if any(item.get("result") == "fail" for item in scanners):
        raise ValueError("security gate record contains a failed scanner")
    findings = data.get("findings")
    if not isinstance(findings, list):
        raise ValueError("security gate record has invalid findings")
    for item in findings:
        if (item.get("severity") in {"high", "critical"} and item.get("status") == "unresolved"
                and item.get("shipped", True)):
            raise ValueError("security gate record has an unresolved shipped high or critical finding")
    return data


def command_record(args):
    scanners = [scanner_result(*item) for item in json.loads(args.scanners)]
    findings = [finding(*item) for item in json.loads(args.findings)]
    sources = [source_checked(*item) for item in json.loads(args.sources)]
    record = make_record(args.gate, args.version, args.commit, args.archive_sha, args.build_id,
                         scanners, findings, sources, args.operator)
    path = write_record(args.output or record_path(args.root, args.version, args.gate), record)
    print(path)
    return 0


def command_check(args):
    path = Path(args.record) if args.record else record_path(args.root, args.version, args.gate)
    data = check_record(path, args.gate, args.version, args.commit, args.archive_sha)
    print("PASS %s %s %s" % (args.gate, args.version, data["timestamp_utc"]))
    return 0


def parser():
    p = argparse.ArgumentParser(description=__doc__)
    commands = p.add_subparsers(dest="command", required=True)
    record = commands.add_parser("record", help="write a gate record from completed scan outputs")
    record.add_argument("gate", choices=GATES)
    record.add_argument("--version", required=True)
    record.add_argument("--commit", required=True)
    record.add_argument("--archive-sha", default="")
    record.add_argument("--build-id", default="")
    record.add_argument("--scanners", required=True, help="JSON list: [scanner, result, counts]")
    record.add_argument("--findings", default="[]", help="JSON list: [id, component, severity, status, reason]")
    record.add_argument("--sources", required=True, help="JSON list: [source, date, result]")
    record.add_argument("--operator")
    group = record.add_mutually_exclusive_group(required=True)
    group.add_argument("--root", type=Path)
    group.add_argument("--output", type=Path)
    record.set_defaults(func=command_record)
    check = commands.add_parser("check", help="enforce a gate record")
    check.add_argument("gate", choices=GATES)
    check.add_argument("--version", required=True)
    check.add_argument("--commit", required=True)
    check.add_argument("--archive-sha")
    group = check.add_mutually_exclusive_group(required=True)
    group.add_argument("--root", type=Path)
    group.add_argument("--record", type=Path)
    check.set_defaults(func=command_check)
    return p


def main(argv=None):
    args = parser().parse_args(argv)
    try:
        return args.func(args)
    except (ValueError, OSError, json.JSONDecodeError) as error:
        print("security gate: " + str(error), file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
