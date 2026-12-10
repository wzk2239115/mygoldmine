import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "workflow"))

import audit_scope  # noqa: E402 - repository-local script import


def git(repo, *args):
    return subprocess.run(
        ["git", "-C", str(repo), *args], capture_output=True, text=True, check=True
    ).stdout.strip()


def make_repo(path):
    path.mkdir(parents=True, exist_ok=True)
    git(path, "init", "-q")
    git(path, "config", "user.email", "audit@example.com")
    git(path, "config", "user.name", "audit")
    git(path, "config", "commit.gpgsign", "false")
    return path


def commit(path, message="c"):
    git(path, "add", "-A")
    git(path, "commit", "-q", "-m", message)
    return git(path, "rev-parse", "HEAD")


def test_commit_scope_lists_changed_files_and_added_lines(tmp_path):
    repo = make_repo(tmp_path / "repo")
    (repo / "app.py").write_text("a = 1\nb = 2\n", encoding="utf-8")
    base = commit(repo, "base")
    (repo / "app.py").write_text("a = 1\nb = 3\nc = 4\n", encoding="utf-8")
    (repo / "new.txt").write_text("x\n", encoding="utf-8")
    head = commit(repo, "head")

    scope = audit_scope.write_scope(repo, tmp_path / "out", mode="commit")

    assert scope["mode"] == "commit"
    assert scope["base"] == base
    assert scope["head"] == head
    assert scope["base_available"] is True
    by_path = {item["path"]: item for item in scope["files"]}
    assert "app.py" in by_path and "new.txt" in by_path
    assert by_path["new.txt"]["status"] == "A"
    # app.py 第 2 行被替换、第 3 行新增，合并为新增区间 2-3。
    assert by_path["app.py"]["added_lines"] == [[2, 3]]
    assert (tmp_path / "out" / "diff.patch").exists()


def test_first_commit_degrades_without_base(tmp_path):
    repo = make_repo(tmp_path / "repo")
    (repo / "app.py").write_text("a = 1\n", encoding="utf-8")
    commit(repo, "only")

    scope = audit_scope.write_scope(repo, tmp_path / "out", mode="commit")

    assert scope["base_available"] is False
    assert scope["files"] == []
    assert "首次提交" in scope["degrade_reason"]
    assert scope["diff_path"] == ""
    assert not (tmp_path / "out" / "diff.patch").exists()
    assert "没有父提交" in audit_scope.brief(scope)


def test_shallow_commit_scope_deepens_to_reach_parent(tmp_path):
    origin = make_repo(tmp_path / "origin")
    (origin / "app.py").write_text("a = 1\n", encoding="utf-8")
    base = commit(origin, "base")
    (origin / "app.py").write_text("a = 1\nb = 2\n", encoding="utf-8")
    head = commit(origin, "head")
    clone = tmp_path / "clone"
    subprocess.run(
        ["git", "clone", "-q", "--depth", "1", origin.as_uri(), str(clone)],
        check=True,
        capture_output=True,
        text=True,
    )
    assert git(clone, "rev-parse", "--is-shallow-repository") == "true"

    scope = audit_scope.write_scope(clone, tmp_path / "out", mode="commit")

    assert scope["base"] == base
    assert scope["head"] == head
    assert scope["base_available"] is True
    assert [item["path"] for item in scope["files"]] == ["app.py"]


def test_shallow_commit_scope_fails_when_parent_cannot_be_fetched(tmp_path):
    origin = make_repo(tmp_path / "origin")
    (origin / "app.py").write_text("a = 1\n", encoding="utf-8")
    commit(origin, "base")
    (origin / "app.py").write_text("a = 1\nb = 2\n", encoding="utf-8")
    commit(origin, "head")
    clone = tmp_path / "clone"
    subprocess.run(
        ["git", "clone", "-q", "--depth", "1", origin.as_uri(), str(clone)],
        check=True,
        capture_output=True,
        text=True,
    )
    git(clone, "remote", "remove", "origin")

    with pytest.raises(audit_scope.ScopeError, match="补全历史失败"):
        audit_scope.write_scope(clone, tmp_path / "out", mode="commit")


def test_range_scope_uses_given_base(tmp_path):
    repo = make_repo(tmp_path / "repo")
    (repo / "app.py").write_text("a = 1\n", encoding="utf-8")
    base = commit(repo, "base")
    (repo / "app.py").write_text("a = 1\nb = 2\n", encoding="utf-8")
    commit(repo, "middle")
    (repo / "app.py").write_text("a = 1\nb = 2\nc = 3\n", encoding="utf-8")
    head = commit(repo, "head")

    scope = audit_scope.write_scope(repo, tmp_path / "out", mode="range", base=base, head=head)

    assert scope["base"] == base
    assert scope["head"] == head
    assert scope["files"][0]["path"] == "app.py"
    assert scope["files"][0]["added"] == 2


def test_branch_scope_uses_merge_base(tmp_path):
    repo = make_repo(tmp_path / "repo")
    (repo / "app.py").write_text("base\n", encoding="utf-8")
    commit(repo, "base")
    default = git(repo, "rev-parse", "--abbrev-ref", "HEAD")
    git(repo, "checkout", "-q", "-b", "feature")
    (repo / "feature.py").write_text("feature\n", encoding="utf-8")
    commit(repo, "feature work")
    git(repo, "checkout", "-q", default)
    (repo / "main.py").write_text("main\n", encoding="utf-8")
    commit(repo, "main work")
    git(repo, "checkout", "-q", "feature")

    scope = audit_scope.write_scope(repo, tmp_path / "out", mode="branch", base=default)

    expected = git(repo, "merge-base", default, "feature")
    assert scope["merge_base"] == expected
    assert scope["base"] == expected
    paths = {item["path"] for item in scope["files"]}
    assert "feature.py" in paths
    assert "main.py" not in paths


def test_branch_without_base_ref_degrades(tmp_path):
    repo = make_repo(tmp_path / "repo")
    (repo / "app.py").write_text("a\n", encoding="utf-8")
    commit(repo, "only")

    scope = audit_scope.write_scope(repo, tmp_path / "out", mode="branch", base="missing")

    assert scope["base_available"] is False
    assert "missing" in scope["degrade_reason"]


def test_rename_is_reported_with_old_path(tmp_path):
    repo = make_repo(tmp_path / "repo")
    (repo / "old.py").write_text("a\nb\nc\n", encoding="utf-8")
    commit(repo, "base")
    git(repo, "mv", "old.py", "new.py")
    commit(repo, "rename")

    scope = audit_scope.write_scope(repo, tmp_path / "out", mode="commit")

    entry = scope["files"][0]
    assert entry["path"] == "new.py"
    assert entry.get("old_path") == "old.py"
    assert entry["status"] == "R"


def test_report_requires_scope_and_attribution(tmp_path):
    repo = make_repo(tmp_path / "repo")
    (repo / "app.py").write_text("a\n", encoding="utf-8")
    commit(repo, "base")
    (repo / "app.py").write_text("a\nb\n", encoding="utf-8")
    commit(repo, "head")
    scope = audit_scope.write_scope(repo, tmp_path / "out", mode="commit")

    errors = audit_scope.validate_report({}, scope)
    assert any("scope" in item for item in errors)

    report = {
        "scope": {"mode": "commit", "base": scope["base"], "head": scope["head"], "files": []},
        "findings": [{"id": "F-1"}],
    }
    errors = audit_scope.validate_report(report, scope)
    assert any("diff_attribution" in item for item in errors)

    report["findings"][0]["diff_attribution"] = "introduced"
    assert audit_scope.validate_report(report, scope) == []


def test_report_rejects_introduced_without_base(tmp_path):
    repo = make_repo(tmp_path / "repo")
    (repo / "app.py").write_text("a\n", encoding="utf-8")
    commit(repo, "only")
    scope = audit_scope.write_scope(repo, tmp_path / "out", mode="commit")

    report = {
        "scope": {"mode": "commit", "base": "", "head": scope["head"], "files": []},
        "findings": [{"id": "F-1", "diff_attribution": "introduced"}],
    }
    errors = audit_scope.validate_report(report, scope)
    assert any("没有基线对照" in item for item in errors)


def test_scope_requires_target_commit_checked_out(tmp_path):
    repo = make_repo(tmp_path / "repo")
    (repo / "app.py").write_text("a\n", encoding="utf-8")
    base = commit(repo, "base")
    (repo / "app.py").write_text("a\nb\n", encoding="utf-8")
    head = commit(repo, "head")
    git(repo, "checkout", "-q", base)

    with pytest.raises(audit_scope.ScopeError) as error:
        audit_scope.write_scope(repo, tmp_path / "out", mode="commit", head=head)

    assert "检出" in str(error.value)
    assert not (tmp_path / "out" / "scope.json").exists()


def test_full_scope_skips_report_contract(tmp_path):
    repo = make_repo(tmp_path / "repo")
    (repo / "app.py").write_text("a\n", encoding="utf-8")
    commit(repo, "only")

    scope = audit_scope.write_scope(repo, tmp_path / "out", mode="full")

    assert scope["mode"] == "full"
    assert scope["files"] == []
    assert audit_scope.validate_report({"findings": [{"id": "F-1"}]}, scope) == []


def test_brief_lists_files_and_constraints(tmp_path):
    repo = make_repo(tmp_path / "repo")
    (repo / "app.py").write_text("a\n", encoding="utf-8")
    commit(repo, "base")
    (repo / "app.py").write_text("a\nb\n", encoding="utf-8")
    commit(repo, "head")
    scope = audit_scope.write_scope(repo, tmp_path / "out", mode="commit")

    text = audit_scope.brief(scope)
    assert "审计范围" in text
    assert "app.py" in text
    assert "diff_attribution" in text
