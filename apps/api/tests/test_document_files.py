import base64
import sqlite3

import pytest
from fastapi.testclient import TestClient

from app.infra.database import _SCHEMA_PATH, init_schema


def job(client: TestClient, key: str) -> str:
    return client.post("/api/listings", json={"platform": "test", "platform_id": key}).json()[
        "job_id"
    ]


def test_file_migration_is_additive_and_runs_once() -> None:
    conn = sqlite3.connect(":memory:")
    conn.executescript(_SCHEMA_PATH.read_text())
    init_schema(conn)
    init_schema(conn)
    assert (
        conn.execute(
            "SELECT count(*) FROM schema_migrations WHERE key='create_document_files_v1'"
        ).fetchone()[0]
        == 1
    )
    assert conn.execute("SELECT count(*) FROM document_files").fetchone()[0] == 0
    conn.close()


def test_multiple_files_follow_merge_and_deletion(client: TestClient) -> None:
    source, target = job(client, "source"), job(client, "target")
    path = f"/api/jobs/{source}/documents/files"
    data = b"%PDF-1.7\x00\xff"
    for name in ("Résumé 1.pdf", "posting.pdf"):
        response = client.post(
            path, json={"filename": name, "data": base64.b64encode(data).decode()}
        )
        assert response.status_code == 201
        assert response.json()["filename"] == name
    client.post("/api/events", json={"job_id": target, "events": [{"event": "applied"}]})
    client.post(f"/api/jobs/{source}/link-job", json={"other_job_id": target})
    detail = client.get(f"/api/jobs/{target}")
    assert base64.b64encode(data) not in detail.content
    files = {doc["filename"]: doc["id"] for doc in detail.json()["documents"]}
    first = f"/api/documents/{files['Résumé 1.pdf']}"
    second = f"/api/documents/{files['posting.pdf']}"
    result = client.get(first + "/file")
    assert result.content == data
    assert (
        result.headers["content-disposition"]
        == "attachment; filename*=UTF-8''R%C3%A9sum%C3%A9%201.pdf"
    )
    assert result.headers["cache-control"] == "no-store"
    assert result.headers["x-content-type-options"] == "nosniff"
    assert client.delete(first).status_code == 204
    assert client.get(first + "/file").status_code == 404
    assert client.get(second + "/file").content == data
    assert client.delete(f"/api/jobs/{target}").is_success
    assert client.get(second + "/file").status_code == 404


@pytest.mark.parametrize(
    ("name", "data"),
    [
        ("../cv", "YQ=="),
        ("cv\r\n.pdf", "YQ=="),
        ("cv", "broken"),
        ("cv", ""),
        ("cv", base64.b64encode(b"x" * (5 * 1024**2 + 1)).decode()),
    ],
    ids=["path", "header", "invalid", "empty", "oversize"],
)
def test_invalid_upload_creates_nothing(client: TestClient, name: str, data: str) -> None:
    path = f"/api/jobs/{job(client, 'invalid')}"
    result = client.post(path + "/documents/files", json={"filename": name, "data": data})
    assert result.status_code in (400, 422)
    assert client.get(path).json()["documents"] == []
