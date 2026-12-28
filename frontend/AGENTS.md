# AGENTS.md (frontend)

See the [root `AGENTS.md`](../AGENTS.md) for the project as a whole.

## This is NOT the Next.js you know

This is Next.js 16, which has breaking changes: APIs, conventions and file
structure may differ from what you know. Read the relevant guide in
`node_modules/next/dist/docs/` before writing code, and heed deprecation
warnings.

Gotchas that already affect this app:

- Page `params` are Promises. Resolve them (`use()` in client components) in
  the dynamic `[id]` / `[token]` routes.
- `next.config.ts` uses `output: "standalone"`, and the `/api/:path*` rewrite to
  `API_URL` is baked in at build time (it is an `ARG` in `frontend/Dockerfile`).
  Changing `API_URL` means rebuilding the image.
- Runtime settings the browser needs (for example the Turnstile site key) come
  from the API (`GET /api/auth/config`), not from build-time env vars.
- `agentRules` and `experimental.agentUpgrade` are off in `next.config.ts`, so
  Next does not overwrite this file. Keep it hand-written.

## UI conventions

- UI copy is translated; see Translations below.
- Components live in `components/ui` (shadcn primitives) and `components/app`
  (app-specific).
- Table cells in `components/ui/table.tsx` are `whitespace-nowrap`; a `max-w-*`
  on the `<td>` does nothing. Wrap long text in `components/app/long-text.tsx`.

## Translations

The panel is in English (default, whatever the browser says), Spanish and
French, with next-intl and no locale in the URL: the `NEXT_LOCALE` cookie
decides (`i18n/request.ts`), and `components/app/language-selector.tsx` sets it.
Because the cookie is read on the server, pages render on request.

- Messages are in `messages/{en,es,fr}/<namespace>.json`; the namespaces are
  listed in `i18n/config.ts`. Add every key to the three languages. Look in
  `common` (actions, states, fields, words, errors, status) before adding one.
- Whole sentences, with ICU arguments and plurals
  (`{count, plural, one {# invoice} other {# invoices}}`); never glue translated
  pieces. Markup inside a sentence goes through `t.rich`.
- Components: `const t = useTranslations("invoices")`. Async server components
  and metadata: `await getTranslations("invoices")`.
- Module-level constants hold keys or enum values, not text; translate where
  they are rendered. Helpers outside React take `t` (or a `Format`) as an
  argument. Browser code with no component around it can use `commonT()` from
  `lib/client-i18n`.
- Numbers, money and dates: `useFormat()` (`hooks/use-format`) or
  `await getFormat()` (`i18n/server`), with `money`, `number`, `date`,
  `dateTime` and `tag` for other `Intl` APIs. No hardcoded `es-ES` / `es-AD`.
  `formatMoney` in `lib/api` is only for code without a formatter at hand.
- Country names: `countryName()` / `countriesFor()` in `lib/countries`.
- Not translated: names from the database, values sent to the API, routes,
  storage keys, and the language of PDFs and customer emails. IGI, CASS, NRT,
  IRPF and PUR stay as they are.
- `npm run i18n:check` fails on keys or ICU arguments that differ between
  languages, empty messages and unknown keys, and lists text that looks
  hardcoded. Pass paths to narrow that list, `--strict` to fail on it.

## Checks

```bash
npm ci
npx tsc --noEmit
npm run lint
npm run i18n:check
npm run build
```
