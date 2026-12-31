"""Write tools.

Two tiers, and the distinction is what the annotation `destructiveHint` cannot
carry on its own:

* **Reversible** writes run straight away. A draft can be edited, a category can
  be changed back, a contact field can be corrected.
* **Irreversible** ones go through `app.mcp.confirm`: called without
  `confirmation_token` they write nothing and return a preview plus a token.
  Issuing an invoice burns a number from a fiscal series, sending one puts a PDF
  in a customer's inbox, and a journal entry stays in the books. None of those
  are things to discover after the fact because a client chose not to ask.
"""

import uuid
from datetime import date
from typing import Any

from sqlalchemy import select

from app.core.errors import NotFoundError
from app.db.models.catalog import NumberSeries, SeriesDocType
from app.db.models.contacts import ContactKind
from app.db.models.invoicing import Invoice, InvoiceKind, InvoiceStatus
from app.db.models.users import UserRole
from app.mcp import confirm
from app.mcp.fields import document
from app.mcp.registry import ToolContext, as_dict, register
from app.mcp.series import SERIES_SELECTOR, explicit_series_id, series_fields
from app.mcp.shaping import money
from app.modules.banking.router import TxCategorizeIn
from app.modules.banking.router import categorize_transaction as _categorize
from app.modules.catalog.router import SeriesIn
from app.modules.catalog.router import create_series as _create_series
from app.modules.catalog.series import DEFAULT_FORMAT, check_available, check_format, resolve_series
from app.modules.contacts.router import ContactIn
from app.modules.contacts.router import create_contact as _create_contact
from app.modules.contacts.router import get_contact as _get_contact
from app.modules.contacts.router import update_contact as _update_contact
from app.modules.invoicing.router import InvoiceIn, LineIn, PaymentMethodIn, SendRequest
from app.modules.invoicing.router import create_invoice as _create_invoice
from app.modules.invoicing.router import delete_invoice as _delete_invoice
from app.modules.invoicing.router import get_invoice as _get_invoice
from app.modules.invoicing.router import issue as _issue
from app.modules.invoicing.router import send as _send
from app.modules.invoicing.router import update_payment_method as _update_payment_method
from app.modules.invoicing.router import void as _void
from app.modules.invoicing.routing import invoice_series_for
from app.modules.invoicing.service import default_series_id, peek_number, render_number

_LINE_SCHEMA = {
    "type": "object",
    "properties": {
        "service_id": {"type": "string", "description": "UUID de un servicio del catálogo"},
        "description": {"type": "string"},
        "qty": {"type": "number", "minimum": 0},
        "unit_price": {"type": "number", "minimum": 0},
        "discount_pct": {"type": "number", "minimum": 0, "maximum": 100},
        "tax_id": {"type": "string", "description": "UUID del impuesto (IGI)"},
    },
    "additionalProperties": False,
}

# Fields printed on the invoice PDF as the customer's legal identity. Because
# PDFs render live and only freeze on send, changing one of these rewrites the
# legal content of invoices that are already ISSUED — so on an existing contact
# they go through the confirmation gate. Contact details (email, phone, tags)
# do not: they change nothing already on paper.
_FISCAL_IDENTITY_FIELDS = ("legal_name", "tax_id", "address", "city", "postal_code", "country")


_CONFIRM_PROP = {
    "type": "string",
    "description": (
        "Déjalo vacío la primera vez para obtener la previsualización. Repite la llamada con el "
        "token devuelto sólo después de que el usuario apruebe explícitamente."
    ),
}


def _lines(raw: list[dict] | None) -> list[LineIn]:
    out = []
    for line in raw or []:
        out.append(
            LineIn(
                service_id=uuid.UUID(line["service_id"]) if line.get("service_id") else None,
                description=line.get("description", ""),
                qty=line.get("qty", 1),
                unit_price=line.get("unit_price", 0),
                discount_pct=line.get("discount_pct", 0),
                tax_id=uuid.UUID(line["tax_id"]) if line.get("tax_id") else None,
            )
        )
    return out



def _doc_state(data: dict) -> dict:
    """The facts a preview shows and an approval therefore commits to.

    Bound into the confirmation token, so a document that changed inside the
    five-minute window invalidates the approval instead of the operation
    executing against numbers the human never saw.
    """
    return {
        "status": data.get("status"),
        "total": money(data.get("total")),
        "full_number": data.get("full_number"),
        "contact_id": str(data.get("contact_id")) if data.get("contact_id") else None,
    }


# ---------------------------------------------------------------------------
# Reversible
# ---------------------------------------------------------------------------


@register(
    "cubebooks_invoice_draft_create",
    title="Crear borrador de factura",
    description=(
        "Crea un BORRADOR de factura o abono. No consume número de serie, no contabiliza y no "
        "envía nada: se puede editar y borrar. Para que sea una factura real hay que emitirla "
        "después con `cubebooks_invoice_issue`. Resuelve antes el `contact_id` con "
        "`cubebooks_contacts_list` y los `tax_id` con `cubebooks_catalog_list`. Elige serie "
        "con series_id o series_prefix. Sin selección, las facturas usan la del proyecto, cliente "
        "u organización, en ese orden. Los abonos usan su propia serie."
    ),
    scope="documents:write",
    read_only=False,
    min_role=UserRole.accountant,
    input_schema={
        "type": "object",
        "properties": {
            "contact_id": {"type": "string", "description": "UUID del cliente"},
            "kind": {"type": "string", "enum": ["invoice", "credit_note"], "default": "invoice"},
            "project_id": {"type": "string", "description": "UUID del proyecto. Requiere projects:read."},
            **SERIES_SELECTOR,
            "due_date": {"type": "string", "format": "date"},
            "notes": {"type": "string"},
            "tags": {"type": "array", "items": {"type": "string"}},
            "lines": {"type": "array", "items": _LINE_SCHEMA},
        },
        "required": ["contact_id", "lines"],
        "additionalProperties": False,
    },
)
async def invoice_draft_create(
    ctx: ToolContext,
    contact_id: str,
    lines: list[dict],
    kind: str = "invoice",
    due_date: str | None = None,
    notes: str | None = None,
    tags: list[str] | None = None,
    project_id: str | None = None,
    series_id: str | None = None,
    series_prefix: str | None = None,
) -> Any:
    if project_id is not None and "projects:read" not in ctx.scopes:
        raise ValueError("Para asociar un proyecto necesitas el permiso projects:read.")
    customer = uuid.UUID(contact_id)
    project = uuid.UUID(project_id) if project_id is not None else None
    doc_type = SeriesDocType(kind)
    selected = await explicit_series_id(ctx, doc_type, series_id, series_prefix)
    if selected is None:
        if doc_type == SeriesDocType.invoice:
            selected = await invoice_series_for(ctx.db, contact_id=customer, project_id=project)
        else:
            selected = await default_series_id(ctx.db, doc_type)
    if selected is None:
        raise ValueError(
            f"No hay ninguna serie de numeración para «{doc_type.value}». "
            "Un administrador puede crearla con cubebooks_series_create."
        )
    body = InvoiceIn(
        kind=InvoiceKind(kind),
        contact_id=customer,
        project_id=project,
        series_id=selected,
        due_date=date.fromisoformat(due_date) if due_date else None,
        notes=notes,
        tags=tags,
        lines=_lines(lines),
    )
    invoice = await _create_invoice(body=body, user=ctx.current_user, db=ctx.db)
    result = {**document(invoice), **await series_fields(ctx, invoice.series_id)}
    if project is not None:
        result["project_id"] = invoice.project_id
    return result


@register(
    "cubebooks_invoice_payment_method_set",
    title="Cambiar forma de cobro",
    description=(
        "Cambia la forma de cobro de una factura, incluso si ya está emitida. El texto que pongas "
        "SE IMPRIME LITERALMENTE en el PDF que ve el cliente, bajo «Método de pago», así que "
        "requiere confirmación: llama primero sin `confirmation_token` para ver exactamente qué "
        "quedará impreso."
    ),
    scope="documents:write",
    read_only=False,
    destructive=True,
    min_role=UserRole.accountant,
    input_schema={
        "type": "object",
        "properties": {
            "invoice_id": {"type": "string"},
            "payment_method": {"type": "string", "description": "Nombre del método; vacío lo borra"},
            "confirmation_token": _CONFIRM_PROP,
        },
        "required": ["invoice_id"],
        "additionalProperties": False,
    },
)
async def invoice_payment_method_set(
    ctx: ToolContext,
    invoice_id: str,
    payment_method: str | None = None,
    confirmation_token: str | None = None,
) -> Any:
    # Gated despite touching neither amounts nor entries, because the string
    # lands verbatim in the customer-facing PDF (`pdf.py` renders
    # `{{ invoice.payment_method }}`), the endpoint deliberately works on
    # already-issued invoices, and PDFs render live rather than from a frozen
    # copy. Ungated, a prompt injection reaching the model — a supplier's email,
    # an OCR'd description, an invoice's own notes — could rewrite the payment
    # line of issued invoices to an attacker's account with nobody approving
    # anything. That is invoice-redirection fraud, the same threat the IBAN
    # redaction and the contact_upsert restriction exist for; this was the door
    # left open beside them.
    args = {"invoice_id": invoice_id, "payment_method": payment_method}
    if not confirmation_token:
        invoice = await _get_invoice(
            invoice_id=uuid.UUID(invoice_id), _=ctx.current_user, db=ctx.db
        )
        data = as_dict(invoice)
        return await confirm.issue(
            ctx,
            "cubebooks_invoice_payment_method_set",
            args,
            {
                "accion": "Cambiar la forma de cobro impresa en la factura",
                "documento": data.get("full_number") or data.get("id"),
                "estado_actual": data.get("status"),
                "forma_de_cobro_actual": data.get("payment_method"),
                "quedaria_impreso_como": payment_method or "(vacío: se borra la línea)",
                "advertencia": (
                    "Este texto se imprime tal cual en el PDF que recibe el cliente. Compruébalo "
                    "con el usuario, sobre todo si contiene un número de cuenta."
                ),
            },
        )

    await confirm.consume(ctx, "cubebooks_invoice_payment_method_set", args, confirmation_token)
    return await _update_payment_method(
        invoice_id=uuid.UUID(invoice_id),
        body=PaymentMethodIn(payment_method=payment_method),
        user=ctx.current_user,
        db=ctx.db,
    )


@register(
    "cubebooks_contact_upsert",
    title="Crear o editar contacto",
    description=(
        "Crea un cliente o proveedor, o modifica uno existente pasando su `contact_id`. Al editar "
        "sólo hace falta enviar los campos que cambian: el resto se conservan. NO acepta cambios "
        "de IBAN — el cambio de cuenta bancaria de un proveedor es el vector clásico de fraude "
        "por suplantación y debe hacerse a mano en el panel. Cambiar la identidad fiscal "
        "(razón social, NRT o dirección) de un contacto que ya existe requiere confirmación, "
        "porque esos datos se reimprimen en las facturas ya emitidas."
    ),
    scope="contacts:write",
    read_only=False,
    min_role=UserRole.accountant,
    input_schema={
        "type": "object",
        "properties": {
            "contact_id": {"type": "string", "description": "UUID; omítelo para crear uno nuevo"},
            "kind": {"type": "string", "enum": [k.value for k in ContactKind]},
            "legal_name": {"type": "string"},
            "trade_name": {"type": "string"},
            "tax_id": {"type": "string", "description": "NRT"},
            "email": {"type": "string"},
            "phone": {"type": "string"},
            "address": {"type": "string"},
            "city": {"type": "string"},
            "postal_code": {"type": "string"},
            "country": {"type": "string"},
            "payment_terms_days": {"type": "integer", "minimum": 0, "maximum": 365},
            "tags": {"type": "array", "items": {"type": "string"}},
            "confirmation_token": _CONFIRM_PROP,
        },
        "additionalProperties": False,
    },
)
async def contact_upsert(
    ctx: ToolContext,
    contact_id: str | None = None,
    confirmation_token: str | None = None,
    **fields,
) -> Any:
    if contact_id:
        # Read-modify-write. ContactIn is a full replacement, so sending only
        # the changed fields would silently blank everything else — including
        # the IBAN and the payment terms.
        current = await _get_contact(
            contact_id=uuid.UUID(contact_id), _=ctx.current_user, db=ctx.db
        )
        data = as_dict(current)

        changing = {
            name: fields[name]
            for name in _FISCAL_IDENTITY_FIELDS
            if fields.get(name) is not None and fields[name] != data.get(name)
        }
        if changing and not confirmation_token:
            return await confirm.issue(
                ctx,
                "cubebooks_contact_upsert",
                {"contact_id": contact_id, **fields},
                state={k: data.get(k) for k in _FISCAL_IDENTITY_FIELDS},
                preview={
                    "accion": "Cambiar la identidad fiscal del contacto",
                    "contacto": data.get("legal_name"),
                    "cambios": {
                        name: {"antes": data.get(name), "despues": value}
                        for name, value in changing.items()
                    },
                    "advertencia": (
                        "Estos campos se imprimen en el PDF como los datos fiscales del cliente, "
                        "y los PDF se generan en vivo: el cambio afecta también a las facturas ya "
                        "emitidas que aún no se hayan enviado."
                    ),
                },
            )
        if changing:
            await confirm.consume(
                ctx,
                "cubebooks_contact_upsert",
                {"contact_id": contact_id, **fields},
                confirmation_token,
                state={k: data.get(k) for k in _FISCAL_IDENTITY_FIELDS},
            )

        data.update({k: v for k, v in fields.items() if v is not None})
        body = ContactIn(**{k: v for k, v in data.items() if k in ContactIn.model_fields})
        return await _update_contact(
            contact_id=uuid.UUID(contact_id), body=body, user=ctx.current_user, db=ctx.db
        )

    if not fields.get("legal_name") or not fields.get("kind"):
        raise ValueError("Para crear un contacto hacen falta al menos `kind` y `legal_name`.")
    body = ContactIn(**{k: v for k, v in fields.items() if v is not None})
    return await _create_contact(body=body, user=ctx.current_user, db=ctx.db)


@register(
    "cubebooks_bank_transaction_categorize",
    title="Categorizar movimiento",
    description=(
        "Asigna una categoría contable a un movimiento bancario, o la borra si omites "
        "`category_id`. Reversible: no genera asiento ni concilia nada."
    ),
    scope="banking:write",
    read_only=False,
    idempotent=True,
    min_role=UserRole.accountant,
    input_schema={
        "type": "object",
        "properties": {
            "transaction_id": {"type": "string"},
            "category_id": {"type": "string", "description": "UUID; omítelo para limpiar"},
        },
        "required": ["transaction_id"],
        "additionalProperties": False,
    },
)
async def bank_transaction_categorize(
    ctx: ToolContext, transaction_id: str, category_id: str | None = None
) -> Any:
    return await _categorize(
        tx_id=uuid.UUID(transaction_id),
        body=TxCategorizeIn(category_id=uuid.UUID(category_id) if category_id else None),
        user=ctx.current_user,
        db=ctx.db,
    )


# ---------------------------------------------------------------------------
# Irreversible — preview then confirm
# ---------------------------------------------------------------------------


@register(
    "cubebooks_series_create",
    title="Crear serie de facturación",
    description=(
        "Crea una serie de facturas o abonos para la organización. Solo administradores. "
        "Consulta primero cubebooks_catalog_list con kind=series. No cambia la serie "
        "predeterminada ni los contadores existentes. Pide la previsualización sin "
        "confirmation_token y repite con el token solo tras la aprobación del usuario."
    ),
    scope="contacts:write",
    read_only=False,
    destructive=True,
    min_role=UserRole.admin,
    input_schema={
        "type": "object",
        "properties": {
            "doc_type": {"type": "string", "enum": ["invoice", "credit_note"], "default": "invoice"},
            "prefix": {
                "type": "string", "minLength": 1, "maxLength": 20,
                "description": "Prefijo de la serie con su separador, por ejemplo IT-.",
            },
            "format": {
                "type": "string", "maxLength": 50, "default": DEFAULT_FORMAT,
                "description": "Patrón tras el prefijo. %YYYY% representa el año y %NNNN% el número.",
            },
            "year_reset": {"type": "boolean", "default": True},
            "confirmation_token": _CONFIRM_PROP,
        },
        "required": ["prefix"],
        "additionalProperties": False,
    },
)
async def series_create(
    ctx: ToolContext,
    prefix: str,
    doc_type: str = "invoice",
    format: str = DEFAULT_FORMAT,
    year_reset: bool = True,
    confirmation_token: str | None = None,
) -> Any:
    body = SeriesIn(doc_type=SeriesDocType(doc_type), prefix=prefix, format=format, year_reset=year_reset)
    if not body.prefix:
        raise ValueError("Indica un prefijo para la serie.")
    args = body.model_dump(mode="json")
    if not confirmation_token:
        # A preview must not persist a series or reserve a number. The REST
        # handler checks availability again under its catalog lock on commit.
        proposed = NumberSeries(**body.model_dump())
        check_format(proposed)
        check_available(proposed, list(await ctx.db.scalars(select(NumberSeries))))
        return await confirm.issue(
            ctx, "cubebooks_series_create", args,
            preview={
                "accion": "Crear serie de facturas" if doc_type == "invoice" else "Crear serie de abonos",
                **args,
                "ejemplo": render_number(proposed, 1, date.today()),
            },
        )

    await confirm.consume(ctx, "cubebooks_series_create", args, confirmation_token)
    return await _create_series(body=body, user=ctx.current_user, db=ctx.db)


@register(
    "cubebooks_invoice_issue",
    title="Emitir factura",
    description=(
        "Emite un borrador: le asigna el siguiente número de la serie fiscal y genera el asiento "
        "contable. IRREVERSIBLE — el número consumido no se recupera ni se reutiliza, y anularla "
        "después deja un hueco. Llama PRIMERO sin `confirmation_token` para ver qué número se "
        "asignaría y con qué importe; enseña esa previsualización al usuario y repite la llamada "
        "con el token sólo si te dice que sí."
    ),
    scope="documents:write",
    read_only=False,
    destructive=True,
    min_role=UserRole.accountant,
    input_schema={
        "type": "object",
        "properties": {
            "invoice_id": {"type": "string"},
            "issue_date": {"type": "string", "format": "date", "description": "Por defecto hoy"},
            "confirmation_token": _CONFIRM_PROP,
        },
        "required": ["invoice_id"],
        "additionalProperties": False,
    },
)
async def invoice_issue(
    ctx: ToolContext,
    invoice_id: str,
    issue_date: str | None = None,
    confirmation_token: str | None = None,
) -> Any:
    args = {"invoice_id": invoice_id, "issue_date": issue_date}
    effective = date.fromisoformat(issue_date) if issue_date is not None else date.today()
    # On confirmation, keep both rows locked from the recheck until issue
    # commits. An edit or a concurrent issue must never change the number
    # between consuming the approval and actually reserving it.
    confirming = bool(confirmation_token)
    invoice = await ctx.db.get(Invoice, uuid.UUID(invoice_id), with_for_update=confirming)
    if invoice is None:
        raise NotFoundError("Invoice not found")
    if not confirming and invoice.status != InvoiceStatus.draft:
        raise ValueError("Solo se pueden emitir borradores.")
    data = as_dict(invoice)
    numbering = {"fecha_emision": effective.isoformat()}
    if invoice.series_id is not None:
        series = await resolve_series(
            ctx.db, SeriesDocType(invoice.kind.value), series_id=invoice.series_id, for_update=confirming,
        )
        number = await peek_number(ctx.db, series, effective)
        numbering.update(
            series_id=str(series.id),
            series_prefix=series.prefix,
            numero_previsto=render_number(series, number, effective),
        )
    state = {**_doc_state(data), **numbering}
    if not confirmation_token:
        if invoice.series_id is None:
            raise ValueError("Elige una serie para el borrador antes de emitirlo.")
        return await confirm.issue(
            ctx,
            "cubebooks_invoice_issue",
            args,
            state=state,
            preview={
                "accion": "Emitir la factura y contabilizarla",
                "documento": data.get("id"),
                "estado_actual": data.get("status"),
                "cliente": str(data.get("contact_id")),
                "total": money(data.get("total")),
                **numbering,
                "advertencia": (
                    "Consumirá el siguiente número de la serie de forma irreversible y creará el "
                    "asiento contable."
                ),
            },
        )

    await confirm.consume(ctx, "cubebooks_invoice_issue", args, confirmation_token, state=state)
    issued = await _issue(
        invoice_id=invoice.id, issue_date=effective, user=ctx.current_user, db=ctx.db,
    )
    return {**document(issued), "series_prefix": numbering["series_prefix"]}


@register(
    "cubebooks_invoice_send",
    title="Enviar factura por email",
    description=(
        "Envía la factura por email al cliente con su PDF adjunto, y congela ese PDF. "
        "IRREVERSIBLE — un email enviado no se puede retirar. Llama primero sin "
        "`confirmation_token` para ver a qué dirección iría."
    ),
    scope="documents:write",
    read_only=False,
    destructive=True,
    min_role=UserRole.accountant,
    input_schema={
        "type": "object",
        "properties": {
            "invoice_id": {"type": "string"},
            "to_addr": {"type": "string", "description": "Por defecto el email del cliente"},
            "cc_addr": {"type": "string"},
            "confirmation_token": _CONFIRM_PROP,
        },
        "required": ["invoice_id"],
        "additionalProperties": False,
    },
)
async def invoice_send(
    ctx: ToolContext,
    invoice_id: str,
    to_addr: str | None = None,
    cc_addr: str | None = None,
    confirmation_token: str | None = None,
) -> Any:
    invoice = await _get_invoice(
        invoice_id=uuid.UUID(invoice_id), _=ctx.current_user, db=ctx.db
    )
    data = as_dict(invoice)
    # Resolve the address the email will actually go to, and bind it into the
    # fingerprint. Showing "(el email registrado del cliente)" made the preview
    # useless for the decision it exists to support: an attacker could change
    # the contact's email with `contact_upsert` (no gate), then ask to send —
    # the human would approve a destination they were never shown. Binding the
    # resolved address means a change between preview and confirm invalidates
    # the token instead of silently redirecting the document.
    resolved = to_addr
    if not resolved:
        contact = await _get_contact(
            contact_id=data.get("contact_id"), _=ctx.current_user, db=ctx.db
        )
        resolved = as_dict(contact).get("email")

    args = {
        "invoice_id": invoice_id,
        "to_addr": to_addr,
        "cc_addr": cc_addr,
        "_resolved_to": resolved,
    }
    if not confirmation_token:
        return await confirm.issue(
            ctx,
            "cubebooks_invoice_send",
            args,
            {
                "accion": "Enviar la factura por email al cliente",
                "documento": data.get("full_number") or data.get("id"),
                "total": money(data.get("total")),
                "destinatario": resolved or "(el contacto no tiene email: fallará)",
                "copia": cc_addr,
                "advertencia": "El email sale de inmediato y no se puede retirar.",
            },
        )

    await confirm.consume(ctx, "cubebooks_invoice_send", args, confirmation_token)
    return document(
        await _send(
            invoice_id=uuid.UUID(invoice_id),
            body=SendRequest(to_addr=to_addr, cc_addr=cc_addr),
            user=ctx.current_user,
            db=ctx.db,
        )
    )


@register(
    "cubebooks_invoice_void",
    title="Anular factura",
    description=(
        "Anula una factura emitida y revierte sus asientos. IRREVERSIBLE, y el número que "
        "consumió NO se recupera: queda un hueco en la serie. Llama primero sin "
        "`confirmation_token`."
    ),
    scope="documents:write",
    read_only=False,
    destructive=True,
    min_role=UserRole.accountant,
    input_schema={
        "type": "object",
        "properties": {
            "invoice_id": {"type": "string"},
            "confirmation_token": _CONFIRM_PROP,
        },
        "required": ["invoice_id"],
        "additionalProperties": False,
    },
)
async def invoice_void(
    ctx: ToolContext, invoice_id: str, confirmation_token: str | None = None
) -> Any:
    args = {"invoice_id": invoice_id}
    if not confirmation_token:
        invoice = await _get_invoice(
            invoice_id=uuid.UUID(invoice_id), _=ctx.current_user, db=ctx.db
        )
        data = as_dict(invoice)
        return await confirm.issue(
            ctx,
            "cubebooks_invoice_void",
            args,
            state=_doc_state(data),
            preview={
                "accion": "Anular la factura y revertir sus asientos",
                "documento": data.get("full_number") or data.get("id"),
                "total": money(data.get("total")),
                "advertencia": "El número de serie consumido no se recupera.",
            },
        )

    current = as_dict(
        await _get_invoice(invoice_id=uuid.UUID(invoice_id), _=ctx.current_user, db=ctx.db)
    )
    await confirm.consume(
        ctx, "cubebooks_invoice_void", args, confirmation_token, state=_doc_state(current)
    )
    return document(
        await _void(invoice_id=uuid.UUID(invoice_id), user=ctx.current_user, db=ctx.db)
    )


@register(
    "cubebooks_invoice_draft_delete",
    title="Borrar borrador",
    description=(
        "Borra un borrador. Sólo funciona sobre documentos sin emitir; una factura emitida se "
        "anula, no se borra. No hay papelera, así que pide confirmación primero."
    ),
    scope="documents:write",
    read_only=False,
    destructive=True,
    min_role=UserRole.accountant,
    input_schema={
        "type": "object",
        "properties": {
            "invoice_id": {"type": "string"},
            "confirmation_token": _CONFIRM_PROP,
        },
        "required": ["invoice_id"],
        "additionalProperties": False,
    },
)
async def invoice_draft_delete(
    ctx: ToolContext, invoice_id: str, confirmation_token: str | None = None
) -> Any:
    args = {"invoice_id": invoice_id}
    if not confirmation_token:
        invoice = await _get_invoice(
            invoice_id=uuid.UUID(invoice_id), _=ctx.current_user, db=ctx.db
        )
        data = as_dict(invoice)
        return await confirm.issue(
            ctx,
            "cubebooks_invoice_draft_delete",
            args,
            state=_doc_state(data),
            preview={
                "accion": "Borrar el borrador",
                "documento": data.get("id"),
                "estado_actual": data.get("status"),
                "total": money(data.get("total")),
                "advertencia": "No hay papelera: el borrador y sus líneas desaparecen.",
            },
        )

    current = as_dict(
        await _get_invoice(invoice_id=uuid.UUID(invoice_id), _=ctx.current_user, db=ctx.db)
    )
    await confirm.consume(
        ctx, "cubebooks_invoice_draft_delete", args, confirmation_token,
        state=_doc_state(current),
    )
    await _delete_invoice(invoice_id=uuid.UUID(invoice_id), user=ctx.current_user, db=ctx.db)
    return {"status": "deleted", "invoice_id": invoice_id}
