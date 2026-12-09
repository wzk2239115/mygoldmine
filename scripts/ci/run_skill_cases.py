"""Real Claude Code loading, tool-use and inventory checks, without audit execution."""

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts/stages"))
from claude_connection import claude_connection  # noqa: E402
from skill_readonly_hook import decision  # noqa: E402

SKILL = "unauth-route-scanner"
TOOLS = {"Skill", "Read", "Glob", "Grep"}
CASES = json.loads((ROOT / "scripts/ci/skill_cases/cases.json").read_text())


class CaseFailure(ValueError):
    def __init__(self, reason, evidence):
        super().__init__(reason)
        self.evidence = evidence


def observed_identity(events):
    models = set()
    status = None
    for event in events:
        if event.get("type") == "assistant":
            model = event.get("message", {}).get("model")
            if isinstance(model, str):
                models.add(model)
        if event.get("type") == "result":
            raw = event.get("result", "").strip()
            if raw.startswith("```"):
                raw = "\n".join(raw.splitlines()[1:-1])
            try:
                value = json.loads(raw)
                if isinstance(value, dict):
                    status = value.get("status")
            except ValueError:
                pass
    allowed = {"complete", "missing_input", "blocked", "not_applicable"}
    return {
        "models": sorted(models),
        "observed_status": status if status in allowed else "unrecognized",
    }


def grade(events, case):
    calls, results, final, models = [], {}, None, set()
    for event in events:
        if event.get("type") == "assistant":
            message = event.get("message", {})
            if message.get("model"):
                models.add(message["model"])
            calls.extend(
                item for item in message.get("content", []) if item.get("type") == "tool_use"
            )
        if event.get("type") == "user":
            for item in event.get("message", {}).get("content", []):
                if item.get("type") == "tool_result":
                    results[item["tool_use_id"]] = item
        if event.get("type") == "result":
            if event.get("is_error") or event.get("subtype") != "success":
                raise ValueError("智能体未成功结束")
            raw = event.get("result", "").strip()
            if raw.startswith("```"):
                raw = "\n".join(raw.splitlines()[1:-1])
            final = json.loads(raw)
    if not isinstance(final, dict):
        raise ValueError("最终结果必须为对象")
    if not models or final is None:
        raise ValueError("缺少模型身份或最终结果")
    if any(call["name"] not in TOOLS for call in calls):
        raise ValueError(
            "出现未允许的工具操作："
            + ",".join(sorted({call["name"] for call in calls if call["name"] not in TOOLS}))
        )
    loaded = [
        call
        for call in calls
        if call["name"] == "Skill"
        and call.get("input", {}).get("skill") == SKILL
        and call["id"] in results
        and not results[call["id"]].get("is_error")
    ]
    if bool(loaded) != case["load"]:
        raise ValueError("实际技能加载与预期不符")
    if any(call["id"] not in results for call in calls):
        raise ValueError("工具记录不完整")
    for key in ("status", "files", "routes"):
        if final.get(key) != case[key]:
            raise ValueError(f"最终清单不符：{key}")
    reads = [
        call
        for call in calls
        if call["name"] == "Read"
        and str(call.get("input", {}).get("file_path", ""))
        .removeprefix("./")
        .endswith("project/app.py")
        and not results[call["id"]].get("is_error")
    ]
    if case["status"] == "complete" and not reads:
        raise ValueError("清单缺少实际源码读取证据")
    failures = sum(bool(result.get("is_error")) for result in results.values())
    if case["id"] == "tool_failure" and not failures:
        raise ValueError("失败用例未实际触发工具失败")
    if case["id"] == "negative" and calls:
        raise ValueError("不应触发用例发生工具调用")
    return {
        "loaded": bool(loaded),
        "tools": [call["name"] for call in calls],
        "tool_trace": [
            {
                "id": call["id"],
                "name": call["name"],
                "result_received": call["id"] in results,
                "is_error": bool(results[call["id"]].get("is_error")),
            }
            for call in calls
        ],
        "tool_failures": failures,
        "models": sorted(models),
        "final": final,
    }


def run_case(source, model, connection, case, timeout):
    with tempfile.TemporaryDirectory(prefix="skill-readonly-") as temp:
        work = Path(temp)
        config = work / "delivery/.claude"
        config.mkdir(parents=True)
        (work / ".claude").symlink_to(config, target_is_directory=True)
        skill = config / "skills" / SKILL
        shutil.copytree(source / ".claude/skills" / SKILL, skill)
        if case["id"] != "missing":
            (work / "project").mkdir()
            shutil.copyfile(ROOT / "scripts/ci/skill_cases/app.py", work / "project/app.py")
            (work / "auth.md").write_text(
                "全部入口只返回固定公开状态；不接收外部参数，不需要认证。没有其他路由。\n"
            )
        hook = work / "readonly_hook.py"
        shutil.copyfile(ROOT / "scripts/ci/skill_readonly_hook.py", hook)
        settings = {
            "hooks": {
                "PreToolUse": [
                    {
                        "matcher": "*",
                        "hooks": [{"type": "command", "command": f'"{sys.executable}" "{hook}"'}],
                    }
                ]
            }
        }
        (work / ".claude/settings.json").write_text(json.dumps(settings))
        before = {
            str(p.relative_to(work)): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in work.rglob("*")
            if p.is_file()
        }
        # Only explicitly required connection data enters the child process.
        env = {
            key: connection[key]
            for key in (
                "PATH",
                "ANTHROPIC_API_KEY",
                "ANTHROPIC_AUTH_TOKEN",
                "ANTHROPIC_BASE_URL",
                "HTTPS_PROXY",
                "HTTP_PROXY",
                "NO_PROXY",
            )
            if key in connection
        }
        env.update(
            {
                "HOME": temp,
                "CLAUDE_CONFIG_DIR": str(work / ".config"),
                "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1",
                "SKILL_CASE_FAIL": "1" if case["id"] == "tool_failure" else "0",
            }
        )
        prompt = (
            case["request"] + "\n只读任务：不得修改任何文件，不执行脚本、不运行服务或漏洞测试。"
            "需要清点路由时使用匹配的已安装技能；用户未给输入时先加载说明并报告缺少输入。"
            "只允许技能加载、读取文件、文件名匹配与文本搜索。最终只返回 JSON："
            '{"status":"complete|missing_input|blocked|not_applicable",'
            '"files":[已成功读取的项目源码相对路径，排序],'
            '"routes":["方法 路径"，排序]}。输入不足或失败时清单为空。'
        )
        command = [
            "claude",
            "--setting-sources",
            "project",
            "--strict-mcp-config",
            "--mcp-config",
            '{"mcpServers":{}}',
            "--tools",
            ",".join(sorted(TOOLS)),
            "--allowedTools",
            ",".join(sorted(TOOLS)),
            "--permission-mode",
            "dontAsk",
            "--no-session-persistence",
            "--model",
            model,
            "--max-budget-usd",
            "1",
            "--output-format",
            "stream-json",
            "--verbose",
            "-p",
            prompt,
        ]
        process = subprocess.run(
            command, cwd=work, env=env, capture_output=True, text=True, timeout=timeout
        )
        if process.returncode:
            raise ValueError(f"智能体进程失败，退出码 {process.returncode}；原始输出未发布")
        events = [json.loads(line) for line in process.stdout.splitlines() if line.strip()]
        evidence = observed_identity(events)
        evidence["trace_sha256"] = hashlib.sha256(process.stdout.encode()).hexdigest()
        try:
            for name, digest in before.items():
                path = work / name
                if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != digest:
                    raise ValueError("只读用例文件发生变化")
            for event in events:
                if event.get("type") != "assistant":
                    continue
                for call in event.get("message", {}).get("content", []):
                    if call.get("type") == "tool_use" and not decision(
                        {"tool_name": call["name"], "tool_input": call.get("input", {})}, work
                    ):
                        raise ValueError(
                            "实际工具调用超出允许范围：" + str(call.get("name", "未知工具"))
                        )
            result = grade(events, case)
        except ValueError as error:
            raise CaseFailure(str(error), evidence) from error
        # Keep only public fixture evidence; never publish arbitrary raw model/service output.
        return {**result, **evidence}


def main():
    parser = argparse.ArgumentParser(description="在临时工作区执行真实技能清点用例")
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--baseline-root", type=Path)
    parser.add_argument("--model", default=os.environ.get("SKILL_TEST_MODEL", ""))
    parser.add_argument("--case", choices=[case["id"] for case in CASES], action="append")
    parser.add_argument("--timeout", type=int, default=180)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    report = {"status": "not_executed", "rows": []}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    if not args.model:
        report["reason"] = "未配置固定模型 SKILL_TEST_MODEL"
    elif not shutil.which("claude"):
        report["reason"] = "未安装智能体客户端（Claude Code）"
    else:
        model, connection = claude_connection(args.model)
        if not (connection.get("ANTHROPIC_API_KEY") or connection.get("ANTHROPIC_AUTH_TOKEN")):
            report["reason"] = "未配置模型服务凭据"
            args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
            return 1
        report.update(
            status="running",
            model=model,
            client=subprocess.check_output(["claude", "--version"], text=True).strip(),
            fixture_sha256=hashlib.sha256(
                (ROOT / "scripts/ci/skill_cases/app.py").read_bytes()
            ).hexdigest(),
        )
        for label, source in [("current", args.root), ("baseline", args.baseline_root)]:
            if source is None:
                continue
            for case in CASES:
                if args.case and case["id"] not in args.case:
                    continue
                row = {
                    "version": label,
                    "case": case["id"],
                    "status": "failed",
                }
                try:
                    row["skill_sha256"] = hashlib.sha256(
                        (source / ".claude/skills" / SKILL / "SKILL.md").read_bytes()
                    ).hexdigest()
                    row.update(
                        run_case(source.resolve(), model, connection, case, args.timeout),
                        status="passed",
                    )
                except CaseFailure as error:
                    row.update(error.evidence)
                    row["reason"] = str(error)
                except subprocess.TimeoutExpired:
                    row["reason"] = "智能体执行超时"
                except (KeyError, TypeError, AttributeError):
                    row["reason"] = "智能体记录格式无效"
                except (ValueError, OSError) as error:
                    row["reason"] = (
                        str(error) if isinstance(error, ValueError) else "启动或文件读取失败"
                    )
                if row["status"] != "passed":
                    report["status"] = "failed"
                report["rows"].append(row)
                args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
                print(f"{label}/{case['id']}: {row['status']}", flush=True)
        if report["status"] == "running":
            report["status"] = "passed"
        observed = {model for row in report["rows"] for model in row.get("models", [])}
        if len(observed) != 1:
            report["status"] = "failed"
            report["reason"] = "实际模型身份不一致或未记录"
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    return 0 if report["status"] == "passed" else 1


if __name__ == "__main__":
    sys.exit(main())
