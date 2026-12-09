"""No model calls: reject incomplete evidence and damaged deliveries."""

import importlib.util
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts/ci"))


def load(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts/ci" / (name + ".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


check = load("check_skills")
cases = load("run_skill_cases")
hook = load("skill_readonly_hook")


def skill(root):
    path = root / ".claude/skills/demo"
    path.mkdir(parents=True)
    (path / "SKILL.md").write_text("---\nname: demo\ndescription: 示例清点技能\n---\n")
    return path


def test_repository_inventory_reports_known_missing_resources():
    legacy = json.loads((ROOT / "scripts/ci/skill-resource-legacy.json").read_text())
    result = check.inventory(ROOT, legacy)
    assert "unauth-route-scanner" in result["skills"]
    assert result["legacy_missing"] == legacy
    assert "scripts/config/language.py" in result["files"]


@pytest.mark.parametrize("damage", ["metadata", "reference", "script", "escape", "duplicate"])
def test_delivery_damage_rejected(tmp_path, damage):
    path = skill(tmp_path)
    if damage == "metadata":
        (path / "SKILL.md").write_text("没有元数据")
    elif damage == "reference":
        with (path / "SKILL.md").open("a") as stream:
            stream.write("[说明](references/missing.md)")
    elif damage == "script":
        (path / "scan.py").write_text("def broken(")
    elif damage == "escape":
        (path / "outside").symlink_to("/etc/hosts")
    else:
        other = path.parent / "other"
        other.mkdir()
        (other / "SKILL.md").write_text((path / "SKILL.md").read_text())
    with pytest.raises((ValueError, SyntaxError)):
        check.inventory(tmp_path)


def events(case):
    calls = [
        {"type": "tool_use", "id": "load", "name": "Skill", "input": {"skill": cases.SKILL}},
        {
            "type": "tool_use",
            "id": "read",
            "name": "Read",
            "input": {"file_path": "/tmp/project/app.py"},
        },
    ]
    return [
        {"type": "assistant", "message": {"model": "fixed-model", "content": calls}},
        {
            "type": "user",
            "message": {
                "content": [
                    {"type": "tool_result", "tool_use_id": "load", "content": "技能已加载"},
                    {"type": "tool_result", "tool_use_id": "read", "content": "固定项目"},
                ]
            },
        },
        {
            "type": "result",
            "subtype": "success",
            "result": json.dumps({k: case[k] for k in ("status", "files", "routes")}),
        },
    ]


def test_grading_requires_loading_tools_and_exact_inventory():
    case = cases.CASES[0]
    trace = events(case)
    assert cases.grade(trace, case)["loaded"]
    trace[1]["message"]["content"][0]["is_error"] = True
    with pytest.raises(ValueError, match="加载"):
        cases.grade(trace, case)


@pytest.mark.parametrize(
    "damage", ["tool", "inventory", "missing_result", "failed_exit", "model", "read"]
)
def test_grade_rejects_invalid_evidence(damage):
    case = cases.CASES[0]
    trace = events(case)
    if damage == "tool":
        trace[0]["message"]["content"][1]["name"] = "Bash"
    elif damage == "inventory":
        trace[-1]["result"] = '{"status":"complete","files":[],"routes":[]}'
    elif damage == "missing_result":
        trace.pop()
    elif damage == "failed_exit":
        trace[-1]["is_error"] = True
    elif damage == "model":
        trace[0]["message"].pop("model")
    else:
        trace[1]["message"]["content"][1]["is_error"] = True
    with pytest.raises(ValueError):
        cases.grade(trace, case)


def test_failure_case_requires_observed_error():
    case = cases.CASES[-1]
    trace = events(case)
    with pytest.raises(ValueError, match="未实际触发"):
        cases.grade(trace, case)
    trace[1]["message"]["content"][1]["is_error"] = True
    assert cases.grade(trace, case)["tool_failures"] == 1


def test_readonly_policy(tmp_path):
    assert hook.decision(
        {"tool_name": "Read", "tool_input": {"file_path": "project/app.py"}}, tmp_path
    )
    for event in [
        {"tool_name": "Bash", "tool_input": {"command": "echo unsafe"}},
        {"tool_name": "Read", "tool_input": {"file_path": "/etc/hosts"}},
        {"tool_name": "Glob", "tool_input": {"pattern": "../*"}},
        {"tool_name": "Skill", "tool_input": {"skill": "redteam-agent"}},
    ]:
        assert not hook.decision(event, tmp_path)
    for name in ("Read", "Glob", "Grep"):
        assert not hook.decision(
            {"tool_name": name, "tool_input": {"file_path": "project/app.py"}}, tmp_path, True
        )


def test_metadata_rejects_invalid_yaml_and_missing_entry(tmp_path):
    path = skill(tmp_path)
    (path / "SKILL.md").write_text("---\nname: demo\ndescription: [broken\n---\n")
    with pytest.raises(ValueError, match="元数据"):
        check.inventory(tmp_path)
    (path / "SKILL.md").unlink()
    with pytest.raises(ValueError, match="缺少入口"):
        check.inventory(tmp_path)


def test_reference_only_directory_and_external_script_are_in_manifest(tmp_path):
    path = skill(tmp_path)
    resource = path.parent / "case-studies-analyzer"
    resource.mkdir()
    (resource / "example.md").write_text("参考资料")
    script = tmp_path / "scripts/check.py"
    script.parent.mkdir()
    script.write_text("print(1)\n")
    with (path / "SKILL.md").open("a") as stream:
        stream.write("scripts/check.py\n")
    first = check.inventory(tmp_path)
    script.write_text("print(2)\n")
    second = check.inventory(tmp_path)
    assert first != second
    assert ".claude/skills/case-studies-analyzer/example.md" in first["files"]


def test_workflows_separate_credentials_from_pull_requests():
    import yaml

    ci = yaml.safe_load((ROOT / ".github/workflows/ci.yml").read_text())
    assert "skill-integrity" in ci["jobs"]
    text = (ROOT / ".github/workflows/skill-regression.yml").read_text()
    workflow = yaml.safe_load(text)
    assert "pull_request" not in text
    assert workflow["permissions"] == {"contents": "read"}
    assert workflow["jobs"]["regression"]["environment"] == "skill-ci"
    assert "default_branch" in workflow["jobs"]["regression"]["if"]
    assert "--strict-resources" in workflow["jobs"]["release-resources"]["steps"][-1]["run"]
    assert not any(
        "secrets." in str(step) for step in workflow["jobs"]["release-resources"]["steps"]
    )


def test_delivery_copy_and_install_link_are_checked(tmp_path):
    import shutil
    import subprocess

    source = tmp_path / "source"
    path = skill(source)
    delivery = tmp_path / "delivery"
    shutil.copytree(source, delivery)
    installed = tmp_path / "installed"
    installed.mkdir()
    (installed / ".claude").symlink_to(source / ".claude", target_is_directory=True)
    command = [
        sys.executable,
        str(ROOT / "scripts/ci/check_skills.py"),
        "--root",
        str(source),
        "--delivery-root",
        str(delivery),
        "--installed-root",
        str(installed),
        "--strict-resources",
    ]
    assert subprocess.run(command, capture_output=True).returncode == 0
    (delivery / ".claude/skills/demo/extra.md").write_text("多出的文件")
    assert subprocess.run(command, capture_output=True).returncode != 0
    (delivery / ".claude/skills/demo/extra.md").unlink()
    (installed / ".claude").unlink()
    (installed / ".claude").symlink_to(delivery / ".claude", target_is_directory=True)
    assert subprocess.run(command, capture_output=True).returncode != 0
    assert (path / "SKILL.md").is_file()


def test_missing_client_is_explicitly_not_executed(tmp_path, monkeypatch):
    output = tmp_path / "result.json"
    monkeypatch.setattr(cases.shutil, "which", lambda _: None)
    monkeypatch.setattr(
        sys, "argv", ["run_skill_cases.py", "--model", "fixed", "--output", str(output)]
    )
    assert cases.main() == 1
    assert json.loads(output.read_text())["status"] == "not_executed"


def test_failed_real_case_keeps_model_identity(tmp_path, monkeypatch):
    import shutil
    import subprocess

    source = tmp_path / "source"
    target = source / ".claude/skills" / cases.SKILL
    target.mkdir(parents=True)
    shutil.copyfile(ROOT / ".claude/skills" / cases.SKILL / "SKILL.md", target / "SKILL.md")
    case = cases.CASES[0]
    trace = events(case)
    trace[-1]["result"] = '{"status":"blocked","files":[],"routes":[]}'
    # No actual tool execution here; exercise failed-result evidence retention only.
    monkeypatch.setattr(cases, "decision", lambda *args: True)
    monkeypatch.setattr(
        cases.subprocess,
        "run",
        lambda *args, **kwargs: subprocess.CompletedProcess(
            [], 0, "\n".join(json.dumps(e) for e in trace), ""
        ),
    )
    with pytest.raises(cases.CaseFailure) as failure:
        cases.run_case(source, "fixed-model", {"PATH": ""}, case, 5)
    assert failure.value.evidence["models"] == ["fixed-model"]
    assert failure.value.evidence["observed_status"] == "blocked"
    assert len(failure.value.evidence["trace_sha256"]) == 64
