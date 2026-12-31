"""A shop can submit drafts without read, issue, email or payment permissions."""

import uuid

from app.core.errors import PermissionDeniedError
from app.db.models.orgs import Organization, OrganizationKind
from app.db.models.users import UserRole
from app.mcp.registry import ToolContext, register
from app.modules.projects.orders import OrderIn, OrderOut, import_order


class ProjectOrderIn(OrderIn):
    project_id: uuid.UUID


@register(
    "cubebooks_project_order_draft",
    title="Importar un pedido como borrador",
    description=(
        "Crea un único borrador para el pedido external_id del proyecto. Usa la serie del proyecto. "
        "Indica importes unitarios sin impuestos, el tax_id de cada línea y el total con impuestos. "
        "Repetir exactamente el mismo pedido devuelve el mismo identificador, sin emitir ni enviar."
    ),
    scope="orders:write",
    read_only=False,
    min_role=UserRole.accountant,
    idempotent=True,
    input_schema=ProjectOrderIn.model_json_schema(),
)
async def project_order_draft(ctx: ToolContext, project_id: str, **order: object) -> OrderOut:
    org = await ctx.db.get(Organization, ctx.organization_id)
    if org is None or org.kind != OrganizationKind.business:
        raise PermissionDeniedError("Módulo no disponible en organizaciones personales")
    return await import_order(
        uuid.UUID(project_id), OrderIn.model_validate(order), user=ctx.current_user, db=ctx.db,
    )
