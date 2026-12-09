"""Deterministic checks for repository skills and copied delivery trees."""

import argparse
import ast
import hashlib
import json
import re
import subprocess
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]


def inventory(root, legacy=None, selected=None):
    legacy = set(legacy or [])
    observed_legacy = set()
    base = Path(root) / ".claude/skills"
    if not base.is_dir():
        raise ValueError("技能目录不存在")
    files = {}
    names = set()
    resource_only = {"case-studies-analyzer"}
    for directory in base.iterdir():
        if directory.is_dir() and not (directory / "SKILL.md").is_file():
            if directory.name not in resource_only:
                raise ValueError(f"技能目录缺少入口：{directory}")
    for skill in sorted(base.glob("*/SKILL.md")):
        if selected and skill.parent.name not in selected:
            continue
        text = skill.read_text(encoding="utf-8")
        match = re.match(r"---\n(.*?)\n---\n", text, re.S)
        if not match:
            raise ValueError(f"技能元数据缺失：{skill}")
        try:
            metadata = yaml.safe_load(match[1])
        except yaml.YAMLError as error:
            raise ValueError(f"技能元数据无法解析：{skill}") from error
        if not isinstance(metadata, dict):
            raise ValueError(f"技能元数据必须为对象：{skill}")
        fields = {}
        for key in ("name", "description"):
            values = re.findall(r"^" + key + r":\s*(.+)$", match[1], re.M)
            if len(values) != 1 or not values[0].strip():
                raise ValueError(f"技能元数据无效：{skill} {key}")
            if not isinstance(metadata.get(key), str) or not metadata[key].strip():
                raise ValueError(f"技能元数据必须为非空文本：{skill} {key}")
            fields[key] = metadata[key]
        if not re.fullmatch(r"[a-z0-9-]+", fields["name"]) or fields["name"] in names:
            raise ValueError(f"技能名称无效或重复：{skill}")
        names.add(fields["name"])
        # Validate explicit local Markdown links and concrete support-resource paths.
        refs = re.findall(r"\]\(([^\s)#]+)(?:#[^)]*)?\)", text)
        refs += re.findall(r"(?<![\w/])((?:references|scripts)/[\w./-]+\.(?:md|py|sh|json))", text)
        for ref in set(refs):
            if "://" in ref or ref.startswith("#") or any(x in ref for x in ("{", "*", "<")):
                continue
            target = (skill.parent / ref).resolve()
            if ref.startswith("scripts/") and (Path(root) / ref).is_file():
                target = (Path(root) / ref).resolve()
            key = f"{skill.parent.name}:{ref}"
            if not target.is_file() and key in legacy:
                observed_legacy.add(key)
                continue
            if not target.is_relative_to(Path(root).resolve()) or not target.is_file():
                raise ValueError(f"技能引用资源不存在或越界：{skill} {ref}")
            if target.suffix == ".py":
                ast.parse(target.read_bytes(), filename=str(target))
            elif target.suffix == ".sh":
                subprocess.run(["bash", "-n", str(target)], check=True, capture_output=True)
            files[str(target.relative_to(root))] = hashlib.sha256(target.read_bytes()).hexdigest()
        for file in sorted(skill.parent.rglob("*")):
            if "__pycache__" in file.parts:
                continue
            if file.is_symlink() and (
                not file.resolve().is_relative_to(Path(root).resolve()) or not file.is_file()
            ):
                raise ValueError(f"技能资源链接缺失或越界：{file}")
            if not file.is_file():
                continue
            if file.suffix == ".py":
                ast.parse(file.read_bytes(), filename=str(file))
            elif file.suffix == ".sh":
                subprocess.run(["bash", "-n", str(file)], check=True, capture_output=True)
            if file.is_symlink():
                files[str(file.resolve().relative_to(root))] = hashlib.sha256(
                    file.read_bytes()
                ).hexdigest()
            files[str(file.relative_to(root))] = hashlib.sha256(file.read_bytes()).hexdigest()
    if selected and set(selected) - {p.parent.name for p in base.glob("*/SKILL.md")}:
        raise ValueError("指定技能不存在")
    if not selected:
        for directory in resource_only:
            for file in (base / directory).rglob("*"):
                if file.is_symlink() or (file.exists() and not file.resolve().is_relative_to(root)):
                    raise ValueError("参考资料目录存在越界资源")
                if file.is_file() and "__pycache__" not in file.parts:
                    files[str(file.relative_to(root))] = hashlib.sha256(
                        file.read_bytes()
                    ).hexdigest()
        for file in base.iterdir():
            if file.is_file():
                files[str(file.relative_to(root))] = hashlib.sha256(file.read_bytes()).hexdigest()
    if not names:
        raise ValueError("技能目录为空")
    return {
        "schema_version": 1,
        "skills": sorted(names),
        "files": files,
        "legacy_missing": sorted(observed_legacy),
    }


def main():
    parser = argparse.ArgumentParser(description="检查技能元数据、资源和配套脚本")
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--delivery-root", type=Path)
    parser.add_argument("--manifest", type=Path)
    parser.add_argument("--installed-root", type=Path)
    parser.add_argument("--strict-resources", action="store_true")
    parser.add_argument("--skill", action="append")
    args = parser.parse_args()
    legacy = json.loads((ROOT / "scripts/ci/skill-resource-legacy.json").read_text())
    result = inventory(args.root.resolve(), legacy, args.skill)
    if args.delivery_root and inventory(args.delivery_root.resolve(), legacy, args.skill) != result:
        raise ValueError("交付目录与仓库技能资源不一致")
    if (
        args.installed_root
        and (args.installed_root / ".claude").resolve() != (args.root / ".claude").resolve()
    ):
        raise ValueError("安装目录未链接到指定版本的技能配置")
    if args.strict_resources and result["legacy_missing"]:
        raise ValueError("仍有历史缺失引用，不能声明完整资源发布检查通过")
    if args.manifest:
        args.manifest.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
    print(f"历史缺失引用（未通过完整资源检查）：{len(result['legacy_missing'])} 项")
    print(f"技能检查通过：{len(result['skills'])} 项技能，{len(result['files'])} 个文件")


if __name__ == "__main__":
    main()
