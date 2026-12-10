import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts" / "verify"))

from report_identity import apply, enrich, portable_evidence, resolve_evidence_class  # noqa: E402


def _write_report(path: Path, data: dict) -> None:
    path.write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )


def test_enrich_fills_missing_host_facts_and_normalizes_paths(tmp_path: Path) -> None:
    folder = tmp_path / "F-1"
    (folder / "evidence").mkdir(parents=True)
    (folder / "evidence" / "marker.txt").write_text("marker\n", encoding="utf-8")
    (folder / "harness").mkdir()
    (folder / "harness" / "run.sh").write_text("#!/bin/sh\n", encoding="utf-8")
    data = {
        "project": "demo",
        "finding_id": "F-1",
        "verdict": "confirmed",
        "evidence": [str(folder / "evidence" / "marker.txt")],
        "harness": str(folder / "harness" / "run.sh"),
        "artifacts": {"report": str(folder / "verify-report.json")},
    }
    enriched, changed = enrich(
        json.loads(json.dumps(data)),
        folder,
        image="fake:demo",
        image_id="sha256:abc",
        evidence_class="runtime",
        run_id="20260101T000000Z",
    )
    assert changed
    assert enriched["image"] == "fake:demo"
    assert enriched["image_id"] == "sha256:abc"
    assert enriched["evidence_class"] == "runtime"
    assert enriched["run_id"] == "20260101T000000Z"
    assert enriched["evidence"] == ["evidence/marker.txt"]
    assert enriched["harness"] == "harness/run.sh"
    assert enriched["artifacts"] == {"report": "verify-report.json"}


def test_enrich_keeps_existing_values_and_outside_paths(tmp_path: Path) -> None:
    folder = tmp_path / "F-2"
    folder.mkdir()
    data = {
        "verdict": "rejected",
        "image": "other:tag",
        "image_id": "sha256:old",
        "run_id": "previous",
        "evidence": ["evidence/marker.txt"],
        "finding_file": str(tmp_path / "inputs" / "F-2" / "finding.json"),
    }
    enriched, changed = enrich(
        json.loads(json.dumps(data)),
        folder,
        image="fake:demo",
        image_id="sha256:abc",
        run_id="20260101T000000Z",
    )
    assert not changed
    assert enriched["image"] == "other:tag"
    assert enriched["image_id"] == "sha256:old"
    assert enriched["run_id"] == "previous"
    assert enriched["finding_file"] == data["finding_file"]


def test_apply_leaves_bytes_untouched_when_nothing_is_missing(tmp_path: Path) -> None:
    report = tmp_path / "verify-report.json"
    payload = '{"verdict":"confirmed","evidence":["evidence/a.log"],"image":"fake:demo"}'
    report.write_text(payload, encoding="utf-8")
    assert apply(report, image="fake:demo") is False
    assert report.read_text(encoding="utf-8") == payload


def test_apply_writes_indented_json_only_when_changed(tmp_path: Path) -> None:
    report = tmp_path / "verify-report.json"
    _write_report(report, {"verdict": "confirmed", "evidence": ["evidence/a.log"]})
    assert apply(report, image="fake:demo", evidence_class="runtime") is True
    data = json.loads(report.read_text(encoding="utf-8"))
    assert data["image"] == "fake:demo"
    assert data["evidence_class"] == "runtime"


def test_apply_resolves_evidence_class_from_runner_artifacts(tmp_path: Path) -> None:
    folder = tmp_path / "F-3"
    (folder / "runner-artifacts").mkdir(parents=True)
    _write_report(folder / "runner-artifacts" / "verdict.json", {"evidence_class": "runtime"})
    report = folder / "verify-report.json"
    _write_report(report, {"verdict": "confirmed", "evidence_class": None})
    assert resolve_evidence_class(folder) == "runtime"
    assert apply(report, image="fake:demo") is True
    assert json.loads(report.read_text(encoding="utf-8"))["evidence_class"] == "runtime"


def test_evidence_class_prefers_top_level_verdict(tmp_path: Path) -> None:
    folder = tmp_path / "F-4"
    (folder / "runner-artifacts").mkdir(parents=True)
    _write_report(folder / "verdict.json", {"evidence_class": "source-semantic"})
    _write_report(folder / "runner-artifacts" / "verdict.json", {"evidence_class": "runtime"})
    assert resolve_evidence_class(folder) == "source-semantic"


def test_evidence_class_absent_keeps_existing_report(tmp_path: Path) -> None:
    folder = tmp_path / "F-5"
    folder.mkdir()
    report = folder / "verify-report.json"
    payload = '{"verdict":"blocked","evidence":[],"image":"fake:demo"}'
    report.write_text(payload, encoding="utf-8")
    assert resolve_evidence_class(folder) == ""
    assert apply(report, image="fake:demo") is False
    assert report.read_text(encoding="utf-8") == payload


def test_evidence_outside_evidence_dir_keeps_absolute_path(tmp_path: Path) -> None:
    folder = tmp_path / "F-6"
    (folder / "evidence").mkdir(parents=True)
    (folder / "evidence" / "marker.txt").write_text("marker\n", encoding="utf-8")
    (folder / "verify-report.json").write_text("{}", encoding="utf-8")
    report_path = str(folder / "verify-report.json")
    data = {
        "verdict": "inconclusive",
        "evidence": [str(folder / "evidence" / "marker.txt"), report_path],
    }
    enriched, changed = enrich(json.loads(json.dumps(data)), folder, image="fake:demo")
    assert changed
    assert enriched["evidence"] == ["evidence/marker.txt", report_path]


def test_portable_evidence_keeps_relative_and_outside_paths(tmp_path: Path) -> None:
    folder = tmp_path / "F-7"
    folder.mkdir()
    assert portable_evidence("evidence/a.log", folder) == "evidence/a.log"
    assert portable_evidence(str(tmp_path / "other" / "a.log"), folder) == str(
        tmp_path / "other" / "a.log"
    )
    assert portable_evidence("/verify/evidence/b.log", folder) == "evidence/b.log"
