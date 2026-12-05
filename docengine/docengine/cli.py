"""docengine CLI: convert, build, serve (spec section 3.5 exit codes)."""

import argparse
import json
import sys
import tempfile

from . import __version__
from .errors import EngineError

EXIT_OK = 0
EXIT_BAD_REQUEST = 2
EXIT_UNSUPPORTED = 3
EXIT_INPUT_REFUSED = 4
EXIT_TIMEOUT = 5
EXIT_SCRIPT_ERROR = 6
EXIT_INTERNAL = 10


def _exit_for(err):
    if err.code in ("bad_request", "unauthorized"):
        return EXIT_BAD_REQUEST
    if err.code == "unsupported_format":
        return EXIT_UNSUPPORTED
    if err.code in ("encrypted_input", "corrupt_input", "limit_exceeded", "file_too_large"):
        return EXIT_INPUT_REFUSED
    if err.code == "conversion_timeout":
        return EXIT_TIMEOUT
    if err.code == "script_error":
        return EXIT_SCRIPT_ERROR
    return EXIT_INTERNAL


def _convert(args):
    from . import convert as conv
    if args.options:
        with open(args.options, encoding="utf-8") as fh:
            options = json.load(fh)
    else:
        options = {}
        if args.input:
            options["input"] = args.input
        if args.output_dir:
            options["output_dir"] = args.output_dir
        if args.targets:
            options["targets"] = args.targets
        for key in ("pages", "recalc", "sheet_scope", "markup", "now", "locale"):
            value = getattr(args, key)
            if value is not None:
                options[key] = value
        if args.dpi is not None:
            options["dpi"] = args.dpi
        if args.width_px is not None:
            options["width_px"] = args.width_px
        if args.timeout_s is not None:
            options["timeout_s"] = args.timeout_s
    input_path = options.pop("input", None)
    output_dir = options.pop("output_dir", None)
    if not input_path or not output_dir:
        raise EngineError("bad_request", "convert needs --input and --output-dir (or --options)")
    man = conv.convert(input_path, output_dir, options)
    print(json.dumps(man, indent=2))
    return EXIT_OK


def main(argv=None):
    parser = argparse.ArgumentParser(prog="docengine")
    parser.add_argument("--version", action="version", version=__version__)
    sub = parser.add_subparsers(dest="command", required=True)

    p_conv = sub.add_parser("convert", help="convert a document")
    p_conv.add_argument("--input", help="input path under /work")
    p_conv.add_argument("--output-dir", help="output directory under /work")
    p_conv.add_argument("--targets", help="comma-separated: pdf,png,docx,xlsx,pptx")
    p_conv.add_argument("--pages", help='page range, e.g. "1-3,7" (default all)')
    p_conv.add_argument("--dpi", type=int, help="PNG resolution (default 96, max 300)")
    p_conv.add_argument("--width-px", type=int, dest="width_px", help="PNG width in px (max 4000)")
    p_conv.add_argument("--recalc", choices=["full", "auto", "none"], help="spreadsheet recalculation mode")
    p_conv.add_argument("--sheet-scope", choices=["all", "active"], default=None)
    p_conv.add_argument("--markup", choices=["none", "all"], default=None)
    p_conv.add_argument("--now", help="ISO timestamp for volatile functions")
    p_conv.add_argument("--locale", help="locale, e.g. en-US")
    p_conv.add_argument("--timeout-s", type=int, dest="timeout_s", help="per-job timeout in seconds")
    p_conv.add_argument("--options", help="path to a JSON file with the HTTP request body")
    p_conv.set_defaults(func=_convert)

    p_build = sub.add_parser("build", help="run a docbuilder job (module 2)")
    p_build.add_argument("request", help="path to the JSON request file")
    p_build.add_argument("--job-dir", help="job directory (default: a fresh temp dir)")

    sub.add_parser("serve", help="run the HTTP API on 0.0.0.0:8080")

    args = parser.parse_args(argv)
    try:
        if args.command == "convert":
            return _convert(args)
        if args.command == "build":
            try:
                from . import builder
            except ImportError:
                print(json.dumps({"error": {"code": "script_error",
                                            "message": "builder module not available"}}),
                      file=sys.stderr)
                return EXIT_SCRIPT_ERROR
            with open(args.request, encoding="utf-8") as fh:
                request = json.load(fh)
            job_dir = args.job_dir or tempfile.mkdtemp(prefix="de-build-")
            result = builder.run_build(request, job_dir)
            print(json.dumps(result, indent=2))
            return EXIT_OK
        if args.command == "serve":
            from . import server
            server.serve()
            return EXIT_OK
    except EngineError as err:
        print(json.dumps({"error": err.to_dict()}), file=sys.stderr)
        return _exit_for(err)
    except Exception as err:  # noqa: BLE001
        print(json.dumps({"error": {"code": "internal_error", "message": str(err)}}), file=sys.stderr)
        return EXIT_INTERNAL


if __name__ == "__main__":
    sys.exit(main())
