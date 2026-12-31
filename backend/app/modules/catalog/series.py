"""Shared number-series selection and configuration rules."""

import re
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, InvalidStateError, NotFoundError
from app.db.models.catalog import NumberSeries, SeriesDocType
from app.db.models.contacts import Contact
from app.db.models.invoicing import Invoice
from app.db.models.projects import Project
from app.db.models.recurring import RecurringInvoice
from app.db.tenancy import require_current_org

INVOICE_PREFIXES = ("IT-", "NWN-", "SMP-", "HST-")
DEFAULT_FORMAT = "%YYYY%-%NNNN%"


async def resolve_series(
    db: AsyncSession,
    doc_type: SeriesDocType,
    *,
    series_id: uuid.UUID | None = None,
    prefix: str | None = None,
    for_update: bool = False,
) -> NumberSeries:
    """Resolve an explicit choice without falling back to an unrelated counter."""
    if (series_id is None) == (prefix is None):
        raise InvalidStateError("Specify either a series ID or a prefix")
    stmt = select(NumberSeries).where(NumberSeries.organization_id == require_current_org())
    if series_id is not None:
        stmt = stmt.where(NumberSeries.id == series_id)
    else:
        stmt = stmt.where(NumberSeries.doc_type == doc_type)
    if for_update:
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    rows = (await db.scalars(stmt)).all()
    if prefix is not None:
        key = prefix.strip().casefold()
        rows = [row for row in rows if row.prefix.strip().casefold() == key]
    if not rows:
        raise NotFoundError("Series not found")
    if len(rows) > 1:
        raise ConflictError("Several series match this prefix. Specify the series ID.")
    if rows[0].doc_type != doc_type:
        raise InvalidStateError("The number series does not match the document type")
    return rows[0]


def check_format(row: NumberSeries) -> None:
    """Keep number generation unambiguous and within full_number's column width."""
    fmt = row.format
    if "%" in row.prefix or not (row.prefix + fmt).isprintable():
        raise InvalidStateError("Invalid series prefix or format")
    rendered = fmt.replace("%YYYY%", "0000").replace("%YY%", "00")
    if row.year_reset and rendered == fmt:
        raise InvalidStateError("Annual reset requires %YYYY% or %YY% in the format")
    rendered, tokens = re.subn(
        r"%(N+)%", lambda match: str(row.next_number).zfill(len(match[1])), rendered
    )
    if tokens != 1 or "%" in rendered:
        raise InvalidStateError("The format must contain one number placeholder such as %NNNN%")
    if len(row.prefix + rendered) > 40:
        raise InvalidStateError("The document number cannot exceed 40 characters")


def check_available(row: NumberSeries, others: list[NumberSeries]) -> None:
    for other in others:
        if other.id == row.id:
            continue
        if other.doc_type == row.doc_type and other.prefix.strip().casefold() == row.prefix.casefold():
            raise ConflictError("This prefix already exists for this document type")
        # Invoices, credit notes and quotes share a unique full_number index.
        if SeriesDocType.purchase not in (other.doc_type, row.doc_type) and (
            (other.prefix + other.format).casefold() == (row.prefix + row.format).casefold()
        ):
            raise ConflictError("Another series already uses this numbering pattern")


def _references():
    return Invoice.series_id, RecurringInvoice.series_id, Contact.invoice_series_id, Project.invoice_series_id


async def referenced_ids(db: AsyncSession) -> set[uuid.UUID]:
    # One result per series, not one row per invoice, even with a long history.
    queries = [select(col).where(col.is_not(None)) for col in _references()]
    return set(await db.scalars(queries[0].union(*queries[1:])))


async def is_referenced(db: AsyncSession, row: NumberSeries) -> bool:
    # Called after locking the series. Use current reads in MySQL even if an
    # earlier membership check opened a REPEATABLE READ snapshot.
    for col in _references():
        if await db.scalar(select(col).where(col == row.id).limit(1).with_for_update(read=True)):
            return True
    return False


def has_counter(row: NumberSeries) -> bool:
    # Purchases keep just the rendered number, not a series FK.
    return row.current_year is not None or row.next_number != 1
