from __future__ import annotations

import zipfile
from pathlib import Path
from typing import Any

import pytest
import shapefile

from chronochina import chgis_v6


def _build_synthetic_shapefile_zip(zip_path: Path, count: int = 50) -> None:
    work_dir = zip_path.parent / "shp_build"
    work_dir.mkdir(parents=True, exist_ok=True)
    stem = work_dir / "synthetic_v6_cnty"

    writer = shapefile.Writer(str(stem), shapeType=shapefile.POINT, encoding="utf-8")
    writer.field("CHGIS_ID", "C", size=16)
    writer.field("NAME_SIM", "C", size=32)
    writer.field("BEG_YR", "N", size=6)
    writer.field("END_YR", "N", size=6)
    writer.field("TYPE_CH", "C", size=16)
    for idx in range(1, count + 1):
        lon = 110.0 + (idx % 10) * 0.1
        lat = 30.0 + (idx // 10) * 0.1
        writer.point(lon, lat)
        writer.record(str(1000 + idx), f"测试县{idx}", 1800, 1911, "县")
    writer.close()

    (work_dir / "synthetic_v6_cnty.prj").write_text(
        'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]]]',
        encoding="utf-8",
    )

    with zipfile.ZipFile(zip_path, "w") as archive:
        for suffix in (".shp", ".dbf", ".shx", ".prj"):
            member = work_dir / f"synthetic_v6_cnty{suffix}"
            archive.write(member, arcname=f"v6/{member.name}")


class _FakeResponse:
    def __init__(self, payload: dict[str, Any]) -> None:
        self._payload = payload

    def raise_for_status(self) -> None:
        return None

    def json(self) -> dict[str, Any]:
        return self._payload


class _FakeClient:
    def __init__(self, responses: dict[str, dict[str, Any]]) -> None:
        self._responses = responses

    def __enter__(self) -> _FakeClient:
        return self

    def __exit__(self, *_args: object) -> None:
        return None

    def get(self, url: str, params: dict[str, Any] | None = None) -> _FakeResponse:
        key = url if not params else f"{url}?{params.get('persistentId', '')}"
        return _FakeResponse(self._responses[key])


def test_safe_extract_rejects_path_traversal(tmp_path: Path) -> None:
    bad_zip = tmp_path / "bad.zip"
    with zipfile.ZipFile(bad_zip, "w") as archive:
        archive.writestr("../escape.txt", "blocked")

    with pytest.raises(RuntimeError, match="unsafe ZIP member path"):
        chgis_v6._safe_extract(bad_zip, tmp_path / "out")


def test_helper_normalizers() -> None:
    assert chgis_v6._record_value({"Name_Sim": "测试"}, ("NAME_SIM", "NAME")) == "测试"
    assert chgis_v6._record_value({"OTHER": "x"}, ("NAME_SIM",)) is None
    assert chgis_v6._text("  \uff11\uff12\uff13 ") == "123"
    assert chgis_v6._integer("1911") == 1911
    assert chgis_v6._integer("") is None
    assert chgis_v6._integer("not-a-year") is None
    assert chgis_v6._tgaz_id_hypothesis("1001") == "hvd_1001"
    assert chgis_v6._tgaz_id_hypothesis("hvd_1001") == "hvd_1001"
    assert chgis_v6._tgaz_id_hypothesis("  ") is None


def test_run_g6_reads_synthetic_shapefile_and_computes_parity(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fixture_zip = tmp_path / "fixture.zip"
    _build_synthetic_shapefile_zip(fixture_zip, count=50)

    raw_dir = tmp_path / "raw"
    meta_dir = raw_dir / "metadata"
    extract_dir = tmp_path / "extract"
    qa_dir = tmp_path / "qa"
    manifest_path = raw_dir / "manifest.json"
    report_path = qa_dir / "g6_v6_parity.json"

    monkeypatch.setattr(chgis_v6, "V6_RAW_DIR", raw_dir)
    monkeypatch.setattr(chgis_v6, "V6_METADATA_DIR", meta_dir)
    monkeypatch.setattr(chgis_v6, "V6_EXTRACT_DIR", extract_dir)
    monkeypatch.setattr(chgis_v6, "V6_MANIFEST_PATH", manifest_path)
    monkeypatch.setattr(chgis_v6, "G6_REPORT_PATH", report_path)
    monkeypatch.setattr(chgis_v6, "QA_DIR", qa_dir)

    responses = {
        chgis_v6.ROOT_CONTENTS_URL: {
            "status": "OK",
            "data": [{"type": "dataverse", "id": 99, "title": "V6 Time Series Dataverse"}],
        },
        f"{chgis_v6.DATAVERSE_BASE}/api/dataverses/99/contents": {
            "status": "OK",
            "data": [
                {
                    "type": "dataset",
                    "id": 777,
                    "authority": "10.7910",
                    "identifier": "DVN/SYNTHETIC",
                    "publicationDate": "2026-01-01",
                }
            ],
        },
        f"{chgis_v6.DATAVERSE_BASE}/api/datasets/:persistentId?doi:10.7910/DVN/SYNTHETIC": {
            "status": "OK",
            "data": {
                "latestVersion": {
                    "versionNumber": 1,
                    "license": {"name": "CC0 1.0"},
                    "termsOfUse": "Synthetic test terms",
                    "metadataBlocks": {
                        "citation": {
                            "fields": [
                                {"typeName": "title", "value": chgis_v6.TARGET_DATASET_TITLE}
                            ]
                        }
                    },
                    "files": [
                        {
                            "restricted": False,
                            "dataFile": {
                                "id": 10,
                                "filename": chgis_v6.TARGET_FILENAME,
                                "filesize": fixture_zip.stat().st_size,
                            },
                        },
                        {
                            "restricted": False,
                            "dataFile": {
                                "id": 11,
                                "filename": chgis_v6.TARGET_README,
                                "filesize": 64,
                            },
                        },
                    ],
                }
            },
        },
    }

    monkeypatch.setattr(
        chgis_v6.httpx, "Client", lambda **_kwargs: _FakeClient(responses)
    )

    def _fake_download(url: str, target_path: Path, **_kwargs: Any) -> dict[str, Any]:
        target_path.parent.mkdir(parents=True, exist_ok=True)
        if url.endswith("/10"):
            target_path.write_bytes(fixture_zip.read_bytes())
        else:
            target_path.write_text("Non-commercial research use only.", encoding="utf-8")
        return {"url": url, "path": str(target_path), "bytes": target_path.stat().st_size}

    monkeypatch.setattr(chgis_v6, "download_file", _fake_download)

    synthetic_tgaz = [
        {
            "tgaz_id": f"hvd_{1000 + idx}",
            "name_zh_hans": f"测试县{idx}",
            "valid_from": 1800,
            "valid_to": 1911,
            "feature_type": "县",
            "lon": 110.0 + (idx % 10) * 0.1,
            "lat": 30.0 + (idx // 10) * 0.1,
        }
        for idx in range(1, 51)
    ]
    monkeypatch.setattr(chgis_v6, "load_normalized_points", lambda: synthetic_tgaz)

    report = chgis_v6.run_g6()

    assert report["status"] == "COMPLETE"
    assert report["capability"] == "EQUIVALENT"
    assert report["dataset"]["license_conflict"] is True
    assert report["shapefile"]["record_count"] == 50
    assert report["shapefile"]["geometry_record_count"] == 50
    assert report["shapefile"]["geometry_type_counts"] == {"POINT": 50}
    assert report["shapefile"]["schema"] == ["CHGIS_ID", "NAME_SIM", "BEG_YR", "END_YR", "TYPE_CH"]
    assert report["parity"]["sample_size"] == 50
    assert report["parity"]["tgaz_record_found_count"] == 50
    assert all(count == 50 for count in report["parity"]["metric_match_counts"].values())
    assert manifest_path.exists()
    assert report_path.exists()
