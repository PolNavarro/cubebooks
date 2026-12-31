"""Choose an invoice sequence once, when a draft or recurring template is created."""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.db.models.catalog import SeriesDocType
from app.db.models.contacts import Contact
from app.db.models.projects import Project
from app.modules.catalog.series import resolve_series
from app.modules.invoicing.service import default_series_id


async def invoice_series_for(
    db: AsyncSession,
    *,
    contact_id: uuid.UUID | None,
    project_id: uuid.UUID | None = None,
    series_id: uuid.UUID | None = None,
) -> uuid.UUID | None:
    """Explicit selection > project > customer > organization.

    Check both references even on an explicit selection. A dangling preference
    must fail closed instead of silently consuming an unrelated sequence.
    """
    if project_id is not None:
        project = await db.get(Project, project_id)
        if project is None:
            raise NotFoundError("Project not found")
        series_id = series_id or project.invoice_series_id
    if contact_id is not None:
        contact = await db.get(Contact, contact_id)
        if contact is None:
            raise NotFoundError("Contact not found")
        series_id = series_id or contact.invoice_series_id
    if series_id is None:
        return await default_series_id(db, SeriesDocType.invoice)
    return (await resolve_series(db, SeriesDocType.invoice, series_id=series_id)).id
