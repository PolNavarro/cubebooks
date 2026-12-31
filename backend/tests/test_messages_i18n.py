"""Server messages in the language of the panel (NEXT_LOCALE cookie)."""

import ast
import asyncio
import re
from pathlib import Path

import aiosmtplib
import httpx
import pytest
from fastapi import FastAPI

from app.core.errors import DomainError, NotFoundError, domain_error_handler
from app.core.i18n import LOCALES, LocaleMiddleware, current_locale, tr
from app.core.messages import CATALOGUE, VALIDATION
from app.mcp.scopes import SCOPE_CATALOGUE
from app.modules.catalog.router import _USAGE_LABELS
from app.modules.invoicing.emailer import delivery_error_message

APP = Path(__file__).resolve().parents[1] / "app"
ARG = re.compile(r"\{(\w+)\}")


def _cookie(locale: str) -> dict:
    return {"Cookie": f"NEXT_LOCALE={locale}"}


@pytest.fixture
def speak(client):
    """Set the panel language on the shared client, and clear it afterwards."""

    def set_locale(locale: str) -> None:
        client.cookies.set("NEXT_LOCALE", locale)

    yield set_locale
    client.cookies.delete("NEXT_LOCALE")


# ---- Through the API ----

MISSING = "/api/contacts/00000000-0000-0000-0000-000000000000"


def test_without_cookie_the_response_is_unchanged(client, admin):
    response = client.get(MISSING)
    assert response.status_code == 404
    assert response.content == (
        b'{"type":"about:blank","title":"Not found","detail":"Contact not found"}'
    )
    assert response.headers["content-type"] == "application/problem+json"


def test_unsupported_language_is_ignored(client, admin, speak):
    plain = client.get(MISSING).content
    speak("de")
    assert client.get(MISSING).content == plain


@pytest.mark.parametrize(
    ("locale", "title", "detail"),
    [
        ("en", "Not found", "Contact not found"),
        ("es", "No encontrado", "Contacto no encontrado"),
        ("fr", "Introuvable", "Contact introuvable"),
    ],
)
def test_domain_errors(client, admin, speak, locale, title, detail):
    speak(locale)
    body = client.get(MISSING).json()
    assert (body["title"], body["detail"]) == (title, detail)


@pytest.mark.parametrize(
    ("locale", "detail"),
    [
        (None, "Not authenticated"),
        ("es", "No has iniciado sesión"),
        ("fr", "Vous n’êtes pas connecté"),
    ],
)
def test_http_exceptions(client, locale, detail):
    saved = dict(client.cookies)
    client.cookies.clear()
    try:
        headers = _cookie(locale) if locale else {}
        response = client.get("/api/auth/me", headers=headers)
    finally:
        client.cookies.update(saved)
    assert response.status_code == 401
    assert response.json() == {"detail": detail}


def test_unknown_route(client):
    assert client.get("/api/nope").json() == {"detail": "Not Found"}
    assert client.get("/api/nope", headers=_cookie("es")).json() == {"detail": "No encontrado"}


def test_validation_errors(client, admin, speak):
    payload = {"email": "not-an-email"}
    plain = client.post("/api/auth/login", json=payload)
    assert plain.status_code == 422

    speak("en")
    assert client.post("/api/auth/login", json=payload).content == plain.content

    speak("es")
    translated = client.post("/api/auth/login", json=payload).json()["detail"]
    original = plain.json()["detail"]
    assert [e["loc"] for e in translated] == [e["loc"] for e in original]
    assert [e["type"] for e in translated] == [e["type"] for e in original]
    messages = {e["loc"][-1]: e["msg"] for e in translated}
    assert messages["password"] == "Campo obligatorio"
    assert messages["email"].startswith("Email no válido: ")


def test_validator_messages_and_length_limits(client, admin, speak):
    speak("fr")
    response = client.post(
        "/api/recon/rules",
        json={"name": "x", "conditions": {"description_regex": "("}, "actions": {}},
    )
    assert response.status_code == 422
    assert response.json()["detail"][0]["msg"].startswith(
        "Valeur non valide : description_regex non valide : "
    )


# ---- The translator ----


def _in(locale: str, text: str) -> str:
    from app.core import i18n

    token = i18n._locale.set(locale)
    try:
        return tr(text)
    finally:
        i18n._locale.reset(token)


def test_dynamic_values_survive():
    assert _in("es", "Account code 57200001 already exists") == (
        "El código de cuenta 57200001 ya existe"
    )
    assert _in("en", "El firmante Núria {x} \\1 no tiene correo electrónico") == (
        "Signer Núria {x} \\1 has no email address"
    )
    assert _in("fr", "Importe fuera de rango (pendiente 12.50)") == (
        "Montant hors limites (restant dû 12.50)"
    )
    assert _in("en", "Marca la casilla «»") == "Tick the box “”"


def test_composed_messages():
    in_use = "La categoría está en uso (1 gasto, 3 reglas). Elige otra a la que mover todo."
    assert _in("en", in_use) == (
        "The category is in use (1 expense, 3 rules). Choose another one to move everything to."
    )
    assert _in("en", "No se puede cambiar a gasto: la usan 2 servicios") == (
        "Cannot change to expense: 2 services use it"
    )
    assert _in("es", "row 4: missing amount") == "fila 4: falta el importe"


def test_category_usage_labels_are_covered():
    for _, singular, plural in _USAGE_LABELS:
        assert f"{{count}} {singular}" in CATALOGUE
        assert f"{{count}} {plural}" in CATALOGUE


def test_unknown_messages_are_left_alone():
    for locale in LOCALES:
        assert _in(locale, "Something nobody wrote down: 42") == "Something nobody wrote down: 42"
    assert tr("Contact not found") == "Contact not found"


def test_email_delivery_errors():
    errors = [
        aiosmtplib.SMTPAuthenticationError(535, "no"),
        aiosmtplib.SMTPSenderRefused(550, "no", "a@example.com"),
        aiosmtplib.SMTPRecipientsRefused([]),
        aiosmtplib.SMTPTimeoutError("slow"),
        aiosmtplib.SMTPConnectError("down"),
        RuntimeError("other"),
    ]
    for error in errors:
        message = delivery_error_message(error)
        assert message in CATALOGUE, message


def test_consent_scopes_are_covered():
    for meta in SCOPE_CATALOGUE.values():
        assert meta["group"] in CATALOGUE
        assert meta["label"] in CATALOGUE


async def test_concurrent_requests_do_not_mix_languages():
    app = FastAPI()
    app.add_exception_handler(DomainError, domain_error_handler)
    app.add_middleware(LocaleMiddleware)
    arrived = asyncio.Event()
    waiting = 0
    languages = [None, "en", "es", "fr"] * 5

    @app.get("/fail")
    async def fail():
        nonlocal waiting
        before = current_locale()
        waiting += 1
        if waiting == len(languages):
            arrived.set()
        # Every request is in flight before any of them answers.
        await asyncio.wait_for(arrived.wait(), 10)
        assert current_locale() == before
        raise NotFoundError("Contact not found")

    expected = {
        None: "Contact not found",
        "en": "Contact not found",
        "es": "Contacto no encontrado",
        "fr": "Contact introuvable",
    }
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as http:
        responses = await asyncio.gather(*(
            http.get("/fail", headers=_cookie(language) if language else {})
            for language in languages
        ))
    assert [r.json()["detail"] for r in responses] == [expected[lang] for lang in languages]
    assert current_locale() is None


# ---- Completeness ----


def test_every_entry_has_three_languages_with_the_same_arguments():
    for source, entry in CATALOGUE.items():
        assert set(entry) == set(LOCALES), source
        for locale, text in entry.items():
            assert text.strip(), (source, locale)
            assert sorted(ARG.findall(text)) == sorted(ARG.findall(source)), (source, locale)
    for kind, entry in VALIDATION.items():
        assert set(entry) == {"es", "fr"}, kind
        assert sorted(ARG.findall(entry["es"])) == sorted(ARG.findall(entry["fr"])), kind


# Messages that reach a person: what these raise, and what goes through tr().
_ERRORS = {
    "DomainError", "NotFoundError", "ConflictError", "PermissionDeniedError",
    "InvalidStateError", "UnsupportedDocumentError", "HTTPException",
}
# MCP, workers and migrations are not the panel.
_NOT_PANEL = ("mcp", "workers", "db")
# Raised for operators or developers, never shown in the panel.
_INTERNAL = ("core/crypto.py", "core/security.py", "core/storage.py", "modules/invoicing/pdf.py:ValueError")
# Built from parts at run time; the finished sentences have their own entries
# and are exercised by test_composed_messages.
_COMPOSED = ("No se puede cambiar a ingreso: la ", "No se puede cambiar a gasto: la ")


def _literal(node: ast.AST, constants: dict[str, str]) -> str | None:
    """Skeleton of a message expression, with every dynamic part as `{}`."""
    if isinstance(node, ast.Constant):
        return node.value if isinstance(node.value, str) else None
    if isinstance(node, ast.JoinedStr):
        return "".join(
            part.value if isinstance(part, ast.Constant) else "{}" for part in node.values
        )
    if isinstance(node, ast.Call) and getattr(node.func, "attr", None) == "strip":
        return _literal(node.func.value, constants)
    if isinstance(node, ast.Name):
        return constants.get(node.id)
    return None


def _raised_messages():
    trees = {path: ast.parse(path.read_text()) for path in APP.rglob("*.py")}
    constants = {}
    for tree in trees.values():
        for node in tree.body:
            if isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name):
                value = _literal(node.value, {})
                if value is not None:
                    constants[node.targets[0].id] = value
    for path, tree in trees.items():
        relative = path.relative_to(APP).as_posix()
        if relative.startswith(_NOT_PANEL):
            continue
        for node in ast.walk(tree):
            if not isinstance(node, ast.Call):
                continue
            name = getattr(node.func, "id", getattr(node.func, "attr", ""))
            if relative in _INTERNAL or f"{relative}:{name}" in _INTERNAL:
                continue
            if name in _ERRORS | {"ValueError", "tr"}:
                arguments = [*node.args, *(k.value for k in node.keywords if k.arg == "detail")]
            elif name == "_load_category":
                arguments = node.args[2:]
            else:
                continue
            for argument in arguments:
                message = _literal(argument, constants)
                if message is not None:
                    yield f"{relative}:{node.lineno}", message


def test_every_user_facing_message_is_in_the_catalogue():
    known = {ARG.sub("{}", source) for source in CATALOGUE}
    messages = list(_raised_messages())
    assert len(messages) > 250  # the scan is finding them
    missing = [
        f"{where}: {message}"
        for where, message in messages
        if message not in known
        and not message.startswith(_COMPOSED)
        # A literal that an entry with arguments covers, such as a fixed field name.
        and ("{}" in message or _in("fr", message) == message)
    ]
    assert not missing, "\n".join(missing)


def test_row_errors_of_the_importers_are_covered():
    for module in ("modules/banking/wizard.py", "modules/banking/importer.py"):
        source = (APP / module).read_text()
        for message in re.findall(r'errors\.append\(\(row_number, "([^"]+)"\)\)', source):
            assert message in CATALOGUE, message
        for message in re.findall(r'errors\.append\(f"row \{index\}: ([^{"]+)"\)', source):
            assert message in CATALOGUE, message
