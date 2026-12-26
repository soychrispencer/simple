'use client';

import { useEffect, useState } from 'react';
import { fetchAccountWorkspace, fetchMyPanelListings, type AccountWorkspaceState, type PanelListing } from '@simple/utils';
import { MarketplacePanelHome } from '@simple/ui/marketplace';

/** Lo que se puede buscar, para quien también compra. */
const EXPLORE = [
    { href: '/ventas', title: 'Comprar un vehículo', detail: 'Autos, motos y más' },
    { href: '/arriendos', title: 'Arrendar', detail: 'Por día o por más tiempo' },
    { href: '/subastas', title: 'Subastas', detail: 'Haz tu oferta' },
    { href: '/simulador-credito-automotriz', title: 'Calcular un crédito', detail: 'Cuánto pagarías al mes' },
];

export default function PanelHomePage() {
    const [items, setItems] = useState<PanelListing[]>([]);
    const [loading, setLoading] = useState(true);
    const [state, setState] = useState<AccountWorkspaceState | null>(null);

    useEffect(() => {
        void Promise.all([
            fetchMyPanelListings('autos').then((result) => setItems(result.items)),
            fetchAccountWorkspace('autos').then(setState).catch(() => undefined),
        ]).finally(() => setLoading(false));
    }, []);

    const workspace = state?.workspace;
    const isCompany = workspace?.accountKind === 'company';
    const agent = state?.memberRole === 'agent';
    const start = {
        title: isCompany || agent ? 'Publica tu primer vehículo' : '¿Compras o vendes?',
        value: isCompany || agent ? 'Empieza por un vehículo' : 'Vende tu vehículo',
        detail: 'Sube las fotos, pon el precio y recibe mensajes aquí',
    };

    return (
        <div className="container-app panel-page py-4 lg:pt-0 lg:pb-8">
            <MarketplacePanelHome
                vertical="autos"
                items={items}
                loading={loading}
                action={{ href: '/panel/publicar', label: 'Publicar un vehículo' }}
                start={start}
                explore={isCompany || agent ? undefined : EXPLORE}
                agent={agent}
                showTeam={isCompany && Boolean(state?.canManage)}
            />
        </div>
    );
}
