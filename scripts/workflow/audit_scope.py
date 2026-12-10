#!/usr/bin/env python3
"""生成和检查审计范围（整仓、单次提交、提交区间、分支合并基点）。

范围只约束“优先深入检查哪里”，不虚构覆盖率：未变更代码可以作为调用链上下文读取，
但不能写成“已覆盖”或“安全”。

用法：
  python3 scripts/workflow/audit_scope.py prepare --target DIR --run-dir DIR \
      --mode commit|range|branch|full [--base REF] [--head REF] [--compare-base]
  python3 scripts/workflow/audit_scope.py brief --scope FILE
  python3 scripts/workflow/audit_scope.py check-report --scope FILE --report FILE
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

MODES = ("full", "commit", "range", "branch")
ATTRIBUTIONS = ("introduced", "affected", "out_of_scope")
HUNK_RE = re.compile(r"^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@")


class ScopeError(Exception):
    def __init__(self, message, code=4):
        super().__init__(message)
        self.code = code


def _git(target, args, timeout=120, binary=False):
    command = ["git", "-c", "core.quotepath=false", "-C", str(target), *args]
    try:
        result = subprocess.run(
            command, capture_output=True, timeout=timeout, check=False
        )
    except FileNotFoundError as exc:
        raise ScopeError("找不到 git 命令") from exc
    except subprocess.TimeoutExpired as exc:
        raise ScopeError("读取 Git 信息超时") from exc
    if binary:
        return result
    return result


def rev_parse(target, ref):
    result = _git(target, ["rev-parse", "--verify", "--quiet", ref])
    if result.returncode != 0:
        return ""
    return result.stdout.decode("utf-8", "replace").strip()


def is_shallow(target):
    result = _git(target, ["rev-parse", "--is-shallow-repository"])
    return (
        result.returncode == 0
        and result.stdout.decode("utf-8", "replace").strip() == "true"
    )


def parent_of(target, head):
    """可遍历时的父提交（受浅克隆边界影响）。"""
    result = _git(target, ["rev-parse", "--verify", "--quiet", f"{head}^1"])
    if result.returncode != 0:
        return ""
    return result.stdout.decode("utf-8", "replace").strip()


def parent_from_object(target, head):
    """直接从提交对象读取第一父提交，浅克隆也能拿到编号。"""
    result = _git(target, ["cat-file", "-p", head])
    if result.returncode != 0:
        return ""
    for line in result.stdout.split(b"\n"):
        if line.startswith(b"parent "):
            return line[len(b"parent "):].decode("utf-8", "replace").strip()
    return ""


def fetch_commit(target, sha):
    """只补取目标父提交本身（深度 1），避免拉取整段历史。

    默认走干净代理配置，避免环境代理变量劫持对公开仓库的拉取。
    """
    print(f"[scope] 浅克隆缺少父提交，正在补取 {sha[:10]}", file=sys.stderr)
    result = _git(
        target,
        [
            "-c", "http.proxy=", "-c", "https.proxy=",
            "fetch", "--depth", "1", "--no-tags", "origin", sha,
        ],
        timeout=600,
    )
    if result.returncode != 0:
        detail = result.stderr.decode("utf-8", "replace").strip().splitlines()
        print(f"[scope] 补取父提交失败：{detail[-1] if detail else '未知错误'}", file=sys.stderr)
        return False
    return True


def resolve_commit_base(target, head):
    """返回 (base_sha, merge_base, reason)。浅克隆先补父提交再判断是否首提交。"""
    sha = parent_of(target, head)
    if sha:
        return sha, sha, ""
    parent = parent_from_object(target, head)
    if not parent:
        return "", "", "目标提交没有父提交（首次提交）"
    if rev_parse(target, f"{parent}^{{commit}}"):
        return parent, parent, ""
    if not is_shallow(target):
        raise ScopeError("目标提交的父对象缺失，仓库可能已损坏；请重新克隆")
    if fetch_commit(target, parent):
        return parent, parent, ""
    raise ScopeError(
        "浅克隆缺少父提交且补全历史失败；请先执行 git fetch --unshallow，或改用整仓范围"
    )


def default_base_ref(target):
    result = _git(target, ["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"])
    if result.returncode == 0:
        ref = result.stdout.decode("utf-8", "replace").strip()
        if ref:
            return ref
    for ref in ("origin/main", "origin/master", "main", "master"):
        if rev_parse(target, ref):
            return ref
    return ""


def resolve_base(target, mode, base, head):
    """返回 (base_sha, merge_base, reason)。base_sha 为空表示无法取得基线。"""
    if mode == "range":
        sha = rev_parse(target, base)
        if not sha:
            missing = base if base else "未填写"
            if base and is_shallow(target):
                return (
                    "",
                    "",
                    f"浅克隆中不存在基线引用 {missing}；请先执行 git fetch --unshallow，或改用整仓范围",
                )
            return "", "", f"基线引用不存在：{missing}"
        return sha, sha, ""
    if mode == "branch":
        ref = base or default_base_ref(target)
        if not ref:
            if is_shallow(target):
                return "", "", "浅克隆中没有可比较的基础分支；请先执行 git fetch --unshallow，或改用此提交/整仓范围"
            return "", "", "未找到可比较的基础分支"
        if not rev_parse(target, ref):
            if is_shallow(target):
                return "", "", f"浅克隆中不存在基础分支 {ref}；请先执行 git fetch --unshallow，或改用此提交/整仓范围"
            return "", "", f"基础分支不存在：{ref}"
        result = _git(target, ["merge-base", ref, head])
        if result.returncode != 0:
            if is_shallow(target):
                return "", "", f"浅克隆缺少共同历史，无法计算 {ref} 与目标提交的合并基点；请先执行 git fetch --unshallow"
            return "", "", f"无法计算 {ref} 与目标提交的合并基点"
        merge = result.stdout.decode("utf-8", "replace").strip()
        if not merge:
            if is_shallow(target):
                return "", "", f"浅克隆缺少共同历史，无法计算 {ref} 与目标提交的合并基点；请先执行 git fetch --unshallow"
            return "", "", f"无法计算 {ref} 与目标提交的合并基点"
        return merge, merge, ""
    if mode == "commit":
        return resolve_commit_base(target, head)
    return "", "", ""


def parse_name_status(data):
    parts = data.split(b"\0")
    entries = []
    index = 0
    while index < len(parts):
        status = parts[index].decode("utf-8", "replace").strip()
        index += 1
        if not status:
            continue
        code = status[0].upper()
        if code in {"R", "C"}:
            if index + 1 >= len(parts):
                break
            old = parts[index].decode("utf-8", "replace")
            new = parts[index + 1].decode("utf-8", "replace")
            index += 2
            entries.append((code, old, new))
        else:
            if index >= len(parts):
                break
            path = parts[index].decode("utf-8", "replace")
            index += 1
            entries.append((code, "", path))
    return entries


def parse_numstat(data):
    parts = data.split(b"\0")
    stats = {}
    index = 0
    while index < len(parts):
        record = parts[index].decode("utf-8", "replace")
        index += 1
        if not record:
            continue
        fields = record.split("\t")
        if len(fields) < 3:
            continue
        added, deleted, path = fields[0], fields[1], fields[2]
        if path == "" and index + 1 < len(parts):
            _old = parts[index].decode("utf-8", "replace")
            new = parts[index + 1].decode("utf-8", "replace")
            index += 2
            path = new
        binary = added == "-" or deleted == "-"
        stats[path] = {
            "added": 0 if binary else int(added or 0),
            "deleted": 0 if binary else int(deleted or 0),
            "binary": binary,
        }
    return stats


def parse_added_ranges(patch):
    ranges = {}
    current = ""
    for line in patch.splitlines():
        if line.startswith("diff --git "):
            current = ""
        elif line.startswith("+++ "):
            path = line[4:].strip()
            if path == "/dev/null":
                current = ""
            else:
                current = path[2:] if path.startswith("b/") else path
                ranges.setdefault(current, [])
        elif line.startswith("--- "):
            path = line[4:].strip()
            if path != "/dev/null":
                candidate = path[2:] if path.startswith("a/") else path
                if not current:
                    current = candidate
        else:
            match = HUNK_RE.match(line)
            if match and current:
                start = int(match.group(1))
                count = int(match.group(2) or "1")
                if count > 0:
                    ranges.setdefault(current, []).append([start, start + count - 1])
    for path, spans in ranges.items():
        ranges[path] = merge_ranges(spans)
    return ranges


def merge_ranges(spans):
    ordered = sorted(spans)
    merged = []
    for start, end in ordered:
        if merged and start <= merged[-1][1] + 1:
            merged[-1][1] = max(merged[-1][1], end)
        else:
            merged.append([start, end])
    return merged


def collect_files(target, base, head):
    names = _git(
        target,
        ["diff", "--name-status", "-z", "--find-renames", base, head, "--"],
    )
    if names.returncode != 0:
        raise ScopeError("读取变更文件失败：" + names.stderr.decode("utf-8", "replace")[:300])
    numstat = _git(
        target, ["diff", "--numstat", "-z", "--find-renames", base, head, "--"]
    )
    stats = parse_numstat(numstat.stdout) if numstat.returncode == 0 else {}
    patch = _git(
        target,
        ["diff", "--unified=0", "--no-color", "--no-ext-diff", "--find-renames", base, head, "--"],
    )
    ranges = (
        parse_added_ranges(patch.stdout.decode("utf-8", "replace"))
        if patch.returncode == 0
        else {}
    )
    entries = []
    for code, old_path, new_path in parse_name_status(names.stdout):
        path = new_path or old_path
        stat = stats.get(path, stats.get(old_path, {}))
        entry = {
            "path": path,
            "status": code,
            "added": int(stat.get("added") or 0),
            "deleted": int(stat.get("deleted") or 0),
            "binary": bool(stat.get("binary")),
            "added_lines": [] if stat.get("binary") else ranges.get(path, []),
        }
        if code in {"R", "C"} and old_path:
            entry["old_path"] = old_path
        entries.append(entry)
    entries.sort(key=lambda item: item["path"])
    return entries


def build_scope(target, mode="full", base="", head="", compare_base=False):
    if mode not in MODES:
        raise ScopeError(f"范围模式必须是 {'|'.join(MODES)}")
    target = Path(target).resolve()
    if not target.is_dir():
        raise ScopeError(f"目标目录不存在：{target}")
    head_sha = rev_parse(target, head or "HEAD") if head else rev_parse(target, "HEAD")
    if not head_sha:
        if mode == "full":
            head_sha = ""
        else:
            raise ScopeError("目标目录不是有效的 Git 仓库或没有提交")
    if mode != "full":
        worktree_head = rev_parse(target, "HEAD")
        if worktree_head != head_sha:
            raise ScopeError(
                f"目标工作副本当前在 {short(worktree_head)}，不是范围目标 {short(head_sha)}；"
                "请先检出目标提交后再启动"
            )
    base_sha = merge_sha = ""
    base_available = True
    degrade_reason = ""
    files = []
    if mode != "full":
        base_sha, merge_sha, degrade_reason = resolve_base(target, mode, base, head_sha)
        base_available = bool(base_sha)
        if base_available:
            files = collect_files(target, base_sha, head_sha)
    scope = {
        "schema_version": 1,
        "mode": mode,
        "base": base_sha,
        "head": head_sha,
        "merge_base": merge_sha,
        "compare_base": bool(compare_base),
        "base_available": base_available,
        "degrade_reason": degrade_reason,
        "files": files,
        "summary": {
            "files": len(files),
            "added_lines": sum(item["added"] for item in files),
            "deleted_lines": sum(item["deleted"] for item in files),
        },
        "diff_path": "diff.patch" if mode != "full" and base_available else "",
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }
    return scope, target, base_sha, head_sha


def write_scope(target, run_dir, mode="full", base="", head="", compare_base=False):
    scope, target_path, base_sha, head_sha = build_scope(target, mode, base, head, compare_base)
    directory = Path(run_dir)
    directory.mkdir(parents=True, exist_ok=True)
    if mode != "full" and scope["base_available"]:
        patch = _git(
            target_path,
            [
                "diff",
                "--binary",
                "--no-color",
                "--no-ext-diff",
                "--find-renames",
                base_sha,
                head_sha,
                "--",
            ],
            timeout=300,
            binary=True,
        )
        if patch.returncode != 0:
            raise ScopeError("生成差异文件失败：" + patch.stderr.decode("utf-8", "replace")[:300])
        (directory / "diff.patch").write_bytes(patch.stdout)
    elif (directory / "diff.patch").exists():
        (directory / "diff.patch").unlink()
    _write_json(directory / "scope.json", scope)
    (directory / "scope.md").write_text(brief(scope), encoding="utf-8")
    return scope


def _write_json(path, payload):
    temporary = path.with_name(f"{path.name}.{__import__('os').getpid()}.tmp")
    temporary.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)


def load_scope(path):
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict) or data.get("mode") not in MODES:
        return None
    return data


def mode_label(mode):
    return {
        "full": "整仓",
        "commit": "单次提交",
        "range": "提交区间",
        "branch": "分支变更",
    }.get(mode, mode)


def short(sha):
    return (sha or "")[:12] or "-"


def brief(scope):
    if not isinstance(scope, dict):
        return ""
    lines = ["## 审计范围（由运行入口固定，不得自行扩大）", ""]
    lines.append(f"- 范围模式：{mode_label(scope.get('mode'))}")
    lines.append(f"- 目标提交：`{scope.get('head') or '未记录'}`")
    if scope.get("mode") != "full":
        lines.append(f"- 基线提交：`{scope.get('base') or '不可用'}`")
        if scope.get("merge_base") and scope.get("merge_base") != scope.get("base"):
            lines.append(f"- 合并基点：`{scope.get('merge_base')}`")
        if not scope.get("base_available"):
            lines.append(f"- 基线说明：{scope.get('degrade_reason') or '无法取得基线'}")
        summary = scope.get("summary") or {}
        files = summary.get("files", 0)
        added = summary.get("added_lines", 0)
        deleted = summary.get("deleted_lines", 0)
        lines.append(f"- 变更规模：{files} 个文件，新增 {added} 行，删除 {deleted} 行")
        if scope.get("diff_path"):
            lines.append(
                f"- 完整差异：`{scope.get('diff_path')}`（同目录，范围目录见 `AUDIT_SCOPE_DIR`）"
            )
    lines.append("")
    files = scope.get("files") if isinstance(scope.get("files"), list) else []
    if files:
        lines.append("### 变更文件（优先深入检查）")
        lines.append("")
        for item in files[:200]:
            if not isinstance(item, dict):
                continue
            path = item.get("path") or ""
            detail = [str(item.get("status") or "M")]
            if item.get("old_path"):
                detail.append(f"由 {item['old_path']} 重命名")
            if item.get("binary"):
                detail.append("二进制")
            else:
                spans = item.get("added_lines") or []
                if spans:
                    valid = (span for span in spans if isinstance(span, list) and len(span) == 2)
                    text = "、".join(f"{a}-{b}" if a != b else str(a) for a, b in valid)
                    detail.append(f"新增行 {text}")
            lines.append(f"- `{path}`（{'；'.join(detail)}）")
        if len(files) > 200:
            lines.append(f"- 其余 {len(files) - 200} 个文件见 scope.json")
        lines.append("")
    lines.extend(
        [
            "### 范围约束",
            "",
            "1. 深入分析上述变更文件、变更行，以及从变更行可达的调用方、入口和信任边界。",
            "2. 未变更文件只能作为调用链上下文读取；不得把未变更区域写成“已覆盖”或“安全”。",
            "3. 报告顶层必须包含 `scope` 对象，写明 mode、base、head 和 files。",
            "4. 每条候选问题必须写 `diff_attribution`，取值为 `introduced`、"
            "`affected` 或 `out_of_scope`。",
            "5. 基线不可用时不得写 `introduced`，只能写 `affected` 或 "
            "`out_of_scope`，并在结论中说明没有基线对照。",
            "",
        ]
    )
    return "\n".join(lines)


def validate_report(report, scope):
    if not isinstance(scope, dict) or scope.get("mode") in (None, "full"):
        return []
    errors = []
    if not isinstance(report, dict):
        return ["范围审计的报告必须是对象"]
    block = report.get("scope")
    if not isinstance(block, dict):
        errors.append("范围审计的报告缺少顶层 scope 对象")
    else:
        for key in ("mode", "base", "head", "files"):
            if key not in block:
                errors.append(f"报告 scope 缺少 {key}")
        if block.get("head") and scope.get("head") and block.get("head") != scope.get("head"):
            errors.append("报告 scope.head 与运行固定的目标提交不一致")
        if not isinstance(block.get("files"), list):
            errors.append("报告 scope.files 必须是数组")
    findings = report.get("findings")
    if not isinstance(findings, list):
        findings = report.get("vulnerabilities")
    if not isinstance(findings, list):
        findings = []
    for index, finding in enumerate(findings):
        if not isinstance(finding, dict):
            continue
        attribution = finding.get("diff_attribution")
        if attribution not in ATTRIBUTIONS:
            errors.append(
                f"第 {index} 条候选问题缺少有效 diff_attribution（{'/'.join(ATTRIBUTIONS)}）"
            )
        elif attribution == "introduced" and not scope.get("base_available"):
            errors.append(f"第 {index} 条候选问题在没有基线对照时不能写 introduced")
    return errors


def main():
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)
    prepare = sub.add_parser("prepare")
    prepare.add_argument("--target", required=True)
    prepare.add_argument("--run-dir", required=True)
    prepare.add_argument("--mode", choices=MODES, default="full")
    prepare.add_argument("--base", default="")
    prepare.add_argument("--head", default="")
    prepare.add_argument("--compare-base", action="store_true")
    briefing = sub.add_parser("brief")
    briefing.add_argument("--scope", required=True)
    check = sub.add_parser("check-report")
    check.add_argument("--scope", required=True)
    check.add_argument("--report", required=True)
    args = parser.parse_args()
    try:
        if args.command == "prepare":
            scope = write_scope(
                args.target,
                args.run_dir,
                mode=args.mode,
                base=args.base,
                head=args.head,
                compare_base=args.compare_base,
            )
            print(
                json.dumps(
                    {
                        "mode": scope["mode"],
                        "base": scope["base"],
                        "head": scope["head"],
                        "files": len(scope["files"]),
                        "base_available": scope["base_available"],
                    },
                    ensure_ascii=False,
                )
            )
            return 0
        scope = load_scope(args.scope)
        if scope is None:
            raise ScopeError(f"无法读取范围文件：{args.scope}")
        if args.command == "brief":
            print(brief(scope), end="")
            return 0
        report = json.loads(Path(args.report).read_text(encoding="utf-8"))
        errors = validate_report(report, scope)
        print(json.dumps({"valid": not errors, "errors": errors}, ensure_ascii=False))
        return 0 if not errors else 2
    except ScopeError as exc:
        print(f"[audit_scope] ERROR: {exc}", file=sys.stderr)
        return exc.code
    except (OSError, ValueError) as exc:
        print(f"[audit_scope] ERROR: {exc}", file=sys.stderr)
        return 4


if __name__ == "__main__":
    raise SystemExit(main())
