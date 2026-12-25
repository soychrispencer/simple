import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkApp, checkCss, checkScreen, compare, findCopies } from './check-design.mjs';

const PAGE = 'apps/simpleagenda/src/app/panel/prueba/page.tsx';
const rules = (text, path = PAGE) => checkScreen(path, text).map(({ rule }) => rule);

test('deja pasar una pantalla hecha con las piezas comunes', () => {
    assert.deepEqual(rules('const P = () => <><PanelPageHeader title="Clientes" /><p className="bg-(--surface) min-[1360px]:p-4 border-[2px]">Tus apps</p></>;'), []);
    assert.deepEqual(rules('const P = () => <i style={{ width: `${done}%`, "--tone": color }} />;'), []);
    assert.deepEqual(rules("const ok = await confirm({ title: '¿Eliminar?' });"), []);
});

test('rechaza lo que se sale del diseño', () => {
    assert.deepEqual(rules("const P = () => <p style={{ marginTop: 12 }} />;"), ['estilo-suelto']);
    assert.deepEqual(rules("const P = () => <p style={{ width: 'red' }} />;"), ['estilo-suelto']);
    assert.deepEqual(rules('const P = () => <p style={{ width, color }} />;'), ['estilo-suelto']);
    assert.deepEqual(rules('const P = () => <p className="bg-[#ff0000] hover:text-blue-600" />;'), ['color-a-mano', 'color-a-mano']);
    assert.deepEqual(rules('const P = () => <p className="h-[42px]" />;'), ['medida-fija']);
    assert.deepEqual(rules('const P = () => <h1 className="text-xl">Hola</h1>;'), ['titulo-a-mano']);
    assert.deepEqual(rules("alert('Listo'); window.confirm(texto);"), ['aviso-del-navegador', 'aviso-del-navegador']);
    assert.deepEqual(rules('const P = () => <p>Todas nuestras verticales</p>;'), ['jerga']);
});

test('el título propio solo se prohíbe en el panel, y lo que se imprime no se revisa', () => {
    assert.deepEqual(rules('const P = () => <h1>Hola</h1>;', 'apps/simpleagenda/src/app/page.tsx'), []);
    assert.deepEqual(rules('const P = () => <p className="bg-[#fff]" />;', 'apps/simpleagenda/src/app/comprobante/[id]/page.tsx'), []);
});

test('el CSS de una app solo define su color', () => {
    assert.deepEqual(checkCss(':root {\n    --app-color: #B497FF;\n}\n/* 12px #fff */\n@media (max-width: 900px) {\n    .a { gap: 1rem; border: 1px solid var(--border); }\n}'), []);
    assert.deepEqual(checkCss('.a { color: #fff; padding: 12px; }').map(({ rule }) => rule), ['css-color', 'css-medida']);
});

test('detecta la misma pieza copiada en dos apps', () => {
    const text = Array.from({ length: 40 }, (_, index) => `const valor${index} = calcular(${index});`).join('\n');
    assert.equal(findCopies([{ path: 'apps/a/src/x.tsx', text }, { path: 'apps/b/src/y.tsx', text: `${text}\nconst otra = 'linea';` }]).length, 1);
    assert.equal(findCopies([{ path: 'apps/a/src/x.tsx', text }, { path: 'apps/a/src/y.tsx', text }]).length, 0);
});

test('una app nueva parte del tema y del menú común', () => {
    const css = '@import "theme-base.css";@import "theme-sober.css";@import "theme-simple.css";:root{--app-color: #fff}';
    const layout = { path: 'apps/nueva/src/app/panel/layout.tsx', text: 'buildPanelNav([])' };
    assert.deepEqual(checkApp('apps/nueva', [{ path: 'apps/nueva/src/app/globals.css', text: css }, layout]), []);
    assert.equal(checkApp('apps/nueva', [{ ...layout, text: '' }]).length, 5);
});

test('las excepciones antiguas pueden bajar, no subir', () => {
    const found = [{ rule: 'medida-fija', path: 'a' }, { rule: 'medida-fija', path: 'a' }];
    assert.equal(compare(found, { 'medida-fija': { a: 2 } }).worse.length, 0);
    assert.equal(compare(found, { 'medida-fija': { a: 1 } }).worse.length, 1);
    assert.equal(compare(found, { 'medida-fija': { a: 3 } }).better.length, 1);
    assert.equal(compare([], { 'medida-fija': { a: 1 } }).better.length, 1);
});

test('los botones comparten la misma curva; las personas y los colores son redondos', () => {
    const rules = (text) => checkScreen('apps/a/src/x.tsx', `const X = () => ${text};`).map(({ rule }) => rule);
    assert.deepEqual(rules('<button className="rounded-full px-4">Guardar</button>'), ['boton-redondo']);
    assert.deepEqual(rules('<button className="rounded-button px-4">Guardar</button>'), []);
    assert.deepEqual(rules('<button className="size-8 rounded-full bg-(--swatch)" />'), []);
    assert.deepEqual(rules('<span className="rounded-full px-2">Pagado</span>'), []);
});
