# Modelo de Negocio — SimpleTickets

> **Nota importante:** Los precios, planes y límites aquí documentados constituyen **hipótesis comerciales propuestas**, pendientes de validación con organizadores reales (entrevistas iniciales a productores de música independiente) y parametrizables desde configuración en el sistema.

## 1. Filosofía comercial

SimpleTickets monetiza mediante acceso a herramientas SaaS (suscripción o licencia por evento), **nunca reteniendo un porcentaje sobre el precio de la entrada vendida**.

- **Promesa:** `0%` comisión de plataforma SimpleTickets.
- **Costo de pasarela:** Asumido por el organizador según su contrato directo con la pasarela (p. ej. Mercado Pago, y en futuras fases Flow/Transbank si se habilitan).

## 2. Estructura de planes propuesta (parametrizable)

| Plan | Precio propuesto (hipótesis) | Público objetivo | Alcance funcional previsto |
|---|---|---|---|
| **Free** | `$0` | Primer evento y validación | 1 evento activo, página pública, tipos de entrada básicos, tickets QR, panel básico (límites configurables en DB) |
| **Evento** | `$9.990` por evento | Bandas / organizadores ocasionales | Licencia individual por evento activo, QR + validación, reportes del evento, exportación de asistentes, promociones básicas |
| **Pro** | `$19.990/mes` | Organizadores recurrentes | Eventos recurrentes y simultáneos, múltiples tipos de entrada, cupones, colaboradores básicos, estadísticas, comunicación |
| **Productora** | `$39.990/mes` | Productoras y recintos | Múltiples eventos y marcas organizadoras, equipo y permisos granulares, múltiples puertas de acceso, reportes consolidados, promotores, soporte prioritario |

> **Regla de implementación:** Ningún límite de evento, puerta o colaborador se codifica de forma rígida (`if/else` dispersos). Todo entitlement se lee de `ticket_plan_configs` y del contexto de suscripción/licencia del espacio.

## 3. Oferta de lanzamiento y validación

- Durante la fase de validación piloto (Fase 1), la operación se centra en completar el ciclo comercial con primeros usuarios de diseño sin fricción de cobro de licencia inicial, separando completamente la futura facturación SaaS de Simple (`payment_orders`) de las ventas de entradas de cada organizador.

## 4. Servicios adicionales futuros (fuera de MVP)

- Dominio personalizado para productoras.
- Mapas de recintos y asientos numerados.
- Email marketing / SMS / WhatsApp masivo (sujeto a consentimientos Ley 21.719).
- API pública para productoras e integraciones externas.
