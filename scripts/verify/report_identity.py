#!/usr/bin/env python3
"""补齐验证报告缺失的执行事实并规范化附件路径。

阶段交付工具只接收结论、证据和验证脚本，镜像标签、镜像编号、证据级别和
附件路径由宿主补齐。这里只补缺失字段、只把候选目录内的绝对路径改成相对
路径，不改写已有值和结论；没有变化时保持原字节不动，避免让已验收回执的
摘要失效。
"""

import argparse
import json
import sys
from pathlib import Path

IDENTITY_KEYS = ("occurrence_id", "semantic_id", "run_id")
EVIDENCE_SOURCES = (
    "verdict.json",
    "runner-artifacts/verdict.json",
    "runner-artifacts/verify-report.json",
    "result.json",
)


def resolve_evidence_class(folder):
    """从候选目录内的执行产物读取证据级别，缺省返回空串。

    智能体可能手写顶层报告，把执行脚本给出的结论留在执行器产物子目录，
    这里按固定顺序读取，避免把真实的运行期结论降级为缺失字段。
    """
    for name in EVIDENCE_SOURCES:
        path = Path(folder) / name
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if isinstance(data, dict) and data.get("evidence_class"):
            return str(data["evidence_class"])
    return ""


def portable(value, folder):
    """把候选目录内的绝对路径改成相对路径，其余路径原样保留。"""
    if not isinstance(value, str) or not value:
        return value
    path = Path(value)
    if not path.is_absolute():
        return value
    if str(path).startswith("/verify/"):
        return Path(str(path)[len("/verify/"):]).as_posix()
    try:
        return path.resolve().relative_to(folder).as_posix()
    except ValueError:
        return value


def portable_evidence(value, folder):
    """证据路径只把候选证据目录内的绝对路径改成相对路径。

    交付校验把不以 evidence/ 开头的相对证据解释为候选证据目录下的文件，
    因此证据目录以外的绝对路径必须保持原样，否则会被判成缺失附件。
    """
    if not isinstance(value, str) or not value:
        return value
    path = Path(value)
    if not path.is_absolute():
        return value
    if str(path).startswith("/verify/evidence/"):
        return Path(str(path)[len("/verify/"):]).as_posix()
    try:
        relative = path.resolve().relative_to(folder / "evidence")
    except ValueError:
        return value
    return ("evidence" / relative).as_posix()


def enrich(data, folder, *, image="", image_id="", occurrence_id="", semantic_id="",
           run_id="", evidence_class=""):
    """返回 (补齐后的报告, 是否有变化)。"""
    folder = Path(folder).resolve()
    changed = False
    if not evidence_class:
        evidence_class = resolve_evidence_class(folder)

    def fill(key, value):
        nonlocal changed
        if value and not data.get(key):
            data[key] = value
            changed = True

    fill("occurrence_id", occurrence_id)
    fill("semantic_id", semantic_id)
    fill("run_id", run_id)
    fill("image", image)
    fill("image_id", image_id)
    fill("evidence_class", evidence_class)

    evidence = data.get("evidence")
    if isinstance(evidence, list):
        normalized = [portable_evidence(item, folder) for item in evidence]
        if normalized != evidence:
            data["evidence"] = normalized
            changed = True
    for key in ("harness", "finding_file"):
        if isinstance(data.get(key), str):
            value = portable(data[key], folder)
            if value != data[key]:
                data[key] = value
                changed = True
    artifacts = data.get("artifacts")
    if isinstance(artifacts, dict):
        normalized = {key: portable(value, folder) for key, value in artifacts.items()}
        if normalized != artifacts:
            data["artifacts"] = normalized
            changed = True

    return data, changed


def apply(path, *, image="", image_id="", occurrence_id="", semantic_id="", run_id="",
          evidence_class="", folder=None):
    """补齐报告并按需原子写回；返回是否改写了文件。"""
    path = Path(path)
    folder = Path(folder) if folder else path.parent
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError("验证报告必须是 JSON 对象")
    enriched, changed = enrich(
        data, folder,
        image=image, image_id=image_id,
        occurrence_id=occurrence_id, semantic_id=semantic_id, run_id=run_id,
        evidence_class=evidence_class,
    )
    if not changed:
        return False
    temp = path.with_suffix(path.suffix + ".identity.tmp")
    temp.write_text(json.dumps(enriched, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temp.replace(path)
    return True


def main():
    parser = argparse.ArgumentParser(description="补齐验证报告的执行事实与附件路径")
    parser.add_argument("--report", required=True)
    parser.add_argument("--folder")
    parser.add_argument("--image", default="")
    parser.add_argument("--image-id", default="")
    parser.add_argument("--occurrence-id", default="")
    parser.add_argument("--semantic-id", default="")
    parser.add_argument("--run-id", default="")
    parser.add_argument("--evidence-class", default="")
    args = parser.parse_args()
    try:
        changed = apply(
            args.report, folder=args.folder, image=args.image, image_id=args.image_id,
            occurrence_id=args.occurrence_id, semantic_id=args.semantic_id,
            run_id=args.run_id, evidence_class=args.evidence_class,
        )
    except (OSError, ValueError) as exc:
        print(f"report_identity: {exc}", file=sys.stderr)
        return 2
    print("changed" if changed else "unchanged")
    return 0


if __name__ == "__main__":
    sys.exit(main())
