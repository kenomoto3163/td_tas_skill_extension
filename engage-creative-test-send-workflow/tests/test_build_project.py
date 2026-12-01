#!/usr/bin/env python3
"""LOCAL ONLY. Exercises the scanner, validation, generator and distribution checks.

No TD, Engage, network or mail is involved. The generated SQL is executed on SQLite,
with ATTACH supplying the schema-qualified parent-segment database. That approximates
Trino for the constructs used here; it is not TD validation. Ruby/Psych, when present,
checks the YAML syntax of the generated Digdag files.

usage: python3 -I tests/test_build_project.py
"""
import contextlib
import io
import json
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import unittest

PACKAGE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PACKAGE / "scripts"))
import build_project  # noqa: E402
import check_package  # noqa: E402
import extract_variables  # noqa: E402

SAMPLE_DB = "cdp_audience_sample"
RECIPIENT = "test-recipient@example.com"
SECOND = "second-tester@example.com"
NAMES = {"first_name", "points", "campaign_note"}
CREATIVE = (
    '<a href="https://example.com/profile.html">{{profile.first_name}} 様</a>'
    "{% if profile.points > 0 %}<p>{{ profile.points }}</p>{% endif %}"
    "<p>{{profile.campaign_note}}</p>{{sender.email}}"
)


def base_spec(**overrides):
    spec = {
        "workflow_project": "engage-creative-test-send-unit",
        "source": {
            "database": SAMPLE_DB,
            "table": "customers",
            "key_column": "cdp_customer_id",
            "key_value": "o'brien-1",
        },
        "variables": [
            {"name": "first_name", "from": "column", "column": "first_name", "default": "お客様"},
            {"name": "points", "from": "expression", "sql": "points + 10", "default": "0"},
            {"name": "campaign_note", "from": "literal", "value": "テスト配信"},
        ],
        "test": {
            "recipients": [RECIPIENT],
            "allowlist": [RECIPIENT],
            "max_messages": 10,
            "connection": "test-connection",
            "workspace_id": "test-workspace",
            "always_on_campaign_id": "test-always-on-campaign",
        },
    }
    spec.update(overrides)
    return spec


def sqlite_with_sample(rows):
    conn = sqlite3.connect(":memory:")
    conn.execute(f"ATTACH DATABASE ':memory:' AS {SAMPLE_DB}")
    conn.execute(f"CREATE TABLE {SAMPLE_DB}.customers (cdp_customer_id TEXT, first_name TEXT, points INTEGER)")
    conn.executemany(f"INSERT INTO {SAMPLE_DB}.customers VALUES (?, ?, ?)", rows)
    return conn


class ExtractTests(unittest.TestCase):
    def test_only_liquid_tags_are_merge_tags(self):
        text = ('<a href="https://example.com/profile.html">{{profile.first_name}}</a>'
                '{% if profile.member_rank == "gold" %}x{% endif %}{{sender.email}}')
        variables, warnings = extract_variables.scan_text(text)
        self.assertEqual(set(variables), {"first_name", "member_rank"})
        self.assertEqual(warnings, [])

    def test_bracket_access_is_reported_not_mapped(self):
        variables, warnings = extract_variables.scan_text('{{profile["points"]}}')
        self.assertEqual(variables, {})
        self.assertEqual(len(warnings), 1)

    def test_example_creative_lists_its_merge_tags(self):
        variables, _ = extract_variables.scan_files([PACKAGE / "examples" / "sample_creative.html"])
        self.assertEqual(set(variables), {"first_name", "member_rank", "campaign_note"})


class ValidationTests(unittest.TestCase):
    def test_valid_spec_has_no_errors(self):
        errors, _ = build_project.validate_spec(base_spec(), NAMES)
        self.assertEqual(errors, [])

    def test_missing_mapping_is_an_error(self):
        spec = base_spec(variables=[{"name": "first_name", "from": "column", "column": "first_name"}])
        errors, _ = build_project.validate_spec(spec, NAMES)
        self.assertTrue(any("points" in e and "campaign_note" in e for e in errors), errors)

    def test_placeholder_is_an_error(self):
        spec = base_spec()
        spec["source"]["key_value"] = "REPLACE_SAMPLE_KEY"
        errors, _ = build_project.validate_spec(spec, NAMES)
        self.assertTrue(any("placeholder" in e for e in errors), errors)

    def test_forbidden_or_unbalanced_sql_is_rejected(self):
        for sql in ("points; DROP TABLE x", "points + ${x}", "(points + 1", "points -- comment",
                    "DELETE FROM t"):
            spec = base_spec(variables=[{"name": "points", "from": "expression", "sql": sql}])
            errors, _ = build_project.validate_spec(spec, {"points"})
            self.assertTrue(errors, sql)

    def test_recipient_outside_allowlist_is_rejected(self):
        spec = base_spec()
        spec["test"]["recipients"] = [SECOND]
        errors, _ = build_project.validate_spec(spec, NAMES)
        self.assertTrue(any("allowlist" in e for e in errors), errors)

    def test_too_many_recipients_for_max_messages_is_rejected(self):
        spec = base_spec()
        spec["test"].update(recipients=[RECIPIENT, SECOND], allowlist=[RECIPIENT, SECOND], max_messages=1)
        errors, _ = build_project.validate_spec(spec, NAMES)
        self.assertTrue(any("max_messages" in e for e in errors), errors)

    def test_email_is_reserved_as_variable_name(self):
        spec = base_spec(variables=[{"name": "email", "from": "literal", "value": "x"}])
        errors, _ = build_project.validate_spec(spec, {"email"})
        self.assertTrue(any("reserved" in e for e in errors), errors)

    def test_unused_mapping_is_only_a_warning(self):
        spec = base_spec()
        errors, warnings = build_project.validate_spec(spec, {"first_name", "campaign_note"})
        self.assertEqual(errors, [])
        self.assertTrue(any("points" in w for w in warnings), warnings)


class GeneratorTests(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.creative = self.tmp / "creative.html"
        self.creative.write_text(CREATIVE, encoding="utf-8")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def run_main(self, spec, out, extra=()):
        spec_path = self.tmp / "spec.json"
        spec_path.write_text(json.dumps(spec, ensure_ascii=False), encoding="utf-8")
        argv = ["--spec", str(spec_path), "--html", str(self.creative), "--out", str(out), *extra]
        stdout, stderr = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
            code = build_project.main(argv)
        return code, stdout.getvalue(), stderr.getvalue()

    def test_generates_disabled_project(self):
        out = self.tmp / "project"
        code, _, _ = self.run_main(base_spec(), out)
        self.assertEqual(code, 0)
        for relative in ("tdx.json", "manifest.yml", "engage_creative_test_send.dig",
                         "config/params.yml", "queries/payload.sql", "queries/guard.sql"):
            self.assertTrue((out / relative).is_file(), relative)
        params = (out / "config/params.yml").read_text(encoding="utf-8")
        self.assertIn("enabled: false\napproved: false", params)
        self.assertNotIn("enabled: true", params)
        dig = (out / "engage_creative_test_send.dig").read_text(encoding="utf-8")
        self.assertIn("result_connection: ${config.test.connection}", dig)
        self.assertIn("job_retry: 0", dig)
        self.assertNotRegex(dig, r"(?m)^\s*schedule\s*:")
        self.assertNotRegex((out / "manifest.yml").read_text(encoding="utf-8"), r"(?m)^schedule\s*:")
        payload = (out / "queries/payload.sql").read_text(encoding="utf-8")
        self.assertIn("'test-recipient@example.com'", payload)
        self.assertNotIn("cdp_customer_id\" AS", payload)

    def test_missing_mapping_stops_generation(self):
        out = self.tmp / "project"
        spec = base_spec(variables=[{"name": "first_name", "from": "column", "column": "first_name"}])
        code, _, stderr = self.run_main(spec, out)
        self.assertEqual(code, 1)
        self.assertIn("campaign_note", stderr)
        self.assertFalse(out.exists())

    def test_example_spec_refuses_until_placeholders_are_replaced(self):
        out = self.tmp / "project"
        spec = json.loads((PACKAGE / "creative_test.example.json").read_text(encoding="utf-8"))
        example_html = self.tmp / "example.html"
        shutil.copyfile(PACKAGE / "examples" / "sample_creative.html", example_html)
        spec_path = self.tmp / "example.json"
        spec_path.write_text(json.dumps(spec), encoding="utf-8")
        stderr = io.StringIO()
        with contextlib.redirect_stderr(stderr):
            code = build_project.main(["--spec", str(spec_path), "--html", str(example_html), "--out", str(out)])
        self.assertEqual(code, 1)
        self.assertIn("placeholder", stderr.getvalue())

    def test_refuses_output_inside_this_package(self):
        target = PACKAGE / "generated-should-not-exist"
        code, _, stderr = self.run_main(base_spec(), target)
        self.assertEqual(code, 1)
        self.assertIn("inside this package", stderr)
        self.assertFalse(target.exists())

    def test_non_empty_output_needs_force(self):
        out = self.tmp / "project"
        out.mkdir()
        (out / "keep.txt").write_text("x", encoding="utf-8")
        code, _, _ = self.run_main(base_spec(), out)
        self.assertEqual(code, 1)
        code, _, _ = self.run_main(base_spec(), out, extra=("--force",))
        self.assertEqual(code, 0)

    def test_ruby_parses_generated_yaml(self):
        if shutil.which("ruby") is None:
            self.skipTest("ruby not installed")
        out = self.tmp / "project"
        self.assertEqual(self.run_main(base_spec(), out)[0], 0)
        code = ("require 'psych'; ARGV.each { |f| Psych.parse_stream(File.read(f, encoding: 'UTF-8')) }; "
                "Psych.safe_load(File.read(ARGV[0], encoding: 'UTF-8'), aliases: false)")
        result = subprocess.run(["ruby", "-e", code, str(out / "config/params.yml"),
                                 str(out / "engage_creative_test_send.dig"), str(out / "manifest.yml")],
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)


class SqlTests(unittest.TestCase):
    def render(self, spec, names=NAMES):
        errors, _ = build_project.validate_spec(spec, names)
        self.assertEqual(errors, [])
        return build_project.render_sql(spec)

    def test_payload_exports_test_recipients_with_escaped_sample_values(self):
        spec = base_spec()
        spec["test"].update(recipients=[RECIPIENT, SECOND], allowlist=[RECIPIENT, SECOND])
        payload, guard = self.render(spec)
        conn = sqlite_with_sample([("o'brien-1", "O'Brien", 1), ("other-2", "Other", 99)])
        rows = sorted(conn.execute(payload).fetchall())
        self.assertEqual(rows, sorted([(RECIPIENT, "O'Brien", "11", "テスト配信"),
                                       (SECOND, "O'Brien", "11", "テスト配信")]))
        self.assertEqual(conn.execute(guard).fetchone(), (2, 2, 2, 1))

    def test_no_matching_sample_row_fails_the_guard(self):
        spec = base_spec()
        spec["source"]["key_value"] = "missing-9"
        _, guard = self.render(spec)
        conn = sqlite_with_sample([("o'brien-1", "O'Brien", 1)])
        self.assertEqual(conn.execute(guard).fetchone(), (0, 0, 1, 0))

    def test_duplicate_sample_rows_fail_the_guard(self):
        _, guard = self.render(base_spec())
        conn = sqlite_with_sample([("o'brien-1", "O'Brien", 1), ("o'brien-1", "Again", 2)])
        self.assertEqual(conn.execute(guard).fetchone()[3], 2)

    def test_literal_only_creative_needs_no_table(self):
        spec = base_spec(variables=[{"name": "campaign_note", "from": "literal", "value": "テスト配信"}])
        spec["test"].update(recipients=[RECIPIENT, SECOND], allowlist=[RECIPIENT, SECOND])
        payload, guard = self.render(spec, {"campaign_note"})
        self.assertNotIn("sample", payload)
        conn = sqlite3.connect(":memory:")
        self.assertEqual(sorted(conn.execute(payload).fetchall()),
                         sorted([(RECIPIENT, "テスト配信"), (SECOND, "テスト配信")]))
        self.assertEqual(conn.execute(guard).fetchone(), (2, 2, 2, 1))


EVAL_JS = r"""
const vm = require('vm');
const fs = require('fs');
const input = JSON.parse(fs.readFileSync(0, 'utf8'));
const expr = input.expr.replace(/^\$\{/, '').replace(/\}$/, '');
const result = vm.runInNewContext(expr, {config: input.config, td: {last_results: input.stats}}, {timeout: 1000});
process.stdout.write(JSON.stringify(result));
"""


def load_yaml(path):
    """Parse YAML with Ruby/Psych, the parser Digdag uses; returns plain JSON-compatible data."""
    out = subprocess.run(
        ["ruby", "-ryaml", "-rjson", "-e",
         "puts JSON.generate(YAML.safe_load(File.read(ARGV[0], encoding: 'UTF-8'), aliases: false))", str(path)],
        capture_output=True, text=True, check=True).stdout
    return json.loads(out)


def find_task(node, name):
    if isinstance(node, dict):
        if name in node:
            return node[name]
        for value in node.values():
            found = find_task(value, name)
            if found is not None:
                return found
    return None


class DigConditionTests(unittest.TestCase):
    """Evaluates the generated Digdag if> conditions with Node. Local only; not Digdag itself."""

    @classmethod
    def setUpClass(cls):
        if shutil.which("ruby") is None or shutil.which("node") is None:
            raise unittest.SkipTest("ruby and node are required")
        cls.tmp = Path(tempfile.mkdtemp())
        html = cls.tmp / "creative.html"
        html.write_text(CREATIVE, encoding="utf-8")
        spec_path = cls.tmp / "spec.json"
        spec_path.write_text(json.dumps(base_spec()), encoding="utf-8")
        cls.project = cls.tmp / "project"
        with contextlib.redirect_stdout(io.StringIO()):
            code = build_project.main(["--spec", str(spec_path), "--html", str(html), "--out", str(cls.project)])
        assert code == 0
        cls.dig = load_yaml(cls.project / build_project.WORKFLOW_FILE)
        cls.params = load_yaml(cls.project / "config/params.yml")

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def condition(self, name, config, stats=None):
        task = find_task(self.dig, name)
        self.assertIsNotNone(task, name)
        payload = json.dumps({"expr": task["if>"], "config": config, "stats": stats or {}})
        out = subprocess.run(["node", "-e", EVAL_JS], input=payload, capture_output=True, text=True, check=True).stdout
        return json.loads(out)

    def scenario(self, **changes):
        config = json.loads(json.dumps(self.params))
        config.update(changes)
        return config

    def test_disabled_project_takes_only_the_disabled_branch(self):
        self.assertTrue(self.condition("+disabled", self.params))
        self.assertFalse(self.condition("+send_test", self.params))

    def test_enabled_without_approval_fails_the_delivery_guard(self):
        self.assertTrue(self.condition("+check_delivery_guards", self.scenario(enabled=True)))

    def test_quoted_boolean_flags_are_rejected(self):
        self.assertTrue(self.condition("+check_boolean_flags", self.scenario(enabled="false")))
        self.assertFalse(self.condition("+check_boolean_flags", self.params))

    def test_approved_project_with_matching_payload_passes_every_guard(self):
        config = self.scenario(enabled=True, approved=True)
        good = {"row_count": 1, "unique_email_count": 1, "expected_rows": 1, "sample_match_count": 1}
        self.assertFalse(self.condition("+check_delivery_guards", config))
        self.assertFalse(self.condition("+check_payload", config, good))

    def test_mismatched_payload_fails_the_check(self):
        config = self.scenario(enabled=True, approved=True)
        self.assertTrue(self.condition("+check_payload", config,
                                       {"row_count": 0, "unique_email_count": 0,
                                        "expected_rows": 1, "sample_match_count": 0}))
        self.assertTrue(self.condition("+check_payload", config,
                                       {"row_count": 1, "unique_email_count": 1,
                                        "expected_rows": 1, "sample_match_count": 2}))
        over_limit = self.scenario(enabled=True, approved=True)
        over_limit["test"]["max_messages"] = 0
        self.assertTrue(self.condition("+check_payload", over_limit,
                                       {"row_count": 1, "unique_email_count": 1,
                                        "expected_rows": 1, "sample_match_count": 1}))

    def test_referenced_queries_exist(self):
        for name in ("+payload_guard", "+export_test_payload"):
            path = self.project / find_task(self.dig, name)["td>"]
            self.assertTrue(path.is_file(), path)


class SendPathTests(unittest.TestCase):
    """The Workflow is the only send path: one Engage export, and no other sending operator."""

    SEND_OPERATORS = ("mail>", "http>", "http_call>", "call>", "td_result_export>", "td_table_export>")

    def test_template_has_exactly_one_engage_export(self):
        text = (PACKAGE / "project" / build_project.WORKFLOW_FILE).read_text(encoding="utf-8")
        self.assertEqual(text.count("result_connection:"), 1)
        self.assertEqual(text.count("treasure_engage_v1"), 1)
        for operator in self.SEND_OPERATORS:
            self.assertNotIn(operator, text, operator)

    def test_docs_forbid_cli_sending_and_name_the_workflow_path(self):
        for name in ("SKILL.md", "README.md"):
            text = (PACKAGE / name).read_text(encoding="utf-8")
            self.assertIn("tdx wf run", text, name)
            self.assertIn("campaign launch", text, name)


class PackageHygieneTests(unittest.TestCase):
    def test_clean_package_passes(self):
        self.assertEqual(check_package.check(PACKAGE), [])

    def test_numeric_parent_segment_database_is_rejected(self):
        tmp = Path(tempfile.mkdtemp())
        try:
            (tmp / "note.md").write_text("database: cdp_audience_" + "1234567", encoding="utf-8")
            errors = check_package.check(tmp)
            self.assertTrue(any("parent-segment" in e for e in errors), errors)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    unittest.main(verbosity=2)
