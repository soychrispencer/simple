# Publicidad en Instagram y Facebook gestionada por Simple

Estado: etapa 1 en construcción (piloto SimpleAgenda). Última revisión: 2026-12-10.

## La idea

Los profesionales y vendedores necesitan clientes, pero no saben usar Meta ni tienen tiempo.
Simple publica los anuncios por ellos desde **una cuenta publicitaria propia de Simple**:

1. Eligen qué promocionar, dónde y cuánto invertir.
2. La IA arma el anuncio con sus datos reales (foto, texto, precio).
3. Pagan con Mercado Pago (presupuesto + comisión de Simple) y listo.
4. Ven en su panel: inversión → visitas → reservas o contactos → plata agendada.

Nunca salen de la plataforma, no necesitan cuenta de Meta ni tarjeta en Meta.

## Un motor, varias verticales

| Vertical | Qué se promociona | Destino | Resultado que medimos |
|---|---|---|---|
| SimpleAgenda (piloto) | Perfil / servicio | Página de reservas | Reserva y pago |
| SimpleAutos | Aviso | Ficha del aviso | Contacto / WhatsApp |
| SimplePropiedades | Propiedad | Ficha del aviso | Contacto / visita |
| SimpleSerenatas | Grupo | Página del grupo | Solicitud de cotización |

Lo común (módulo `services/api/src/modules/meta-ads`): cuenta publicitaria de Simple,
creación de campañas por la Marketing API, cobro, medición y sincronización.
Lo propio de cada vertical: el *resolver* del objetivo (qué se promociona, URL, foto, texto base).

## Cómo se arma cada campaña en Meta

- 1 campaña → 1 conjunto de anuncios → 1 anuncio, por pedido.
- Objetivo `OUTCOME_TRAFFIC`, optimización `LINK_CLICKS`, presupuesto diario, fecha de término.
  (Optimizar por reservas exige el Pixel en la página de reserva; hoy **no** se envían reservas a
  terceros. Se evalúa en la etapa 3 con eventos sin datos personales.)
- Segmentación simple: Chile, radio alrededor de la comuna (presencial) o todo Chile (online),
  18–65 años, audiencia Advantage+. **Sin** segmentar por intereses de salud.
- Ubicaciones automáticas (Instagram + Facebook).
- Enlace con `?ref=sa-<id>` para atribuir reservas internamente.
- Se crea en pausa, se activa y queda «En revisión» hasta que Meta aprueba (unas horas).

## Precios y cobro

- Presupuesto: entre $3.000 y $50.000 diarios, de 3 a 30 días.
- Comisión de Simple: `META_ADS_FEE_PERCENT` (por defecto 20 %) sobre el presupuesto.
- Se cobra una vez por Mercado Pago (pedido `kind = 'meta_ads'`) a la cuenta de Artestudio.
- Si Meta rechaza el anuncio o no se puede publicar: devolución completa (manual en la etapa 1).
- Presupuesto no gastado al terminar: **por definir con el contador** (saldo a favor o devolución).

## Reglas de contenido

- Salud y bienestar: nada de atributos personales («¿Tienes ansiedad?»), ni promesas de resultados.
- Solo datos que el profesional entregó: no inventar títulos, años, testimonios ni precios.
- Vehículos/propiedades: precio y datos reales del aviso.
- Cada anuncio pasa por la revisión de Meta.

## Etapas

1. **Motor + piloto SimpleAgenda** — asistente de 3 pasos, cobro, creación en Meta, panel de
   resultados, atribución de reservas, sincronización cada hora. Modo «sin configurar»: si faltan
   las claves de Meta, la campaña queda pagada y en espera y se publica al configurarlas.
2. **SimpleAutos y SimplePropiedades** — resolvers de avisos y contactos.
3. **Optimización** — ajuste diario automático, avisos para extender, conversiones sin datos
   personales, SimpleSerenatas, opción de usar la cuenta de Meta propia.

## Portafolio de Meta: separar Simple de Artestudio

Hoy todo (app de WhatsApp, número, negocio verificado) vive en el portafolio **Artestudio**.
Para la publicidad conviene un portafolio comercial propio **Simple**. Pasos (los hace el dueño):

1. business.facebook.com → selector de portafolio → **Crear un portafolio comercial** → nombre
   «Simple». Datos legales: **Artestudio SpA, RUT 77.780.123-6** (Simple es su marca).
2. Configuración → **Información del negocio** → iniciar la verificación del negocio con los
   documentos de Artestudio SpA.
3. **Páginas**: crear o agregar la página de Facebook de Simple y conectar su Instagram.
4. **Cuentas publicitarias** → Crear: nombre «Simple Ads», **moneda CLP** y **zona horaria
   America/Santiago** (no se pueden cambiar después). Agregar medio de pago a nombre de Artestudio.
   Luego, en **Facturación y pagos → Configuración de pagos → Información del negocio**:
   - Nombre legal: **Artestudio SpA**; país: **Chile**; dirección: la de Artestudio ante el SII.
   - **RUT: 77.780.123-6** y marcar la casilla que confirma que es **contribuyente de IVA en Chile**.
   - Con eso Meta **no suma el 19 %** a cada anuncio. Si queda sin RUT, Meta cobra IVA encima del
     presupuesto y Simple pagaría más de lo que cobra.
5. **Orígenes de datos → Conjuntos de datos (Pixel)**: crear «Simple».
6. developers.facebook.com → **Crear app** tipo Negocio «Simple Ads», portafolio «Simple»,
   agregar el producto **Marketing API**.
7. Configuración → **Usuarios del sistema** → crear uno administrador, asignarle la cuenta
   publicitaria (control total), la página y el Pixel, y generar un token **sin vencimiento**
   para la app «Simple Ads» con `ads_management`, `ads_read`, `business_management`,
   `pages_show_list`, `pages_read_engagement` e `instagram_basic`.
8. Pegar en Coolify (simple-api) — nunca en el chat ni en el repositorio:
   `META_ADS_ACCESS_TOKEN`, `META_ADS_ACCOUNT_ID` (sin `act_`), `META_ADS_PAGE_ID`,
   `META_ADS_INSTAGRAM_USER_ID`. Opcionales: `META_ADS_FEE_PERCENT` (20), `META_ADS_FEE_PERCENT_PAID` (10) y
   `META_ADS_VAT_PERCENT` (19).

**No mover** la app ni el número de WhatsApp de Artestudio: migrar una cuenta de WhatsApp entre
portafolios es riesgoso y no aporta a la publicidad.

## Google Ads (buscador)

Cómo funciona: el profesional elige «Google» (solo o junto con Instagram y Facebook) y paga una vez.
Con ambos, el presupuesto se divide en mitades. Google usa un presupuesto total con fecha de término.
Google exige **una cuenta de Google Ads por anunciante**; crearlas por API solo está permitido a
administradores que ya gastaron más de US$1.000, así que por ahora cada cuenta se crea a mano.

### Configuración inicial (una sola vez, la hace el dueño)

1. ads.google.com/home/tools/manager-accounts → crear **cuenta de administrador** «Simple»
   (país Chile, zona America/Santiago, moneda CLP). Anotar su ID de 10 dígitos.
2. console.cloud.google.com → proyecto `simple-plataforma` → habilitar **Google Ads API**.
3. En «Google Ads API → Overview → Upgrade access level», pedir **Explorer** o **Basic**
   (Basic exige verificar la marca). Sin esto solo funciona con cuentas de prueba.
4. IAM → **Cuentas de servicio** → crear `simple-ads` → Claves → crear clave JSON (se descarga).
5. En el administrador de Google Ads → Administrador → **Acceso y seguridad** → agregar el correo
   de la cuenta de servicio con acceso **Estándar**.
6. En Coolify (simple-api), nunca en el chat ni en el repositorio:
   - `GOOGLE_ADS_SERVICE_ACCOUNT_JSON`: el JSON de la clave en base64.
   - `GOOGLE_ADS_MANAGER_ID`: ID del administrador.

### Por cada profesional nuevo (unos minutos, una sola vez)

1. En el administrador → **Cuentas → Crear cuenta**: nombre del profesional, moneda **CLP**,
   zona America/Santiago.
2. En esa cuenta, **Facturación** → agregar el medio de pago de Artestudio.
3. SimpleAdmin → **Publicidad** → aparece el aviso «pagó un anuncio en Google» → pegar el ID → Vincular.
   El anuncio se publica solo.

## Pendientes del dueño

- Portafolio «Simple», cuenta publicitaria, página, Pixel, app y token (sección anterior).
- Con el contador (Artestudio SpA):
  - Cómo declarar en el F29 el IVA de las facturas de Meta (servicio digital del extranjero) para usarlo como crédito fiscal.
  - Qué documento se emite al profesional por cada campaña (boleta o factura afecta: presupuesto + tarifa + 19 % IVA, que es como cobra hoy Simple).
  - Cómo tratar el saldo a favor no gastado (hoy queda como saldo para la próxima campaña, no se reembolsa automáticamente).
- Completar los datos fiscales de Artestudio SpA en Mercado Pago (e-RUT), que es quien recibe los cobros.
- Confirmar el porcentaje de comisión.

## Actualización (etapa 1.1)

- **Tarifa de servicio visible con su porcentaje:** 20 % en plan Gratis (`META_ADS_FEE_PERCENT`) y 10 % en Pro, Pro+ y Negocios pagados (`META_ADS_FEE_PERCENT_PAID`).
- **Sin Meta configurado no se cobra:** el panel muestra «Muy pronto» y la API rechaza crear o pagar campañas.
- **Saldo a favor (`meta_ad_credits`, migración 0221):** un día después de terminar, lo que Meta no gastó vuelve como saldo (con su tarifa proporcional). Si Meta rechaza el anuncio o falla la publicación, vuelve el total. El saldo se descuenta solo en la siguiente campaña; si cubre todo, no pasa por Mercado Pago. Reembolsos en dinero: manuales, a pedido.
- **Correos (solo email):** anuncio aprobado, rechazado, no publicado y resultados finales con «Repetir campaña». El aviso de nueva reserva indica cuando vino de un anuncio.
- **Creación:** servicio puntual (`?servicio=`), oferta opcional 10/15/20 % con cupón automático (`?codigo=`), imagen recortada en cuadrado, vista de publicación e historia, presupuesto recomendado y estimación de alcance de Meta (`delivery_estimate`).
- **SimpleAdmin → Publicidad Meta:** campañas, cobrado vs. gastado, saldo pendiente y alertas.
- **IVA (migración 0222):** el cobro suma 19 % de IVA sobre presupuesto + tarifa (`META_ADS_VAT_PERCENT`). Meta agrega IVA a los anuncios en Chile salvo que la cuenta publicitaria tenga el RUT de una empresa y se confirme que está inscrita en IVA (Configuración de pagos). Recomendado: agregar el RUT de la empresa que factura. Pendiente con el contador: qué documento se emite al profesional.
