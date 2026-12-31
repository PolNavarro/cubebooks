"""Guard: the Alembic chain must produce exactly the schema the models declare."""

import asyncio
import sqlite3
import uuid
from contextlib import closing

import pytest
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy.ext.asyncio import create_async_engine

import app.db.models  # noqa: F401
from alembic import command
from app.db.base import Base
from app.db.migrate import alembic_config


def _diffs(url: str) -> list:
    async def run():
        engine = create_async_engine(url)
        try:
            async with engine.connect() as conn:
                return await conn.run_sync(
                    lambda c: compare_metadata(
                        MigrationContext.configure(c, opts={"compare_type": True}), Base.metadata
                    )
                )
        finally:
            await engine.dispose()

    return asyncio.run(run())


@pytest.fixture()
def migrated_url(tmp_path, monkeypatch):
    url = f"sqlite+aiosqlite:///{tmp_path}/migrations.db"
    # alembic/env.py reads the URL from the infra settings (CUBEBOOKS_DATABASE_URL).
    monkeypatch.setenv("CUBEBOOKS_DATABASE_URL", url)
    from app.core.config import get_infra

    get_infra.cache_clear()
    yield url
    get_infra.cache_clear()


def test_migrations_match_models(migrated_url):
    cfg: Config = alembic_config(migrated_url)
    command.upgrade(cfg, "head")
    diffs = _diffs(migrated_url)
    assert not diffs, (
        "The models differ from what the migrations create. Add a migration:\n"
        '    backend/scripts/new_migration.sh "what changed"\n'
        "then review the generated file in backend/alembic/versions/ and commit it.\n"
        f"Differences: {diffs}"
    )


def test_upgrade_twice_is_a_noop(migrated_url):
    cfg = alembic_config(migrated_url)
    command.upgrade(cfg, "head")
    command.upgrade(cfg, "head")


def test_checkout_migration_keeps_legacy_receipts_and_backfills_only_session_ids(migrated_url):
    cfg = alembic_config(migrated_url)
    command.upgrade(cfg, "0012")
    path = migrated_url.removeprefix("sqlite+aiosqlite:///")
    org = uuid.uuid4().hex
    with closing(sqlite3.connect(path)) as db:
        db.executemany(
            "INSERT INTO stripe_payments "
            "(id, organization_id, reference, live_mode, amount, currency, status, created_at, updated_at) "
            "VALUES (?, ?, ?, 0, 10, 'EUR', 'dismissed', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)",
            [(uuid.uuid4().hex, org, ref) for ref in ("cs_purchase", "pi_example", "in_renewal")],
        )
        db.commit()
    command.upgrade(cfg, "head")
    with closing(sqlite3.connect(path)) as db:
        rows = db.execute(
            "SELECT reference, checkout_session_id, status FROM stripe_payments ORDER BY reference"
        ).fetchall()
    assert rows == [
        ("cs_purchase", "cs_purchase", "dismissed"),
        ("in_renewal", None, "dismissed"),
        ("pi_example", None, "dismissed"),
    ]
