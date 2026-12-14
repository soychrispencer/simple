import { IconCheck, IconMinus } from '@tabler/icons-react';
import { AGENDA_PRICING } from '@simple/utils';

type FeatureValue = boolean | string;

type ComparisonItem = {
    name: string;
    description?: string;
    free: FeatureValue;
    pro: FeatureValue;
    business: FeatureValue;
};

type ComparisonCategory = {
    title: string;
    items: ComparisonItem[];
};

const COMPARISON_CATEGORIES: ComparisonCategory[] = [
    {
        title: 'Capacidad y límites',
        items: [
            {
                name: 'Citas nuevas al mes',
                description: 'Citas creadas durante el mes calendario en Chile. Las canceladas también cuentan.',
                free: `Hasta ${AGENDA_PRICING.free.monthlyBookings} al mes`,
                pro: 'Ilimitadas',
                business: 'Ilimitadas',
            },
            {
                name: 'Servicios activos en vitrina',
                description: 'Tipos de atenciones o prestaciones que tus clientes pueden agendar.',
                free: `Hasta ${AGENDA_PRICING.free.activeServices} servicios`,
                pro: 'Ilimitados',
                business: 'Ilimitados',
            },
            {
                name: 'Sucursales o lugares de atención',
                description: 'Consultorios físicos o espacios de trabajo diferenciados.',
                free: `${AGENDA_PRICING.free.activeLocations} ubicación`,
                pro: 'Ilimitadas',
                business: 'Ilimitadas',
            },
            {
                name: 'Base de datos de clientes',
                description: 'Contactos y fichas acumuladas en tu sistema.',
                free: 'Ilimitados',
                pro: 'Ilimitados',
                business: 'Ilimitados',
            },
            {
                name: 'Profesionales y agendas de equipo',
                free: '1 profesional',
                pro: '1 profesional',
                business: '3 incluidos (+$4.990 c/u hasta 20)',
            },
        ],
    },
    {
        title: 'Gestión de agenda y citas',
        items: [
            {
                name: 'Perfil público para agendar',
                description: 'Página propia lista para compartir con tus clientes y recibir citas.',
                free: true,
                pro: true,
                business: true,
            },
            {
                name: 'Diseño de la página pública',
                description: 'En Gratis tienes tu perfil público con el enlace para reservas; en Pro puedes personalizar su portada, estilos y contenido.',
                free: 'Perfil público con reservas',
                pro: 'Portada, estilos, colores y contenido asistido por IA',
                business: 'Incluido en Pro',
            },
            {
                name: 'Agendar cita online 24/7 sin registro',
                description: 'Tus clientes o pacientes eligen una hora sin crear una cuenta.',
                free: true,
                pro: true,
                business: true,
            },
            {
                name: 'Calendario y bloqueo de horarios',
                description: 'Control visual de días, franjas y pausas.',
                free: true,
                pro: true,
                business: true,
            },
            {
                name: 'Ficha de clientes e historial',
                description: 'Notas de atención, contacto y registro de visitas previas.',
                free: true,
                pro: true,
                business: true,
            },
            {
                name: 'Envía tus citas a Google Calendar',
                description: 'Muestra las citas de SimpleAgenda en el calendario que conectaste.',
                free: false,
                pro: true,
                business: true,
            },
            {
                name: 'Alertas sonoras y notificaciones en navegador',
                free: true,
                pro: true,
                business: true,
            },
        ],
    },
    {
        title: 'Comunicación y recordatorios',
        items: [
            {
                name: 'Estado de la cita por correo',
                description: 'Mensaje con los detalles y el estado al reservar, cuando el cliente deja su correo.',
                free: true,
                pro: true,
                business: true,
            },
            {
                name: 'Recordatorios automáticos por email',
                description: 'En todos los planes, se envían 24 horas y 30 minutos antes cuando el cliente dejó su correo.',
                free: true,
                pro: true,
                business: true,
            },
            {
                name: 'Contacto manual por WhatsApp o correo',
                description: 'Abre un mensaje preparado desde la ficha; tú lo revisas y lo envías.',
                free: true,
                pro: true,
                business: true,
            },
            {
                name: 'Envíos automáticos por WhatsApp',
                description: 'Recordatorio automático 24 horas antes con botón de confirmación y respaldo gratis por email y wa.me al completar tu cuota. Recarga opcional +100 por $3.990 + IVA.',
                free: false,
                pro: `${AGENDA_PRICING.pro.monthlyWhatsappReminders} al mes`,
                business: `${AGENDA_PRICING.teamsMonthlyWhatsappReminders} al mes`,
            },
            {
                name: 'Seguimiento automático después de la cita',
                description: 'No disponible actualmente.',
                free: false,
                pro: false,
                business: false,
            },
        ],
    },
    {
        title: 'Cobros y control financiero',
        items: [
            {
                name: 'Instrucciones para pagar',
                description: 'Comparte los datos de transferencia o tu enlace de pago para que el cliente pueda completar su anticipo.',
                free: true,
                pro: true,
                business: true,
            },
            {
                name: 'Conexión con Mercado Pago',
                description: 'Conecta tu cuenta de Mercado Pago para cobrar al agendar.',
                free: false,
                pro: true,
                business: true,
            },
            {
                name: 'Comisión por cita de SimpleAgenda',
                description: 'SimpleAgenda no cobra comisión por cita. Mercado Pago u otro proveedor puede aplicar sus propias tarifas.',
                free: '0% de comisión de SimpleAgenda',
                pro: '0% de comisión de SimpleAgenda',
                business: '0% de comisión de SimpleAgenda',
            },
            {
                name: 'Módulo de finanzas e ingresos',
                description: 'Ingresos brutos, cobros pendientes y pagos recibidos.',
                free: false,
                pro: true,
                business: true,
            },
            {
                name: 'Packs de sesiones y promociones',
                description: 'Descuentos por paquetes o promociones temporales.',
                free: false,
                pro: true,
                business: true,
            },
        ],
    },
    {
        title: 'Crecimiento y reputación',
        items: [
            {
                name: 'Publicidad en Instagram, Facebook y Google',
                description: 'Creas tu anuncio desde el panel. La inversión se paga aparte, por campaña.',
                free: 'Tarifa estándar',
                pro: 'Tarifa reducida',
                business: 'Tarifa reducida',
            },
            {
                name: 'Estadísticas y analítica de citas',
                description: 'Evolución mensual, días más solicitados y rendimiento.',
                free: false,
                pro: true,
                business: true,
            },
            {
                name: 'Encuestas de satisfacción (NPS)',
                description: 'Recolección de feedback después de cada atención.',
                free: false,
                pro: true,
                business: true,
            },
            {
                name: 'Programa de referidos para clientes',
                description: 'Incentiva a tus clientes actuales a recomendarte.',
                free: false,
                pro: true,
                business: true,
            },
            {
                name: 'Clientes inactivos y reactivación',
                description: 'Filtra por última atención (30, 60 o 90 días) y prepara mensajes individuales. Tú los envías.',
                free: false,
                pro: true,
                business: true,
            },
        ],
    },
    {
        title: 'Condiciones y soporte',
        items: [
            {
                name: 'Tarjeta de crédito al registrarse',
                free: 'No requerida',
                pro: 'No requerida',
                business: 'No requerida',
            },
            {
                name: 'Prueba del plan Pro (una vez por espacio)',
                description: 'Actívala desde tu panel cuando estés listo. No inicia con el registro ni pide tarjeta.',
                free: `${AGENDA_PRICING.trialDays} días, cuando quieras`,
                pro: 'Prueba previa opcional',
                business: 'Incluye una prueba previa de Pro',
            },
            {
                name: 'Permanencia o cláusulas mínimas',
                free: 'Sin contrato',
                pro: 'Cancela cuando quieras',
                business: 'Cancela cuando quieras',
            },
            {
                name: 'Soporte',
                free: 'Recursos de ayuda',
                pro: 'Recursos de ayuda',
                business: 'Recursos de ayuda',
            },
        ],
    },
];

function RenderValue({ value }: { value: FeatureValue }) {
    if (typeof value === 'boolean') {
        return value ? (
            <span className="inline-flex size-6 items-center justify-center rounded-full bg-[var(--agenda-lime)] text-[var(--agenda-green)]" aria-label="Incluido">
                <IconCheck size={16} stroke={2.5} />
            </span>
        ) : (
            <span className="inline-flex size-6 items-center justify-center rounded-full text-[var(--fg-muted)]" aria-label="No incluido">
                <IconMinus size={16} stroke={1.5} />
            </span>
        );
    }

    const isSubtle = value.includes('Próximamente') || value.startsWith('Se confirma') || value.startsWith('Se define');
    const isHighlight = value === 'Ilimitadas' || value === 'Ilimitados' || value === '0% de comisión de SimpleAgenda';

    return (
        <span
            className={`text-xs font-medium ${
                isHighlight
                    ? 'agenda-comparison-highlight font-semibold'
                    : isSubtle
                        ? 'text-[var(--fg-muted)] italic'
                        : 'text-[var(--fg-secondary)]'
            }`}
        >
            {value}
        </span>
    );
}

export function PlanComparisonTable() {
    return (
        <>
            <p className="mb-3 text-xs text-[var(--fg-muted)] sm:hidden">Desliza horizontalmente para comparar los tres planes.</p>
            <div className="agenda-comparison-table min-w-0 overflow-x-auto overscroll-x-contain rounded-[var(--agenda-radius-control)] border border-[var(--border)]">
                <table className="w-full min-w-[740px] table-fixed text-left" aria-label="Comparación de funciones de los planes">
                    <thead>
                        <tr className="bg-[var(--bg-subtle)] text-sm">
                            <th scope="col" className="w-[29%] px-4 py-3">Función</th>
                            <th scope="col" className="w-[23.67%] px-2 py-3 text-center">Gratis</th>
                            <th scope="col" className="agenda-comparison-highlight w-[23.67%] bg-[var(--agenda-tint)] px-2 py-3 text-center">Pro</th>
                            <th scope="col" className="w-[23.66%] px-2 py-3 text-center">Negocios</th>
                        </tr>
                    </thead>
                    {COMPARISON_CATEGORIES.map((category) => (
                        <tbody key={category.title}>
                            <tr>
                                <th colSpan={4} scope="rowgroup" className="agenda-comparison-highlight border-t border-[var(--border)] bg-[var(--bg-subtle)] px-4 py-2.5 text-xs font-bold">
                                    {category.title}
                                </th>
                            </tr>
                            {category.items.map((item) => (
                                <tr key={item.name} className="border-t border-[var(--border)]">
                                    <th scope="row" className="break-words px-4 py-3 text-xs font-semibold sm:text-sm">
                                        {item.name}
                                        {item.description && (
                                            <span className="mt-1 block text-[0.6875rem] font-normal leading-snug text-[var(--fg-muted)]">{item.description}</span>
                                        )}
                                    </th>
                                    <td className="break-words px-2 py-3 text-center align-middle"><RenderValue value={item.free} /></td>
                                    <td className="break-words bg-[var(--agenda-tint)] px-2 py-3 text-center align-middle"><RenderValue value={item.pro} /></td>
                                    <td className="break-words px-2 py-3 text-center align-middle"><RenderValue value={item.business} /></td>
                                </tr>
                            ))}
                        </tbody>
                    ))}
                </table>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[var(--fg-muted)]">
                Los precios se muestran antes de IVA. El proveedor de pago puede cobrar tarifas propias, que se informan antes de pagar.
            </p>
        </>
    );
}
