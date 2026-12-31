"""Invoice and project billing tools use the same explicit series selectors."""

import uuid

from app.db.models.catalog import NumberSeries, SeriesDocType
from app.mcp.registry import ToolContext
from app.modules.catalog.series import resolve_series

SERIES_SELECTOR = {
    "series_id": {
        "type": "string",
        "minLength": 1,
        "description": "UUID de la serie. No combinar con series_prefix.",
    },
    "series_prefix": {
        "type": "string",
        "pattern": r"\S",
        "maxLength": 20,
        "description": "Prefijo de la serie tal como aparece en el catálogo, incluido el guion si lo hay.",
    },
}


async def explicit_series_id(
    ctx: ToolContext, doc_type: SeriesDocType, series_id: str | None, series_prefix: str | None
) -> uuid.UUID | None:
    """Only absence, never a misspelled or unauthorized selector, allows automatic routing."""
    if series_id is None and series_prefix is None:
        return None
    if series_id is not None and series_prefix is not None:
        raise ValueError("Indica solo uno de los campos series_id o series_prefix.")
    series = await resolve_series(
        ctx.db, doc_type,
        series_id=uuid.UUID(series_id) if series_id is not None else None,
        prefix=series_prefix,
    )
    return series.id


async def series_fields(ctx: ToolContext, series_id: uuid.UUID | None) -> dict:
    """Expose just the selected series, including where automatic routing sent a draft."""
    if series_id is None:
        return {}
    series = await ctx.db.get(NumberSeries, series_id)
    if series is None:
        return {}
    return {"series_id": series.id, "series_prefix": series.prefix}
