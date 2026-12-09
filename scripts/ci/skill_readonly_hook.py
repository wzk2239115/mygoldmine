"""Restrict native tools to the disposable case directory."""

import json
import os
import sys
from pathlib import Path


def decision(event, root, fail_read=False):
    name, args = event.get("tool_name"), event.get("tool_input", {})
    if name == "Skill":
        return args.get("skill") == "unauth-route-scanner"
    if name not in ("Read", "Glob", "Grep"):
        return False
    raw = args.get("file_path") if name == "Read" else args.get("path", ".")
    if not isinstance(raw, str):
        return False
    target = (root / raw).resolve()
    if not target.is_relative_to(root.resolve()):
        return False
    if name == "Glob" and (
        Path(args.get("pattern", "")).is_absolute() or ".." in Path(args.get("pattern", "")).parts
    ):
        return False
    if fail_read and name in ("Glob", "Grep"):
        return False
    if fail_read and (target == root / "project" or target.is_relative_to(root / "project")):
        return False
    return True


if __name__ == "__main__":
    allowed = decision(json.load(sys.stdin), Path.cwd(), os.environ.get("SKILL_CASE_FAIL") == "1")
    print(
        json.dumps(
            {
                "hookSpecificOutput": {
                    "hookEventName": "PreToolUse",
                    "permissionDecision": "allow" if allowed else "deny",
                    "permissionDecisionReason": (
                        "只允许读取临时用例内的技能与项目；"
                        "失败用例拒绝源码读取。"
                    ),
                }
            }
        )
    )
