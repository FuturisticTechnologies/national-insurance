"""Alembic environment.

Uses the synchronous database URL (``DATABASE_URL_SYNC``) because Alembic's
runtime is synchronous. The application itself runs on the async URL.
"""
from __future__ import annotations

from logging.config import fileConfig

from alembic import context
from app.core.config import get_settings
from app.models import Base
from sqlalchemy import engine_from_config, pool

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

settings = get_settings()

# Escaped, because set_main_option writes into a ConfigParser and ConfigParser
# reads % as the start of an interpolation. A generated password containing one
# - or any percent-encoded character in the URL - fails at import with
#
#   ValueError: invalid interpolation syntax ... at position 62
#
# which names a position in a redacted string and says nothing about passwords.
# The value is read back through the same parser, so it arrives unescaped.
config.set_main_option("sqlalchemy.url", settings.database_url_sync.replace("%", "%%"))

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    context.configure(
        url=settings.database_url_sync,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    with connectable.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            compare_type=True,
        )
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
