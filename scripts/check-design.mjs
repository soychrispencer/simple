#!/usr/bin/env node
/**
 * Revisa que todas las apps respeten el diseño común (las reglas están en AGENTS.md).
 *
 *   pnpm check:design            falla si aparece algo fuera de las reglas
 *   pnpm check:design --update   anota las mejoras; nunca permite que una excepción aumente
 *
 * Lo que ya existía antes de estas reglas está en design-baseline.json, contado por archivo:
 * puede bajar, no subir.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

export const RULES = {
    'estilo-suelto': 'Usa clases del tema. `style` queda solo para medidas que se calculan (un porcentaje, una posición) o una variable CSS.',
    'color-a-mano': 'Usa los colores del tema: bg-(--surface), text-(--fg-muted), bg-(--signal)…',
    'medida-fija': 'Usa la escala de Tailwind o rem: los px no cambian con el tamaño general.',
    'titulo-a-mano': 'El título de una página del panel va en PanelPageHeader.',
    'aviso-del-navegador': 'Usa usePanelConfirm, PanelConfirmDialog o PanelNotice en vez de alert, confirm o prompt.',
    'boton-redondo': 'Los botones y enlaces llevan todos la misma curva: rounded-button. rounded-full es para personas, estados, contadores e interruptores.',
    'jerga': 'En pantalla se dice «apps», nunca «verticales».',
    'css-color': 'El único color propio de una app es --app-color; lo demás viene del tema.',
    'css-medida': 'Usa rem en el CSS de la app.',
    'copia-entre-apps': 'Lleva la pieza a packages/ui y úsala desde ahí en las dos apps.',
    'base-de-la-app': 'Toda app parte del tema común y arma su menú con buildPanelNav.',
};

/** Se imprimen o se envían como imagen: no usan el tema de la pantalla. */
const NOT_SCREENS = /\.(test|spec)\.tsx?$|opengraph-image|og-image|\/(certificado|comprobante)\/|instagram-template-preview/;
const HAND_COLOR = /(?:^|[\s"'`:!])(?:bg|text|border|ring|fill|stroke|from|via|to|divide|outline|decoration|caret|shadow|accent)(?:-[trblxy])?-(?:\[#[0-9a-f]{3,8}|(?:red|blue|green|gray|slate|zinc|stone|neutral|amber|yellow|lime|emerald|teal|cyan|sky|indigo|violet|purple|fuchsia|pink|rose|orange)-\d{2,3}\b)/gi;
const FIXED_SIZE = /-\[(\d+(?:\.\d+)?)px\](?!:)/g;
/** Lo único que puede ir en `style`, y solo si se calcula. */
const COMPUTED = /^(width|height|(min|max)(Width|Height)|top|left|right|bottom|inset|transform|transition|transitionDelay|animation|zIndex|visibility|objectPosition|backgroundImage|--.*)$/;
const SIMILAR = 0.7;
const MIN_LINES = 25;

const lineAt = (text, index) => text.slice(0, index).split('\n').length;

/** Reglas de una pantalla o componente. Devuelve [{ rule, line, found }]. */
export function checkScreen(path, text) {
    if (NOT_SCREENS.test(path)) return [];
    const out = [];
    const add = (rule, index, found) => out.push({ rule, line: lineAt(text, index), found: found.trim().slice(0, 80) });
    for (const match of text.matchAll(HAND_COLOR)) add('color-a-mano', match.index + 1, match[0]);
    for (const match of text.matchAll(FIXED_SIZE)) if (Number(match[1]) >= 4) add('medida-fija', match.index, match[0]);

    const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const isPanel = /^apps\/[^/]+\/src\/(app|components)\/panel\//.test(path);
    const isFixed = (node) => ts.isStringLiteralLike(node) || ts.isNumericLiteral(node);
    const visit = (node) => {
        const start = node.getStart(source);
        if (ts.isJsxAttribute(node) && node.name.getText(source) === 'style' && node.initializer && ts.isJsxExpression(node.initializer)) {
            let value = node.initializer.expression;
            while (value && (ts.isAsExpression(value) || ts.isParenthesizedExpression(value) || ts.isSatisfiesExpression(value))) value = value.expression;
            const fixed = value && ts.isObjectLiteralExpression(value) && value.properties.find((prop) => {
                if (ts.isSpreadAssignment(prop)) return false;
                const name = prop.name.getText(source).replace(/['"]/g, '');
                return !COMPUTED.test(name) || (ts.isPropertyAssignment(prop) && isFixed(prop.initializer));
            });
            if (fixed) add('estilo-suelto', start, fixed.getText(source));
        }
        if (isPanel && ts.isJsxOpeningLikeElement(node) && node.tagName.getText(source) === 'h1') add('titulo-a-mano', start, '<h1>');
        if (ts.isJsxOpeningLikeElement(node) && /^(button|a|Link)$/.test(node.tagName.getText(source))) {
            const text = node.getText(source);
            // Una foto de persona o una muestra de color sí son redondas.
            if (/className=[^>]*\brounded-full\b/.test(text) && !/--swatch|avatar|foto de perfil/i.test(text)) add('boton-redondo', start, text);
        }
        if (ts.isCallExpression(node)) {
            // `confirm({ title… })` es el nuestro (usePanelConfirm); el del navegador recibe un texto.
            const name = node.expression.getText(source);
            const native = /^(window|globalThis)\.(alert|confirm|prompt)$/.test(name)
                || (/^(alert|confirm|prompt)$/.test(name) && node.arguments[0] && (ts.isStringLiteralLike(node.arguments[0]) || ts.isTemplateExpression(node.arguments[0])));
            if (native) add('aviso-del-navegador', start, node.getText(source));
        }
        const isText = ts.isJsxText(node) || (ts.isStringLiteralLike(node) && /\s/.test(node.text) && !ts.isImportDeclaration(node.parent));
        if (isText && /\bverticales\b/i.test(node.text)) add('jerga', start, node.text);
        ts.forEachChild(node, visit);
    };
    visit(source);
    return out;
}

/** Reglas del CSS propio de una app. */
export function checkCss(text) {
    const out = [];
    text.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' ')).split('\n').forEach((line, index) => {
        if (/^\s*@/.test(line)) return;
        if (!/--app-color/.test(line)) for (const match of line.matchAll(/#[0-9a-f]{3,8}\b(?=[^{]*(?:;|$))/gi)) out.push({ rule: 'css-color', line: index + 1, found: match[0] });
        for (const match of line.matchAll(/(?<![\w.])(\d+(?:\.\d+)?)px/g)) {
            if (Number(match[1]) >= 4 && Number(match[1]) < 999) out.push({ rule: 'css-medida', line: index + 1, found: match[0] });
        }
    });
    return out;
}

/** Archivos casi iguales en apps distintas (o entre una app y un paquete común). */
export function findCopies(files) {
    const owner = (path) => path.split('/').slice(0, 2).join('/');
    const entries = files
        .filter(({ path }) => !NOT_SCREENS.test(path))
        .map(({ path, text }) => ({ path, lines: new Set(text.split('\n').map((line) => line.trim()).filter((line) => line.length > 8 && !line.startsWith('import '))) }))
        .filter(({ lines }) => lines.size >= MIN_LINES);
    const where = new Map();
    entries.forEach(({ lines }, index) => lines.forEach((line) => where.set(line, [...(where.get(line) ?? []), index])));
    const shared = new Map();
    for (const indexes of where.values()) {
        if (indexes.length > 20) continue;
        for (let a = 0; a < indexes.length; a += 1) for (let b = a + 1; b < indexes.length; b += 1) {
            const key = `${indexes[a]}|${indexes[b]}`;
            shared.set(key, (shared.get(key) ?? 0) + 1);
        }
    }
    const out = [];
    for (const [key, count] of shared) {
        const [a, b] = key.split('|').map((index) => entries[Number(index)]);
        if (owner(a.path) !== owner(b.path) && count / Math.min(a.lines.size, b.lines.size) >= SIMILAR) {
            const [first, second] = [a.path, b.path].sort();
            out.push({ rule: 'copia-entre-apps', path: `${first} = ${second}`, line: 1, found: `${Math.round((count / Math.min(a.lines.size, b.lines.size)) * 100)}% igual` });
        }
    }
    return out;
}

/** Lo que toda app debe traer. `files` son los archivos de esa app. */
export function checkApp(app, files) {
    const out = [];
    const css = files.find(({ path }) => path === `${app}/src/app/globals.css`)?.text ?? '';
    const miss = (found) => out.push({ rule: 'base-de-la-app', path: app, line: 1, found });
    for (const theme of ['theme-base.css', 'theme-sober.css', 'theme-simple.css']) if (!css.includes(theme)) miss(`globals.css no importa ${theme}`);
    const hasPanel = files.some(({ path }) => path.startsWith(`${app}/src/app/panel/`));
    if (hasPanel && !/--app-color:/.test(css)) miss('globals.css no define --app-color');
    if (hasPanel && !files.some(({ text }) => /\b(buildPanelNav\(|MarketplacePanelShell\b)/.test(text))) miss('el menú no usa buildPanelNav');
    return out;
}

/** Compara lo encontrado con lo anotado. */
export function compare(found, baseline) {
    const counts = {};
    for (const { rule, path } of found) (counts[rule] ??= {})[path] = (counts[rule][path] ?? 0) + 1;
    const worse = [];
    const better = [];
    for (const rule of Object.keys(RULES)) {
        for (const path of new Set([...Object.keys(counts[rule] ?? {}), ...Object.keys(baseline[rule] ?? {})])) {
            const now = counts[rule]?.[path] ?? 0;
            const before = baseline[rule]?.[path] ?? 0;
            if (now > before) worse.push({ rule, path, now, before });
            if (now < before) better.push({ rule, path, now, before });
        }
    }
    return { counts, worse, better };
}

const COMMON = ['packages/ui', 'packages/auth', 'packages/marketplace-header', 'packages/simulador-ui'];

function walk(dir, out = []) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (['node_modules', '.next', 'dist'].includes(entry.name)) continue;
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path, out);
        else if (/\.(tsx?|css)$/.test(entry.name)) out.push(path);
    }
    return out;
}

export function scan(root) {
    const apps = readdirSync(join(root, 'apps')).filter((name) => existsSync(join(root, 'apps', name, 'src'))).map((name) => `apps/${name}`);
    const files = [...apps, ...COMMON]
        .flatMap((base) => walk(join(root, base, 'src')))
        .map((file) => ({ path: relative(root, file).replaceAll('\\', '/'), text: readFileSync(file, 'utf8').replaceAll('\r\n', '\n') }));
    const code = files.filter(({ path }) => /\.tsx?$/.test(path));
    return [
        ...code.flatMap(({ path, text }) => checkScreen(path, text).map((item) => ({ ...item, path }))),
        ...files.filter(({ path }) => path.startsWith('apps/') && path.endsWith('.css')).flatMap(({ path, text }) => checkCss(text).map((item) => ({ ...item, path }))),
        ...findCopies(code),
        ...apps.flatMap((app) => checkApp(app, files.filter(({ path }) => path.startsWith(`${app}/`)))),
    ];
}

function sorted(counts) {
    return Object.fromEntries(Object.keys(RULES).filter((rule) => counts[rule]).map((rule) => [
        rule,
        Object.fromEntries(Object.entries(counts[rule]).sort(([a], [b]) => (a < b ? -1 : 1))),
    ]));
}

function main() {
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
    const file = join(root, 'scripts', 'design-baseline.json');
    const first = !existsSync(file);
    const found = scan(root);
    const { counts, worse, better } = compare(found, first ? {} : JSON.parse(readFileSync(file, 'utf8')));
    const update = process.argv.includes('--update');
    const total = Object.values(counts).flatMap(Object.values).reduce((sum, count) => sum + count, 0);

    if (worse.length && !(first && update)) {
        console.error(`Diseño: ${worse.length} ${worse.length === 1 ? 'problema' : 'problemas'} con las reglas comunes (ver AGENTS.md).\n`);
        for (const { rule, path, now, before } of worse) {
            console.error(`✗ ${path}\n  ${rule}: ${RULES[rule]}${before ? ` Había ${before}, ahora ${now}.` : ''}`);
            for (const item of found.filter((entry) => entry.rule === rule && entry.path === path).slice(0, 5)) console.error(`    línea ${item.line}: ${item.found}`);
        }
        process.exit(1);
    }
    if (update) {
        writeFileSync(file, `${JSON.stringify(sorted(counts), null, 2)}\n`);
        console.log(`Diseño: anotado. Quedan ${total} excepciones antiguas.`);
        return;
    }
    if (better.length) {
        console.error(`Diseño: bajaron las excepciones en ${better.length} ${better.length === 1 ? 'archivo' : 'archivos'}. Guárdalo con: pnpm check:design --update`);
        process.exit(1);
    }
    console.log(`Diseño: todo en orden. Quedan ${total} excepciones antiguas.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
