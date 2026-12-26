import { IconClock, IconId, IconListDetails, IconWorld, type Icon } from '@tabler/icons-react';
import type { SimpleTask } from '@simple/ui/layout';
import type { BusinessSetupStep } from '@simple/ui/panel';

const STEP_ICON: Record<string, Icon> = { servicios: IconListDetails, horarios: IconClock, perfil: IconId, publicar: IconWorld };

const STEP_ACTION: Record<string, string> = { servicios: 'Crear un servicio', horarios: 'Definir mi horario', perfil: 'Completar mis datos', publicar: 'Publicar mi página' };

/** Lo que falta para atender, como la lista de tareas del inicio. */
export function setupTasks(steps: BusinessSetupStep[]): SimpleTask[] {
    return steps.map((step) => ({
        icon: STEP_ICON[step.id] ?? IconWorld,
        title: step.label,
        detail: step.description ?? '',
        href: step.href,
        action: STEP_ACTION[step.id],
        done: step.complete,
    }));
}
