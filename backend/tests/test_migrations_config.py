"""Alembic must survive a password containing a percent sign.

Terraform generates the Postgres password from a set that includes ``%``, and
URL-encoding puts ``%XX`` sequences in the connection string regardless. Alembic
stores that string in a ConfigParser, which reads ``%`` as the start of an
interpolation, so an unescaped URL fails at import - before a single migration
runs, with an error that names a character position in a redacted string and
never mentions passwords.

That took a failed deploy to diagnose. These tests are so it takes none.
"""
from __future__ import annotations

import configparser
from pathlib import Path

import pytest

ENV_PY = Path(__file__).resolve().parents[1] / "app" / "db" / "migrations" / "env.py"

# A password from the generator's own character set, then URL-encoded.
URL_WITH_PERCENT = "postgresql+psycopg2://admin:p%25ss%2Bword@host:5432/payroll"


def test_configparser_rejects_an_unescaped_percent() -> None:
    """The failure being guarded against. If this stops raising, the guard is moot."""
    parser = configparser.ConfigParser()
    parser.add_section("alembic")
    with pytest.raises(ValueError, match="invalid interpolation syntax"):
        parser.set("alembic", "sqlalchemy.url", URL_WITH_PERCENT)


def test_escaping_round_trips_through_configparser() -> None:
    parser = configparser.ConfigParser()
    parser.add_section("alembic")
    parser.set("alembic", "sqlalchemy.url", URL_WITH_PERCENT.replace("%", "%%"))
    # Read back through the same parser, so it arrives as it went in.
    assert parser.get("alembic", "sqlalchemy.url") == URL_WITH_PERCENT


def test_env_py_escapes_before_handing_the_url_to_alembic() -> None:
    """The line itself, because removing it breaks only in a real deployment.

    Nothing else in the suite runs env.py - Alembic supplies its context - so
    without this the escaping can be deleted and every test still passes.
    """
    source = ENV_PY.read_text(encoding="utf-8")
    assert 'set_main_option("sqlalchemy.url"' in source, "env.py no longer sets the URL"
    assert '.replace("%", "%%")' in source, (
        "env.py sets sqlalchemy.url without escaping percent signs - a generated "
        "password containing one will fail every migration"
    )
