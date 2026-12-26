'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { IconListDetails, IconMapPin, IconReceipt2, IconWorld, type Icon } from '@tabler/icons-react';
import { SimpleTaskList } from '@simple/ui/layout';
import { PanelFiguresCard, PanelHome, PanelHomeMain, PanelHomeSide, PanelPageFrame, PanelSignalCard, PanelStart } from '@simple/ui/panel';
import { useNowBoard, type RestoTodo } from '@/components/home/now-board';
import { DayCard } from '@/components/home/day-card';
import { MonthCard } from '@/components/home/month-card';
import { useResto } from '@/components/resto-context';
import { settingsHref } from '@/lib/navigation';
import { restoCatalogApi, restoTillApi, type RestoLocation } from '@/lib/resto-api';

type Step = { icon: Icon; title: string; detail: string; href: string; action: string; done: boolean };
type MenuCounts = { total: number; sellable: number };

function todayLabel(timezone: string): string {
    const label = new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: timezone }).format(new Date());
    return label.charAt(0).toUpperCase() + label.slice(1);
}

/** Inicio del panel: lo primero que espera a alguien, lo demás en orden y cómo va el local. */
export default function PanelHomePage() {
    const { activeLocation } = useResto();
    return activeLocation ? <RestoHome key={activeLocation.id} location={activeLocation} /> : null;
}

function RestoHome({ location }: { location: RestoLocation }) {
    const { can } = useResto();
    const { flags, id: locationId } = location;
    const catalogEnabled = Boolean(flags.catalog);
    const board = useNowBoard({ location, canCharge: can('payments:capture'), worksStock: can('stock:write') });
    /** Datos reales de la carta en este local; null mientras carga o si la carta no está activa. */
    const [menuCounts, setMenuCounts] = useState<MenuCounts | null>(null);

    const tillEnabled = Boolean(flags.settlement && flags.ordering);
    const [hasSold, setHasSold] = useState<boolean | null>(null);
    const seesSales = tillEnabled && can('sales:read');
    useEffect(() => {
        if (!tillEnabled) return;
        let cancelled = false;
        void Promise.all([restoTillApi.till(locationId), restoTillApi.closedShifts(locationId)]).then(([till, closed]) => {
            if (cancelled || !till.ok) return;
            // Sin permiso para ver el historial basta con el turno actual.
            setHasSold((till.data.shift?.paymentCount ?? 0) > 0 || (closed.ok && closed.data.some((item) => item.paymentCount > 0)));
        });
        return () => {
            cancelled = true;
        };
    }, [locationId, tillEnabled]);

    useEffect(() => {
        if (!catalogEnabled) return;
        let cancelled = false;
        void restoCatalogApi.get(locationId).then((result) => {
            if (!cancelled && result.ok) {
                setMenuCounts({
                    total: result.data.products.length,
                    sellable: result.data.products.filter((product) => product.sellable).length,
                });
            }
        });
        return () => {
            cancelled = true;
        };
    }, [catalogEnabled, locationId]);

    const publicMenuAvailable = Boolean(flags.public_menu && catalogEnabled);
    const publicMenuOn = publicMenuAvailable && location.settings.publicMenu;

    // La puesta en marcha sale solo de datos reales del local.
    const steps: Step[] = [
        { icon: IconMapPin, title: 'Agrega dirección y teléfono', detail: 'Aparecen en tu menú público para que te encuentren', href: settingsHref('datos'), action: 'Completar datos', done: Boolean(location.addressLine && location.phone) },
        ...(catalogEnabled ? [{
            icon: IconListDetails,
            title: 'Arma tu carta',
            detail: menuCounts?.total ? 'Ningún producto está a la venta: revisa borradores y agotados' : 'Productos con precio, foto y opciones',
            href: '/panel/menu',
            action: menuCounts?.total ? 'Revisar carta' : 'Agregar productos',
            done: Boolean(menuCounts?.sellable),
        }] : []),
        ...(publicMenuAvailable ? [{ icon: IconWorld, title: 'Publica tu menú', detail: 'Una página con tu carta para compartir o imprimir en un QR', href: settingsHref('menu-publico'), action: 'Publicar menú', done: publicMenuOn }] : []),
        ...(tillEnabled ? [{ icon: IconReceipt2, title: 'Haz tu primera venta', detail: 'Abre la caja y cobra una cuenta del salón', href: '/panel/caja', action: 'Ir a la caja', done: hasSold === true }] : []),
    ];
    const knowsSetup = can('location:manage') && (!catalogEnabled || menuCounts !== null) && (!tillEnabled || hasSold !== null);
    const nextStep = knowsSetup ? steps.find((step) => !step.done) : undefined;
    const progress = `Puesta en marcha, ${steps.filter((step) => step.done).length} de ${steps.length}`;

    // Primero lo que espera a alguien; preparar el local va después.
    // Con la carta vacía no hay qué cobrar: abrir la caja espera a que el local esté listo.
    const settingUp = Boolean(nextStep) && catalogEnabled && !menuCounts?.sellable && hasSold !== true;
    const todos: RestoTodo[] = (board?.todos ?? []).filter((todo) => !settingUp || todo.href !== '/panel/caja');
    const waiting = todos.length;
    const [first, ...rest] = todos;
    const others = [...rest.slice(0, 5), ...(first && nextStep && !settingUp ? [{ icon: nextStep.icon, title: nextStep.title, detail: progress, href: nextStep.href, action: 'Hacerlo' }] : [])];
    const title = waiting > 0
        ? waiting === 1 ? 'Tienes 1 pendiente' : `Tienes ${waiting} pendientes`
        : nextStep ? 'Deja listo tu local' : 'Todo al día';

    const alsoLinks = [
        ...(flags.ordering ? [{ href: '/panel/mesas', title: 'Ordenar tus mesas', detail: 'El salón y el código de cada mesa' }] : []),
        ...(flags.team ? [{ href: '/panel/equipo', title: 'Sumar a tu equipo', detail: 'Garzones, cocina y caja' }] : []),
        { href: settingsHref('datos'), title: 'Horario y datos', detail: location.name },
    ];

    return (
        <PanelPageFrame>
            <PanelHome title={title} description={todayLabel(location.timezone)}>
                <PanelHomeMain>
                    {first ? (
                        <PanelSignalCard text title="Lo primero" value={first.title} detail={first.detail} action={{ href: first.href, label: first.action }} />
                    ) : settingUp ? null : nextStep ? (
                        <PanelSignalCard text title={progress} value={nextStep.title} detail={nextStep.detail} action={{ href: nextStep.href, label: nextStep.action }} />
                    ) : board ? (
                        <PanelSignalCard text title="Ahora" value="Nada por atender" detail="Aquí aparece lo que necesite a alguien" action={{ href: '/panel/pedidos', label: 'Ver pedidos' }} />
                    ) : null}
                    {settingUp ? <PanelStart title="Para empezar a vender" steps={steps} signal={!first} /> : null}
                    <SimpleTaskList LinkComponent={Link} title="Pendientes" tasks={others} />
                    {seesSales && !settingUp ? <DayCard location={location} /> : null}
                </PanelHomeMain>

                <PanelHomeSide>
                    {seesSales && !settingUp ? <MonthCard location={location} /> : null}
                    {board && !settingUp ? (
                        <PanelFiguresCard
                            title="Tu local ahora"
                            figures={board.figures}
                            links={publicMenuOn ? [{ href: `/${location.slug}`, title: 'Ver mi menú público', detail: location.name }] : []}
                        />
                    ) : settingUp && alsoLinks.length > 0 ? (
                        <PanelFiguresCard title="También puedes" figures={[]} links={alsoLinks} />
                    ) : null}
                </PanelHomeSide>
            </PanelHome>
        </PanelPageFrame>
    );
}
