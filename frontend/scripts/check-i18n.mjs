// Checks the panel translations.
//
//   node scripts/check-i18n.mjs [--strict] [path ...]
//
// Errors (exit 1): the three languages differ in files or keys, in ICU
// arguments or rich tags, a message is empty or does not parse, or the code
// asks for a key that does not exist.
// Warnings: text that looks hardcoded in .ts/.tsx, with file:line. Paths only
// narrow this scan; --strict turns warnings into errors. A line comment
// "i18n-ignore" silences its line and the next one, "i18n-ignore-file" a file.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse, TYPE } from "@formatjs/icu-messageformat-parser";
import ts from "typescript";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LOCALES = ["en", "es", "fr"];
const SOURCE_DIRS = ["app", "components", "hooks", "lib", "i18n"];

const args = process.argv.slice(2);
const strict = args.includes("--strict");
const scope = args.filter((a) => a !== "--strict").map((a) => resolve(a));

const errors = [];
const warnings = [];

// ---- Messages ----------------------------------------------------------------

function flatten(node, prefix, out, file) {
  for (const [key, value] of Object.entries(node)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (key.includes(".")) errors.push(`${file}: key "${path}" must not contain a dot`);
    if (value && typeof value === "object" && !Array.isArray(value)) {
      flatten(value, path, out, file);
    } else if (typeof value !== "string" || !value.trim()) {
      errors.push(`${file}: "${path}" is empty or not a string`);
      out.set(path, "");
    } else {
      out.set(path, value);
    }
  }
}

/** Arguments, select options and rich tags a message expects. */
function shape(message) {
  const found = new Set();
  const visit = (elements) => {
    for (const el of elements) {
      if (el.type === TYPE.literal || el.type === TYPE.pound) continue;
      if (el.type === TYPE.tag) {
        found.add(`<${el.value}>`);
        visit(el.children);
        continue;
      }
      const kind = el.type === TYPE.plural ? "plural" : el.type === TYPE.select ? "select" : "value";
      found.add(`{${el.value}:${kind}}`);
      if (el.options) {
        for (const [option, body] of Object.entries(el.options)) {
          // Plural categories differ between languages; select cases must not.
          if (el.type === TYPE.select) found.add(`{${el.value}=${option}}`);
          visit(body.value);
        }
      }
    }
  };
  visit(parse(message));
  // A plural argument may also be printed as is in one language.
  for (const item of found) {
    if (item.endsWith(":plural}")) found.delete(item.replace(":plural}", ":value}"));
  }
  return [...found].sort().join(" ");
}

function loadLocale(locale) {
  const dir = join(ROOT, "messages", locale);
  const messages = new Map();
  const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
  for (const file of files) {
    const label = `messages/${locale}/${file}`;
    try {
      const json = JSON.parse(readFileSync(join(dir, file), "utf8"));
      flatten(json, file.slice(0, -".json".length), messages, label);
    } catch (err) {
      errors.push(`${label}: ${err.message}`);
    }
  }
  return { files, messages };
}

const catalog = Object.fromEntries(LOCALES.map((l) => [l, loadLocale(l)]));
const [base, ...others] = LOCALES;
for (const locale of others) {
  const a = catalog[base];
  const b = catalog[locale];
  for (const file of new Set([...a.files, ...b.files])) {
    if (!a.files.includes(file) || !b.files.includes(file)) {
      errors.push(`${file} is missing in ${a.files.includes(file) ? locale : base}`);
    }
  }
  for (const key of new Set([...a.messages.keys(), ...b.messages.keys()])) {
    if (!a.messages.has(key)) errors.push(`"${key}" is in ${locale} but not in ${base}`);
    else if (!b.messages.has(key)) errors.push(`"${key}" is missing in ${locale}`);
  }
}
const shapes = new Map();
for (const locale of LOCALES) {
  for (const [key, message] of catalog[locale].messages) {
    if (!message) continue;
    let found;
    try {
      found = shape(message);
    } catch (err) {
      errors.push(`${locale} "${key}": invalid ICU message (${err.message})`);
      continue;
    }
    const first = shapes.get(key);
    if (!first) shapes.set(key, { locale, found });
    else if (first.found !== found) {
      errors.push(
        `"${key}": arguments or tags differ, ${first.locale} has [${first.found}] and ${locale} has [${found}]`,
      );
    }
  }
}

const keys = catalog[base].messages;
const groups = new Set();
for (const key of keys.keys()) {
  const parts = key.split(".");
  for (let i = 1; i < parts.length; i++) groups.add(parts.slice(0, i).join("."));
}

// ---- Code --------------------------------------------------------------------

function sources(dir) {
  return readdirSync(dir).flatMap((name) => {
    if (name === "node_modules" || name.startsWith(".")) return [];
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) && !name.endsWith(".d.ts") ? [path] : [];
  });
}

const TRANSLATOR_FACTORIES = new Set(["useTranslations", "getTranslations"]);
const TEXT_ATTRIBUTES = new Set([
  "placeholder",
  "title",
  "aria-label",
  "aria-description",
  "aria-roledescription",
  "aria-valuetext",
  "alt",
  "label",
  "description",
  "heading",
  "emptyMessage",
  "confirmLabel",
]);
// Names, acronyms and units that read the same in the three languages.
const NEUTRAL = new Set(
  ("CubeBooks IGI CASS NRT IRPF PUR PDF CSV XLS XLSX QR IBAN SWIFT BIC SMTP IMAP MCP API URL TOTP ID " +
    "EUR USD PGC OAuth SSO DNS SSL TLS JSON ZIP PNG JPG Ctrl Esc Enter Holded Stripe Wise Revolut").split(" "),
);
const SPANISH =
  /[¿¡ñáéíóúÁÉÍÓÚ]|\b(?:el|los|las|del|una|sin|por|para|esta|este|que|hay|Guardar|Cancelar|Eliminar|Crear|Editar|Nuevo|Nueva|Buscar|Cerrar|Factura|Facturas|Gasto|Gastos|Compra|Compras|Cliente|Fecha|Importe|Nombre|Estado|Cuenta|Todos|Todas|Enviar|Descargar|Pendiente)\b/;

function looksLikeWords(text) {
  const clean = text
    .replace(/&[a-z]+;|&#\d+;/gi, " ")
    .replace(/\S+@\S+|https?:\/\/\S+/g, " ");
  return (clean.match(/\p{L}{2,}/gu) ?? []).some((word) => !NEUTRAL.has(word));
}

/** String literals an expression can evaluate to (not call arguments). */
function literals(node, out = []) {
  if (!node) return out;
  if (ts.isStringLiteralLike(node)) out.push({ node, text: node.text });
  else if (ts.isTemplateExpression(node)) {
    const text = [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join(" ");
    out.push({ node, text });
    node.templateSpans.forEach((s) => literals(s.expression, out));
  } else if (ts.isConditionalExpression(node)) {
    literals(node.whenTrue, out);
    literals(node.whenFalse, out);
  } else if (ts.isBinaryExpression(node)) {
    const op = node.operatorToken.kind;
    if (op === ts.SyntaxKind.PlusToken) literals(node.left, out);
    if (
      op === ts.SyntaxKind.PlusToken ||
      op === ts.SyntaxKind.BarBarToken ||
      op === ts.SyntaxKind.QuestionQuestionToken ||
      op === ts.SyntaxKind.AmpersandAmpersandToken
    ) {
      literals(node.right, out);
    }
  } else if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) {
    literals(node.expression, out);
  }
  return out;
}

/** Namespace of `useTranslations("ns")` and friends, or null for anything else. */
function namespaceOf(node) {
  if (node && ts.isAwaitExpression(node)) node = node.expression;
  if (!node || !ts.isCallExpression(node) || !ts.isIdentifier(node.expression)) return null;
  const name = node.expression.text;
  if (name === "commonT") return "common";
  if (!TRANSLATOR_FACTORIES.has(name)) return null;
  const [arg] = node.arguments;
  if (!arg) return "";
  if (ts.isStringLiteralLike(arg)) return arg.text;
  if (ts.isObjectLiteralExpression(arg)) {
    const prop = arg.properties.find((p) => p.name?.getText() === "namespace");
    return prop && ts.isStringLiteralLike(prop.initializer) ? prop.initializer.text : null;
  }
  return null;
}

function scan(path) {
  const code = readFileSync(path, "utf8");
  const file = relative(ROOT, path);
  const source = ts.createSourceFile(
    path,
    code,
    ts.ScriptTarget.Latest,
    true,
    path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const lines = code.split("\n");
  const report =
    !code.includes("i18n-ignore-file") &&
    (!scope.length || scope.some((s) => path === s || path.startsWith(`${s}/`)));
  const at = (node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line;
  const seen = new Set();

  function warn(node, text) {
    if (!report) return;
    const line = at(node);
    if ([lines[line], lines[line - 1]].some((l) => l?.includes("i18n-ignore"))) return;
    const shown = text.replace(/\s+/g, " ").trim().slice(0, 80);
    const entry = `${file}:${line + 1}  ${shown}`;
    if (seen.has(entry)) return;
    seen.add(entry);
    warnings.push(entry);
  }

  function checkKey(node, namespace, keyNode, method) {
    for (const { text, node: literal } of literals(keyNode)) {
      if (ts.isTemplateExpression(literal)) continue;
      const key = namespace ? `${namespace}.${text}` : text;
      const ok = keys.has(key) || (method === "raw" && groups.has(key));
      if (!ok) errors.push(`${file}:${at(node) + 1}  unknown message key "${key}"`);
    }
  }

  // `translators` maps a variable name to its namespace in the current scope;
  // null marks a name that hides an outer translator.
  function visit(node, translators) {
    if (ts.isFunctionLike(node) || ts.isBlock(node)) {
      translators = new Map(translators);
      for (const param of node.parameters ?? []) {
        if (ts.isIdentifier(param.name)) translators.set(param.name.text, null);
      }
    }
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      translators.set(node.name.text, namespaceOf(node.initializer));
    }

    if (ts.isCallExpression(node)) {
      let target = node.expression;
      let method = "";
      if (
        ts.isPropertyAccessExpression(target) &&
        ["rich", "markup", "raw"].includes(target.name.text)
      ) {
        method = target.name.text;
        target = target.expression;
      }
      const namespace = ts.isIdentifier(target)
        ? (translators.get(target.text) ?? null)
        : namespaceOf(target);
      if (namespace !== null && node.arguments[0]) {
        checkKey(node, namespace, node.arguments[0], method);
      }
      const callee = node.expression.getText(source);
      if (/^(toast(\.\w+)?|window\.(confirm|alert|prompt)|confirm|alert|set\w*(Error|Message))$/.test(callee)) {
        for (const { node: l, text } of literals(node.arguments[0])) {
          if (looksLikeWords(text)) warn(l, text);
        }
      }
    }

    if (ts.isJsxText(node) && looksLikeWords(node.text)) {
      const lead = node.text.length - node.text.trimStart().length;
      const line = source.getLineAndCharacterOfPosition(node.pos + lead).line;
      warn({ getStart: () => source.getPositionOfLineAndCharacter(line, 0) }, node.text);
    }
    if (ts.isJsxExpression(node) && (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))) {
      for (const { node: l, text } of literals(node.expression)) {
        if (looksLikeWords(text)) warn(l, text);
      }
    }
    if (ts.isJsxAttribute(node) && TEXT_ATTRIBUTES.has(node.name.getText(source))) {
      const init = node.initializer;
      const value = init && ts.isJsxExpression(init) ? init.expression : init;
      for (const { node: l, text } of literals(value)) {
        if (looksLikeWords(text)) warn(l, text);
      }
    }

    // Anything else that reads as Spanish: module constants, helpers, objects.
    if (
      (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) &&
      SPANISH.test(node.text) &&
      !ts.isImportDeclaration(node.parent) &&
      !(ts.isJsxAttribute(node.parent) && node.parent.name.getText(source) === "className") &&
      !(ts.isCallExpression(node.parent) && /^console\./.test(node.parent.expression.getText(source)))
    ) {
      warn(node, node.text);
    }

    ts.forEachChild(node, (child) => visit(child, translators));
  }

  visit(source, new Map());
}

for (const dir of SOURCE_DIRS) sources(join(ROOT, dir)).forEach(scan);

// ---- Report ------------------------------------------------------------------

if (warnings.length) {
  console.warn(`Possible hardcoded text (${warnings.length}):`);
  for (const line of warnings) console.warn(`  ${line}`);
}
if (errors.length) {
  console.error(`Errors (${errors.length}):`);
  for (const line of errors) console.error(`  ${line}`);
}
const failed = errors.length > 0 || (strict && warnings.length > 0);
console.log(
  `i18n: ${keys.size} messages, ${errors.length} errors, ${warnings.length} warnings${failed ? "" : ", ok"}`,
);
process.exit(failed ? 1 : 0);
