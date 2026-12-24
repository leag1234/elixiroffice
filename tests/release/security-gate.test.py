#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
import datetime as dt
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest


MODULE = importlib.util.spec_from_file_location("security_gate", Path(__file__).resolve().parents[2] / "tools/release/security_gate.py")
gate = importlib.util.module_from_spec(MODULE)
MODULE.loader.exec_module(gate)

VERSION = "1.2.3"
COMMIT = "a" * 40
NOW = dt.datetime(2026, 12, 8, tzinfo=dt.timezone.utc)


def scanners(gate_name):
    names = gate.SCANNERS if gate_name == "S1" else gate.S2_SCANNERS
    return [gate.scanner_result(name, "pass", {"findings": 0}) for name in names]


def record(gate_name, **overrides):
    data = gate.make_record(gate_name, VERSION, COMMIT, "archive", "build",
                            scanners(gate_name), [], [], "tester")
    data.update(overrides)
    return data


class SecurityGateTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = Path(self.tmp.name) / (VERSION + "-S1.json")

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, data):
        self.path.write_text(json.dumps(data))

    def test_missing_record_fails(self):
        with self.assertRaises(ValueError):
            gate.check_record(self.path, "S1", VERSION, COMMIT)

    def test_stale_record_fails(self):
        data = record("S1")
        data["timestamp_utc"] = gate.iso_utc(NOW - dt.timedelta(hours=7))
        self.write(data)
        with self.assertRaises(ValueError):
            gate.check_record(self.path, "S1", VERSION, COMMIT, now=NOW)

    def test_wrong_commit_fails(self):
        self.write(record("S1"))
        with self.assertRaises(ValueError):
            gate.check_record(self.path, "S1", VERSION, "b" * 40)

    def test_unresolved_shipped_high_fails(self):
        data = record("S1")
        data["findings"] = [gate.finding("CVE-1", "desktop", "high", "unresolved", "not yet")]
        self.write(data)
        with self.assertRaises(ValueError):
            gate.check_record(self.path, "S1", VERSION, COMMIT)

    def test_ok_record_passes(self):
        data = record("S1")
        data["timestamp_utc"] = gate.iso_utc(NOW)
        data["findings"] = [gate.finding("CVE-1", "desktop", "high", "fixed")]
        self.write(data)
        self.assertEqual(gate.check_record(self.path, "S1", VERSION, COMMIT, now=NOW)["gate"], "S1")


    def test_release_versions(self):
        for version in ("1.2.3", "1.2.3-rc.2", "0.9.9-security.1"):
            self.assertEqual(gate.validate_version(version), version)
        for version in ("1.2", "1.2.3-security", "1.2.3-security.0", "1.2.3-beta.1"):
            with self.assertRaises(ValueError):
                gate.validate_version(version)

if __name__ == "__main__":
    unittest.main()
