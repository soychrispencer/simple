'use client';

import { useEffect, useState } from 'react';
import { fetchAccountWorkspace, fetchMyPanelListings, type AccountWorkspaceState, type PanelListing } from '@simple/utils';
import { MarketplacePanelHome } from '@simple/ui/marketplace';

/** Lo que se puede buscar, para quien también compra o arrienda. */
const EXPLORE = [
    { href: '/ventas', title: 'Comprar', detail: 'Casas, departamentos y terrenos' },
    { href: '/arriendos', title: 'Arrendar', detail: 'Encuentra dónde vivir' },
    { href: '/proyectos', title: 'Proyectos nuevos', detail: 'En verde, en blanco y entrega inmediata' },
    { href: '/simulador-hipotecario', title: 'Calcular un crédito', detail: 'Cuánto pagarías al mes' },
];

export default function PanelHomePage() {
    const [items, setItems] = useState<PanelListing[]>([]);
    const [loading, setLoading] = useState(true);
    const [state, setState] = useState<AccountWorkspaceState | null>(null);

    useEffect(() => {
        void Promise.all([
            fetchMyPanelListings('propiedades').then((result) => setItems(result.items)),
            fetchAccountWorkspace('propiedades').then(setState).catch(() => undefined),
        ]).finally(() => setLoading(false));
    }, []);

    const workspace = state?.workspace;
    const isCompany = workspace?.accountKind === 'company';
    const agent = state?.memberRole === 'agent';
    const trade = workspace?.operatorSubtype;
    const action = trade === 'developer'
        ? { href: '/panel/publicar?op=project', label: 'Publicar un proyecto' }
        : trade === 'appraiser'
            ? { href: '/panel/mi-negocio', label: 'Completar mi perfil' }
            : { href: '/panel/publicar', label: 'Publicar una propiedad' };
    const start = trade === 'developer'
        ? { title: 'Publica tu primer proyecto', value: 'Presenta tu proyecto', detail: 'Sube las fotos y recibe interesados aquí' }
        : trade === 'appraiser'
            ? { title: 'Preséntate', value: 'Muestra tu experiencia', detail: 'Tu especialidad y cómo contactarte' }
            : isCompany || agent
                ? { title: 'Publica tu primera propiedad', value: 'Empieza por una propiedad', detail: 'Sube las fotos, pon el precio y recibe mensajes aquí' }
                : { title: '¿Buscas o publicas?', value: 'Vende o arrienda tu propiedad', detail: 'Sube las fotos, pon el precio y recibe mensajes aquí' };

    return (
        <div className="container-app panel-page py-4 lg:pt-0 lg:pb-8">
            <MarketplacePanelHome
                vertical="propiedades"
                items={items}
                loading={loading}
                action={action}
                start={start}
                explore={isCompany || agent ? undefined : EXPLORE}
                agent={agent}
                showTeam={isCompany && Boolean(state?.canManage)}
            />
        </div>
    );
}
