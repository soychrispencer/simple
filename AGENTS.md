# Simple: cómo se construye aquí

Léelo antes de cambiar algo. Vale para personas y para asistentes. Todas las apps son una sola familia:
mismo diseño, mismo orden, mismas piezas. Lo que cambia es el oficio y un color.

`pnpm check:design` revisa gran parte de esto y falla si algo se sale. Corre dentro de `pnpm check`.

## Las cinco reglas

1. **Busca antes de crear.** Si la pieza existe en `packages/ui`, úsala. Si le falta algo, amplíala ahí.
   Nunca hagas una copia dentro de una app.
2. **Dos apps la necesitan → va en `packages/ui`.** En la app queda solo lo propio de su oficio.
3. **Todo sale del tema.** Colores, tamaños y curvas están en `packages/ui/src/theme-simple.css`. Sin colores a mano,
   sin `px`, sin estilos sueltos.
4. **Una sola versión.** Al reemplazar algo, borra lo anterior en el mismo cambio.
5. **Mientras menos, mejor.** Cada pantalla responde una pregunta y tiene una acción principal.

## Dónde está cada cosa

| Necesitas | Usa |
|---|---|
| Menú, nombre, ícono y orden de las secciones | `buildPanelNav` y `panel-tree.ts` (único lugar donde se deciden) |
| Marco del panel | `SimplePage`, `SimpleBar`; en marketplaces, `MarketplacePanelShell` |
| Título de una página | `PanelPageHeader` (`countTitle` para «12 clientes») |
| Menú de la cuenta (sitio y panel) | `PanelAccountMenu` |
| Filtros y botones propios de una sección | `filters` y `actions` de `PanelPageHeader`; si los maneja una lista de más abajo, `PanelSectionAction`; suelto, `PanelSectionBar` |
| Botón grande de la app, arriba a la derecha | `primary` en `frame` de `PanelShell`: uno solo, igual en todas las secciones |
| Inicio | `PanelHome`, `PanelHomeHeader`, `PanelHomeMain`, `PanelHomeSide` |
| «Este mes» y Estadísticas | `PanelMonthCard`, `PanelInsightsPage`, `PanelInsightsView`, `PanelRankCard`; los períodos y la comparación, `buildInsights` en `@simple/utils` |
| Visitas a un aviso o producto | `trackItemView` en `@simple/utils` |
| Números | `PanelNumbers`, `PanelBarsCard`, `PanelColumnsCard`, `PanelFiguresCard`, `PanelTrend` (comparado con antes) |
| Clientes y fichas | `PanelPeopleList`, `PanelPersonHeader`, `PanelTimeline` |
| Listas y pendientes | `SimpleListCard`, `SimpleTaskList`, clase `simple-row` |
| Filtros, períodos y pestañas | `SimpleTabs`, `PanelSearchField` |
| Menú de acciones | `SimpleMenu` |
| Ventanas y confirmaciones | `PanelScrollModal`, `usePanelConfirm`, `usePanelUndo` |
| Avisos, vacío y carga | `PanelNotice`, `PanelEmptyState`; una página que carga, `PanelPageLoading`; algo chico, `SimpleLoading` |
| Formularios | `PanelTextField`, `PanelAreaField`, `PanelSelectField`, `PanelSwitchRow` |
| Mi negocio y Configuración | `PanelBusinessShell`, `PanelAccountShell` |
| Botones y tarjetas | clases `simple-chip`, `simple-action`, `simple-round`, `simple-card`, `simple-tag` |
| Fechas en hora de Chile, dinero y mensajes | `@simple/utils` |
| Nombre, dirección y color de cada app | `@simple/config` |
| Correos | `services/api/src/lib/email-template.ts`: un botón, un bloque de color (`highlight`) y sus piezas; ningún `style=` fuera de ahí |

## Orden de un panel

Tronco igual en todas: Inicio, Clientes, Mensajes, Opiniones, Finanzas, Promoción, Estadísticas, Mi negocio y
Configuración. Entre Inicio y Clientes va lo propio del oficio.

- **Mi negocio** es una sección del menú: lo que ven o usan los clientes.
- **Configuración** es solo la cuenta de la persona. No mezcla nada del negocio.
- El menú solo navega. Avisos, modo claro u oscuro, cuenta y el botón grande de la app van arriba a la derecha, siempre
  los mismos y en el mismo lugar. Lo propio de cada sección va bajo el título, en la fila de sus filtros.

## Diseño

- Blanco, negro y grises. El color de la app va en su ícono, una acción o **un bloque por pantalla**, con texto negro encima.
- El bloque de color muestra lo más útil ahora y el botón para resolverlo.
- **Un botón negro**, arriba a la derecha: el de la app. Los de la sección son blancos; lo que se usa poco va en «⋯»
  (`SimpleMenu`). Las acciones de cada fila son grises.
- Arriba a la derecha, en el sitio y en el panel, el orden es siempre avisos, modo, cuenta y al final un solo botón grande.
  Miden lo mismo y quedan a la misma altura: `--container-pad` y `--header-gap` en el tema.
- En los menús cada ícono va en su círculo; la sección abierta va en gris, con su círculo negro.
- Los botones llevan nombre; un ícono solo no basta.
- El título dice la verdad del momento: «Tienes 2 pedidos por atender», no «Panel».
- Una sección vacía es una tarjeta con un botón.
- En lo que suben los usuarios, el nombre y el precio van debajo de la foto, nunca encima.
- Tamaños en `rem`. El tamaño general se cambia solo en `html`, en `theme-simple.css`.
- Toda pantalla funciona en claro, oscuro y teléfono. Revísala a 1536×695 y a 390 de ancho.

## Palabras

- Español de Chile, simple y corto, de tú. Piensa en alguien poco acostumbrado a la tecnología.
- En pantalla: «apps», nunca «verticales». La marca es «Simple».
- Sin tecnicismos: ni nombres internos, ni códigos de error, ni siglas sin explicar.

## Datos y dinero

- Una cifra se define una vez en el servidor y todas las pantallas usan esa definición.
- «Recibido» es dinero que llegó y sigue siendo del negocio: no cuenta lo impago, lo cancelado ni lo devuelto.
- Todo lo del panel se filtra por la cuenta dueña. Agrega una prueba de que otra cuenta no puede verlo.
- Las migraciones publicadas no se editan, no se borran y no se renumeran.
- El repositorio es público: nada de claves, datos de clientes ni fallas de seguridad sin corregir.

## Crear una app nueva

1. Parte de la app más parecida, pero trae solo su estructura; las piezas se importan.
2. `globals.css`: los tres temas (`theme-base`, `theme-sober`, `theme-simple`) y `--app-color`. Nada más.
3. Regístrala en `packages/config` (nombre, dirección, ícono y color), `app-switcher.tsx`, `packages/auth`,
   `scripts/dev-apps.mjs`, `scripts/setup-env.mjs`, `services/api/src/lib/cors.ts` y la tabla de puertos del `README.md`.
4. Arma su menú con `buildPanelNav`. Si el oficio necesita una sección nueva, agrégala a `panel-tree.ts`.
5. Usa las páginas comunes de cuenta y negocio.

## Antes de terminar

```bash
pnpm check      # diseño, código y tipos
pnpm test
```

Después de cambiar algo en `packages/*`, corre `pnpm build:packages`.

Si `check:design` reclama, corrige la pantalla; no lo anotes como excepción. Ya no queda ninguna:
`scripts/design-baseline.json` está vacío y así debe seguir.

Cuando el blanco y negro no alcanza, el color ya está en el tema:

- Estados de trabajo (cocina, mesas, caja): `--state-ok`, `--state-warn`, `--state-info`, con `-soft` para el fondo y `-mark` para puntos y bordes. El rojo es `--color-error`.
- Otras marcas: `--brand-google`, `--brand-instagram`, `--brand-mercadopago`… Color de cada app cuando salen varias juntas: `--app-agenda`, `--app-autos`…
- Lo que siempre va sobre blanco (un QR, una hoja, la muestra de un anuncio): clase `simple-light`.
- Formas: la forma dice **qué es**, el color dice **qué tan importante es**. Todo lo que se toca o se llena (botón principal o secundario, campo, filtro, ícono) lleva la misma curva, `rounded-button`; dentro de una pieza, `--radius-inner`; tarjetas `--radius-small` y `--radius-block`. Redondo completo (`rounded-full`) solo lo que no es un botón: personas, estados, contadores, interruptores y los botones de arriba a la derecha (avisos, modo, cuenta, carro), que van como el avatar: clase `header-icon-chip`. El principal se distingue por ser negro, uno por pantalla; la opción elegida va en gris (`--filter-on`). Las opciones que van juntas comparten una pieza: `SimpleTabs`, `SimpleDateNav` (‹ Hoy ›) o `.simple-group`. Los íconos de apoyo van sin caja (`simple-round--quiet`).
- Un color que viene de los datos: `style={{ '--swatch': color } as CSSProperties}` y la clase `bg-(--swatch)`.
Si una regla está mal, se cambia la regla en `scripts/check-design.mjs`, con su prueba.
