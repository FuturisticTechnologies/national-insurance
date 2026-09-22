"""Pytest fixtures."""
from __future__ import annotations

import os
from collections.abc import Iterator
from pathlib import Path
from tempfile import gettempdir
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

_TEST_DB = Path(gettempdir()) / f"payroll-futuristic-test-{uuid4().hex}.db"
_TEST_DB_URI = _TEST_DB.as_posix()

os.environ.setdefault("APP_ENV", "test")
os.environ.setdefault(
    "APP_SECRET_KEY",
    "test-secret-key-that-is-long-enough-for-validation",
)
os.environ.setdefault("DATABASE_URL", f"sqlite+aiosqlite:///{_TEST_DB_URI}")
os.environ.setdefault("DATABASE_URL_SYNC", f"sqlite:///{_TEST_DB_URI}")
os.environ.setdefault("APP_CORS_ORIGINS", "http://localhost:4200,http://127.0.0.1:4200")


@pytest.fixture(scope="session")
def client() -> Iterator[TestClient]:
    from app.main import app

    with TestClient(app) as c:
        yield c

    _TEST_DB.unlink(missing_ok=True)


@pytest.fixture
def auth_headers(client: TestClient) -> dict[str, str]:
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "admin@payrollfuturistic.co.uk",
            "password": "Admin12345!",
        },
    )
    assert response.status_code == 200
    body = response.json()
    return {
        "Authorization": f"Bearer {body['access_token']}",
        "X-Tenant-ID": body["tenant_id"],
    }


@pytest.fixture
def tenant_headers(client: TestClient, auth_headers: dict[str, str]) -> dict[str, str]:
    """Headers scoped to an employer created just for this test.

    A pay period is unique per (tenant, tax year, pay frequency, period
    number), and the test database is shared for the whole session, so two
    tests both running month 1 of a real tax year collide on the second one.

    They used to dodge that by inventing tax years - 2031, 2041, 2051 - which
    worked only because an unknown year silently fell back to whatever was
    first in the reference table. That fallback is gone: a year with no
    published rates is now rejected rather than quietly calculated with
    another year's numbers. So isolation has to come from somewhere real, and
    a separate employer is the honest choice - it is exactly what a second
    customer looks like, and it leaves every figure in these tests calculated
    against the tax year it claims.

    The seeded admin is a superuser, so it can act for a tenant it holds no
    explicit role in.
    """
    slug = f"test-{uuid4().hex[:12]}"
    response = client.post(
        "/api/v1/tenants",
        json={
            "name": f"Test Employer {slug}",
            "legal_name": f"Test Employer {slug} Ltd",
            "slug": slug,
        },
        headers=auth_headers,
    )
    assert response.status_code == 201, response.text
    return {**auth_headers, "X-Tenant-ID": response.json()["id"]}
