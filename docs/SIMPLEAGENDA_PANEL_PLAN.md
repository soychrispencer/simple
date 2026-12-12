# SimpleAgenda — Reordenamiento del panel

Estado: **etapas 1, 2, 3, 4a, 4b y 4c desplegadas** (3a y 3b: 2026-12-06, migraciones 0203 y 0204; 4a: 2026-12-06, migración 0205 — Cobros en «Por cobrar · Pagados · Cómo te pagan», seña al reservar con regla de inasistencia, comprobante para reembolso con RUT). **Etapa 4b desplegada** (2026-12-06) (Configuración › Avisos: recordatorios 24 h y 30 min por separado, encuesta automática después de la cita, mensajes automáticos de cumpleaños, sin volver y pack por terminar con baja por enlace; migración 0206). **Etapa 4c desplegada** (2026-12-06): boleta de honorarios v1 en Cobros › Pagados (datos para copiar al SII, retención del año, marcar como emitida con folio; migración 0207) y descargar o borrar los datos de un cliente desde su ficha (citas y pagos quedan sin nombre para las cuentas). **Etapa 5a desplegada** (2026-12-06): meta del mes en Inicio › Tu mes (ingresos con Pro o citas con cualquier plan, avance con lo cobrado y lo agendado) y resumen semanal por correo al profesional los lunes en la mañana, que se apaga en Configuración › Avisos de citas (migración 0210). **Etapa 5b lista en local, sin desplegar** (2026-12-06): base común en packages/ui para todas las verticales — «Deshacer» de 6 s en vez de «¿Estás seguro?» (confirmar, asistió o no asistió, transferencia recibida, reseñas, cobros, bloqueos, lista de espera, bonos, consultorios, asistentes, recomendaciones y catálogo; cancelar citas o sesiones sigue pidiendo confirmación), tarjeta para instalar la app en Inicio y ayudas «?» junto a la ventana de reserva, el aviso de cancelación, la regla de inasistencia y bruto/líquido de la boleta. SimpleFans y SimpleTickets quedan fuera hasta que terminen sus sesiones. **Etapa 5c lista en local, sin desplegar** (2026-12-06): Mi página con preguntas frecuentes propias (Pro), mostrar u ocultar y ordenar bloques arrastrando, imagen propia al compartir (Pro) y aparecer o no en el directorio de SimpleAgenda (migración 0213); medición de uso del panel en agenda, autos, propiedades y serenatas con su tablero en SimpleAdmin › Uso del panel (migración 0214); membresías — sesiones al mes que se renuevan solas y dejan el cobro del mes en «Por cobrar» (migración 0215); Mi cuenta › Tus plataformas y Ayuda en agenda, autos y propiedades; Equipo en Configuración › Tu negocio.

Principio: el panel tiene dos modos — **atender** (día a día) y **armar mi negocio**. Cada cosa vive en un solo lugar, con nombres simples, y el mismo esqueleto sirve para todas las verticales Simple.

---

## 1. Menú

Decidido 2026-12-05: el primer grupo va **sin título**; "Negocio" sigue el orden en que se arma (qué ofreces → cuándo y dónde → cómo te ven) y cada entrada muestra un punto mientras tenga un paso pendiente de la guía; Configuración queda aparte al final.

| Grupo | Entrada | Reemplaza a |
|---|---|---|
| (sin título) | **Inicio** | Hoy |
| | **Agenda** | Agenda |
| | **Clientes / Pacientes / Alumnos** (según rubro) | Clientes + Reactivar + registro de referidos de clientes |
| | **Mensajes** | Mensajes |
| | **Cobros** | Finanzas + configuración de cobros |
| Negocio | **Servicios** | Servicios, packs y promociones |
| | **Disponibilidad** | Horarios · Dónde atiendes · Reglas de reserva |
| | **Mi página** | Perfil + Página web + publicar reseñas |
| (línea) | **Configuración** | Una sola puerta: **Tu negocio** (General · Avisos · Integraciones · Plan y facturación) y **Tu cuenta** (Perfil · Seguridad · Notificaciones · Preferencias · Invita y gana) |
| Abajo (tu foto) | atajo a Configuración › Tu cuenta | Mi cuenta (rutas /panel/mi-cuenta sin cambios) |

- Se elimina **Crecimiento**: Estadísticas → Inicio; Reactivar → filtro en Clientes; Promociones → Servicios; Invitar colegas → Mi cuenta.
- **Publicidad / Boost** se oculta hasta que funcione.
- Celular: Inicio · Agenda · **+ Nueva cita** · Clientes · **Más**.

## 2. Secciones

### Inicio
1. Guía "Pon en marcha tu agenda" (5 pasos; reemplaza las tres listas de pendientes actuales).
2. **Requiere tu atención**: citas por confirmar, transferencias por revisar, mensajes sin responder, reseñas por publicar — con acción ahí mismo.
3. **Tu día**: línea de tiempo con videollamada, asistió/no asistió, cobrar.
4. **Tu mes** + enlace a Estadísticas (NPS, servicios, ingresos 12 meses, de dónde vienen los clientes).
5. Uso del plan Gratis en una línea.
6. *Nuevo:* meta del mes opcional; resumen semanal por correo.

### Agenda
- Tocar un espacio vacío: **Nueva cita** o **Bloquear horario**; bloqueos y eventos de Google en gris.
- Nueva cita en 3 pasos (cliente —se crea ahí—, servicio, fecha y hora); el resto en "Más opciones".
- Detalle: estado + Confirmar, Reprogramar, Cancelar, Asistió/No asistió, Cobrar. La nota de sesión se guarda en la ficha.
- Encuesta automática tras cita completada; manual en "Más acciones".
- Botón Calendarios → Configuración › Integraciones (se elimina la página aparte).
- *Nuevo:* **lista de espera**; **certificado / comprobante de atención** en PDF.

### Clientes / Pacientes
- Crear: nombre, teléfono (= WhatsApp) y correo; el resto en "Más datos".
- Campos según rubro (salud: RUT, previsión Fonasa/Isapre, contacto de emergencia).
- Filtros rápidos: Todos · Con próxima cita · Sin volver +60 días (reemplaza Reactivar, con "Escribirles") · Con pago pendiente · Con pack activo · Etiquetas.
- Ficha en 4 pestañas: Resumen · Historial (absorbe Sesiones) · Ficha clínica / Notas · Datos.
- "¿Cómo llegó?" como lista (reemplaza el registro de referidos de clientes).
- Importar desde CSV o contactos de Google.
- *Nuevo:* **plantillas de notas de sesión por rubro**; **consentimiento informado firmado en línea**; **registro de accesos a la ficha**; **exportar / borrar datos de un cliente**; **mensajes automáticos por segmento** (cumpleaños, sin volver, fin de pack).

### Mensajes
- Respuestas rápidas; conversación enlazada con la ficha; botón "Escribir" único (WhatsApp, correo o chat).
- WhatsApp dentro del panel cuando se apruebe la conexión (no activar sin OK).

### Cobros
- Pestañas: **Por cobrar** (incluye transferencias por confirmar) · **Pagados** · **Cómo te pagan** (transferencia, Mercado Pago, link de pago, pago anticipado, boleta para reembolso).
- Gratis: marcar pagado/pendiente y lista básica. Pro: recordatorios, reportes, exportar, Mercado Pago.
- *Nuevo:* **seña al reservar** con regla de inasistencia; **boleta lista para reembolso de Isapre**; **boleta de honorarios** (primero datos listos para el SII, después integración).

### Mi página
- Editor a la izquierda, **vista previa en vivo** a la derecha. Pestañas:
  1. **Contenido** (bloques en orden de la página, mostrar/ocultar y arrastrar): Portada · Sobre mí · Trayectoria y convenios · Servicios destacados · Fotos · Reseñas · Preguntas frecuentes · Contacto y redes · Ubicación y modalidad (solo lectura).
  2. **Diseño**: estilo, color, tema.
  3. **Compartir**: link, QR, dominio propio, Google (título y descripción), imagen al compartir, directorio Simple, publicidad (cuando exista).
- Un solo **Publicar cambios**; borrador automático y aviso "Tienes cambios sin publicar".
- IA como botón junto a cada texto + "Armar mi página con IA" la primera vez.
- Rubro y tipo de cuenta salen a Configuración › General.
- Gratis: bloques básicos; lo Pro con candado.
- *Nuevo:* **insertar la reserva en otras webs** y link para Instagram; **pedir reseña en Google**; *más adelante:* artículos/blog; bloque de contenido con SimpleFans.
- *Etapa 2 (hecho):* editor único en /panel/mi-pagina con borrador automático (incluye nombre y foto), Publicar/Descartar, vista previa en vivo celular/computador, IA por campo, reseñas dentro de Contenido, insertar reserva (/{perfil}/reservar), link de Instagram, link y QR de reseña en Google (invitación al dar 5 estrellas en la encuesta), Ocultar mi página. *Quedó pendiente:* preguntas frecuentes, mostrar/ocultar y arrastrar bloques (hoy: control de orden de secciones), imagen al compartir y directorio Simple.

### Servicios
- Pestañas: Servicios · Packs · Promociones.
- Al crear, elegir tipo: cita individual o sesión grupal / taller.
- Formulario corto (nombre, duración, precio, modalidad) + "Opciones" (imagen, color, preguntas previas, pago anticipado, descanso después, consentimiento requerido).
- Vista "Así se ve en tu página".
- *Nuevo:* **membresías mensuales**.

### Disponibilidad (en Negocio)
1. **Horarios**: semana tipo, bloqueos y vacaciones, tiempo entre citas.
2. **Dónde atiendes**: online/presencial, consultas y direcciones, comuna, *nuevo:* **videollamada automática (Google Meet)**.
3. **Reglas de reserva**: confirmación, anticipación mínima y máxima, cancelación, citas recurrentes, políticas.

### Configuración (una sola puerta; la foto es un atajo a «Tu cuenta»)
**Tu negocio** — lo de este negocio en SimpleAgenda:
1. **General**: rubro (define clientes/pacientes/alumnos), tipo de cuenta, nombre del equipo, **exportar todo el negocio**.
2. **Avisos de citas**: recordatorios a clientes, encuesta, pedir reseña en Google, avisos para ti (sonido, navegador, correo).
3. **Integraciones**: Google Calendar, Mercado Pago (se conecta en Cobros › Cómo te pagan), WhatsApp; *más adelante:* Reservar con Google.
4. **Plan y facturación**: va en negocio porque el plan es de SimpleAgenda para este negocio (en un centro lo paga el centro, no la persona) y los datos de boleta/factura son del negocio. Tu cuenta es la misma en todas las plataformas Simple; cada plataforma tiene su plan.
5. **Equipo** (5c): profesionales del centro con agenda propia, invitaciones, recepción por profesional y resumen del mes. *Más adelante:* boxes y comisiones.

**Tu cuenta** — la persona, igual en todas las plataformas Simple (rutas `/panel/mi-cuenta/...`):
- Datos personales · Seguridad · Notificaciones (de la cuenta) · Preferencias (tema) · Invita y gana.
- "Ubicación personal" oculta en Agenda (se mantiene en verticales de avisos).
- **Tus plataformas** (5c): en qué plataformas Simple estás y con qué plan, con enlace para activar las demás. **Ayuda** (5c): WhatsApp y correo. En SimpleSerenatas falta sumarlas a su Mi cuenta propia.

## 3. Ecosistema
- Mismo esqueleto en todas las verticales: Inicio · Operación · Clientes · Mensajes · Cobros · Mi página · Catálogo · Configuración · Mi cuenta. Se construye en `packages/ui`.
- Mi cuenta, bandeja de Mensajes y campana: compartidas.
- Mercado Pago: se conecta una vez por cuenta.
- Directorio Simple y publicidad: en Mi página › Compartir.
- No se comparten fichas de clientes entre verticales.

## 4. Base de plataforma
- Buscador rápido (Ctrl+K / lupa).
- Deshacer en vez de "¿Estás seguro?" en acciones comunes.
- Invitar a instalar la app en el celular (push ya existe).
- Ayuda contextual junto a los ajustes confusos.
- Medición de uso del panel.
- Todo en componentes compartidos.

## 5. Etapas

| Etapa | Contenido |
|---|---|
| **1. Orden y nombres** | Menú nuevo; separar Mi negocio en Servicios y Configuración; eliminar Crecimiento y Publicidad; Mi cuenta desde la foto y "Más" en el celular; una sola guía de pendientes; **exportar datos**; **buscador rápido** |
| **2. Mi página** | Editor único con vista previa; Publicar cambios; reseñas dentro; IA por campo; **insertar la reserva en otras webs**; **pedir reseña en Google** |
| **3. Día a día** | Inicio con tareas; bloquear desde la agenda; nueva cita corta; Clientes con filtros, ficha de 4 pestañas y "¿Cómo llegó?"; **lista de espera**; **videollamada automática**; **plantillas de notas**; **consentimiento informado**; **registro de accesos**; **certificado de atención** |
| **4. Cobros y avisos** | Cobros con "Cómo te pagan"; encuesta automática; Integraciones en un lugar; **seña al reservar**; **boleta para reembolso**; **boleta de honorarios v1**; **mensajes automáticos por segmento** |
| **5. Más adelante** | ~~Meta del mes y resumen semanal~~ (5a); ~~deshacer, ayuda e instalación de app en todo el ecosistema~~ (5b); ~~membresías; equipo en el menú; Tus plataformas y Ayuda; preguntas frecuentes, bloques e imagen al compartir; directorio; uso del panel~~ (5c); boxes y comisiones; Reservar con Google (requiere ser socio de Google); bonos Fonasa (requiere convenio e integración con Fonasa/I-Med); blog; bloque SimpleFans |

## 6. Decisiones (resueltas 2026-12-05)
1. **Mi cuenta** sale del menú y se abre desde la foto; en el celular, "Más" ocupa su lugar.
2. **Gratis** puede marcar citas como pagadas/pendientes y ver una lista básica de cobros. Recordatorios, reportes, exportar y Mercado Pago siguen siendo Pro.
3. **Mi página**: todo pasa a borrador y un solo "Publicar cambios", incluido nombre y foto.
4. **Ecosistema**: el mismo esqueleto se aplica en todas las verticales desde la etapa 1. Cada vertical adapta los nombres de su operación (Agenda, Pedidos, Solicitudes, Publicaciones) y oculta lo que no usa; Mi cuenta, Mensajes y la campana se comparten.
