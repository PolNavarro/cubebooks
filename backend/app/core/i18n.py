"""Language of the messages the server sends to the panel.

The panel keeps its language in the same-origin cookie `NEXT_LOCALE`. A request
that carries it gets its error messages in that language; one without it (API
clients, MCP) gets them exactly as written in the code.

Messages are translated on the way out, matched against the templates in
`app.core.messages`, so raise sites keep their plain strings. Text stored in the
database is never rewritten.
"""

import re
from contextvars import ContextVar
from functools import lru_cache

from fastapi import HTTPException, Request
from fastapi.exception_handlers import http_exception_handler, request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.requests import HTTPConnection
from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.messages import CATALOGUE, VALIDATION

LOCALES = ("en", "es", "fr")
LOCALE_COOKIE = "NEXT_LOCALE"

# Arguments that are a message themselves, or a comma-separated list of them.
_NESTED_ARGS = {"error"}
_LIST_ARGS = {"items"}
# Arguments that are always a whole number, so their templates cannot swallow text.
_NUMERIC_ARGS = {"count", "row"}
_ARG = re.compile(r"\{(\w+)\}")

_locale: ContextVar[str | None] = ContextVar("message_locale", default=None)


def current_locale() -> str | None:
    """Language of the current request, or None to leave messages as written."""
    return _locale.get()


class LocaleMiddleware:
    """Pure ASGI, so the ContextVar is set in the context the endpoint runs in."""

    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        locale = None
        # MCP texts are not part of the panel.
        if not scope["path"].startswith("/api/mcp"):
            locale = HTTPConnection(scope).cookies.get(LOCALE_COOKIE)
        token = _locale.set(locale if locale in LOCALES else None)
        try:
            await self.app(scope, receive, send)
        finally:
            _locale.reset(token)


@lru_cache(maxsize=1)
def _patterns() -> list[tuple[re.Pattern, str]]:
    """Templates with arguments, the most specific first."""
    found = []
    for key in CATALOGUE:
        parts = _ARG.split(key)
        if len(parts) == 1:
            continue
        regex = "".join(
            re.escape(part) if index % 2 == 0
            else f"(?P<{part}>{r'[0-9]+' if part in _NUMERIC_ARGS else '.*?'})"
            for index, part in enumerate(parts)
        )
        found.append((len("".join(parts[::2])), re.compile(regex, re.DOTALL), key))
    found.sort(key=lambda item: item[0], reverse=True)
    return [(pattern, key) for _, pattern, key in found]


def _fill(template: str, args: dict) -> str:
    return _ARG.sub(lambda match: str(args[match.group(1)]), template)


def _translate(text: str, locale: str) -> str:
    entry = CATALOGUE.get(text)
    if entry is not None:
        return entry[locale]
    for pattern, key in _patterns():
        match = pattern.fullmatch(text)
        if match is None:
            continue
        args = match.groupdict()
        for name, value in args.items():
            if name in _NESTED_ARGS:
                args[name] = _translate(value, locale)
            elif name in _LIST_ARGS:
                args[name] = ", ".join(_translate(item, locale) for item in value.split(", "))
        return _fill(CATALOGUE[key][locale], args)
    return text


def tr(text: str) -> str:
    """`text` in the language of the request; unchanged if there is none or it is unknown."""
    locale = current_locale()
    return text if locale is None or not isinstance(text, str) else _translate(text, locale)


def _translate_validation(error: dict, locale: str) -> dict:
    kind, message, context = error.get("type"), error.get("msg", ""), error.get("ctx") or {}
    if locale == "en":
        # Pydantic and our validators already write English.
        return error
    if kind == "value_error" and message.startswith("Value error, "):
        inner = _translate(message.removeprefix("Value error, "), locale)
        return {**error, "msg": _fill(VALIDATION["value_error"][locale], {"error": inner})}
    if kind == "value_error" and "reason" in context:
        return {**error, "msg": _fill(VALIDATION["email"][locale], context)}
    if any(context.get(name) == 1 for name in ("min_length", "max_length")):
        kind = f"{kind}.one"
    entry = VALIDATION.get(kind)
    if entry is None:
        return error
    try:
        return {**error, "msg": _fill(entry[locale], context)}
    except KeyError:
        return error


async def translated_http_exception_handler(request: Request, exc: StarletteHTTPException):
    if current_locale() is not None and isinstance(exc.detail, str):
        exc = HTTPException(exc.status_code, tr(exc.detail), exc.headers)
    return await http_exception_handler(request, exc)


async def translated_validation_handler(request: Request, exc: RequestValidationError):
    locale = current_locale()
    if locale is not None:
        errors = [_translate_validation(error, locale) for error in exc.errors()]
        exc = RequestValidationError(errors, body=exc.body)
    return await request_validation_exception_handler(request, exc)
