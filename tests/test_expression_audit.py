import subprocess
import sys
from pathlib import Path

from scripts.ci.check_expression import audit, fingerprint, line_findings

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "ci" / "check_expression.py"


def test_audit_covers_documentation_interface_and_cli(tmp_path: Path):
    (tmp_path / "docs").mkdir()
    (tmp_path / "ui" / "src").mkdir(parents=True)
    (tmp_path / "node_modules" / "ignored").mkdir(parents=True)
    (tmp_path / "AGENTS.md").write_text("所有文案使用清楚的中文。\n", encoding="utf-8")
    (tmp_path / "docs" / "guide.md").write_text(
        "每次审计运行（run）使用独立沙箱。\n"
        "技术字段 `run` 保持原样。\n"
        "```text\n每个 run 不应在代码块中命中。\n```\n",
        encoding="utf-8",
    )
    (tmp_path / "ui" / "src" / "App.jsx").write_text(
        "const text = '每个 run 使用独立沙箱，verify 前断开网络。';\n",
        encoding="utf-8",
    )
    (tmp_path / "run.sh").write_text("echo '所有尝试共享墙钟预算'\n", encoding="utf-8")
    (tmp_path / "node_modules" / "ignored" / "bad.md").write_text(
        "每个 run 不应被扫描。\n",
        encoding="utf-8",
    )

    report = audit(tmp_path)

    assert report["coverage"] == {
        "discovered_files": 4,
        "scanned_files": 4,
        "percent": 100.0,
        "cjk_lines": 5,
        "errors": [],
    }
    terms = {(item["path"], item["term"]) for item in report["findings"]}
    assert ("ui/src/App.jsx", "run") in terms
    assert ("ui/src/App.jsx", "verify") in terms
    assert ("run.sh", "墙钟") in terms
    assert all(item["path"] != "docs/guide.md" for item in report["findings"])
    assert all("node_modules" not in item["path"] for item in report["findings"])


def test_audit_detects_agent_markdown_and_english_phrases(tmp_path: Path):
    agent_file = tmp_path / ".claude" / "agents" / "reviewer.md"
    agent_file.parent.mkdir(parents=True)
    agent_file.write_text(
        "先检查 editable surface，再执行 review。\n"
        "使用 quality cost frontier 比较结果。\n",
        encoding="utf-8",
    )

    report = audit(tmp_path)

    assert report["coverage"]["scanned_files"] == 1
    assert report["scopes"]["agent-instructions"]["scanned"] == 1
    kinds = {item["kind"] for item in report["findings"]}
    assert kinds == {"mixed-language", "english-phrase"}


def test_fingerprint_does_not_depend_on_line_number():
    first = line_findings("docs/a.md", 1, "每个 run 一个沙箱", "每个 run 一个沙箱")
    moved = line_findings("docs/a.md", 20, "每个 run 一个沙箱", "每个 run 一个沙箱")

    assert fingerprint(first[0]) == fingerprint(moved[0])


def test_cli_baseline_rejects_new_mixed_language(tmp_path: Path):
    document = tmp_path / "README.md"
    document.write_text("所有文案使用清楚的中文。\n", encoding="utf-8")
    baseline = tmp_path / "baseline.json"
    create = subprocess.run(
        [sys.executable, str(SCRIPT), "--root", str(tmp_path), "--write-baseline", str(baseline)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert create.returncode == 0

    document.write_text("所有文案使用清楚的中文。\n每个 run 使用独立沙箱。\n", encoding="utf-8")
    result = subprocess.run(
        [sys.executable, str(SCRIPT), "--root", str(tmp_path), "--baseline", str(baseline)],
        capture_output=True,
        text=True,
        check=False,
    )

    assert result.returncode == 1
    assert "相对基线新增：1 条" in result.stdout


def test_python_syntax_is_not_user_visible_but_strings_and_comments_are(tmp_path):
    folder = tmp_path / "scripts"
    folder.mkdir()
    (folder / "sample.py").write_text(
        'raise ValueError("需要完整输入")\n'
        '# 每个 run 使用独立目录\n'
        'message = "每个 worker 使用独立目录"\n'
        'detail = f"每个 verify 使用 {directory}"\n', encoding="utf-8"
    )
    findings = audit(tmp_path)["findings"]
    assert {(item["line"], item["term"]) for item in findings} == {
        (2, "run"), (3, "worker"), (4, "verify")
    }


def test_broken_python_retains_text_coverage():
    from scripts.ci.check_expression import python_text_lines
    source = 'message = """每个 run 使用独立目录'
    assert python_text_lines(source) == source.splitlines()



def test_interface_scans_prose_without_treating_markup_as_prose(tmp_path):
    folder = tmp_path / "ui" / "src"
    folder.mkdir(parents=True)
    (folder / "sample.tsx").write_text(
        'const states = { blocked: "受阻" };\n'
        'const caption = `每个 run 使用 ${directory}`;\n'
        'const label = <button className="verify-task" '
        'aria-label="读取 worker">查看详情</button>;\n'
        'const notes = <p>每个 <strong>verify</strong> 使用独立目录</p>;\n',
        encoding="utf-8",
    )
    findings = audit(tmp_path)["findings"]
    assert {(item["line"], item["term"]) for item in findings} == {
        (2, "run"), (3, "worker"), (4, "verify")
    }


def test_invalid_interface_syntax_keeps_original_text():
    from scripts.ci.check_expression import interface_text_lines
    source = '<button title="每个 run 独立"'
    assert interface_text_lines(source, ".jsx") == source.splitlines()



def test_python_keeps_the_same_source_span_for_nested_formatted_strings():
    from scripts.ci.check_expression import python_text_lines

    formatted = "f\"报告：{f'{run}'}，任务由 worker 处理\""
    lines = python_text_lines(f"caption = {formatted}\n")
    assert lines == [f"{' ' * len('caption = ')}{formatted}"]
