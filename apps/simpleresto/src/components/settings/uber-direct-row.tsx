'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { IconArrowRight } from '@tabler/icons-react';
import { SettingsRow, SettingsSection } from '@/components/ui/settings-section';
import { restoDeliveryApi, type RestoDeliveryConnection } from '@/lib/resto-api';

/** Estado de Uber Direct en Ajustes; la conexión se administra en Delivery. */
export function UberDirectRow({ locationId }: { locationId: string }) {
    const [connection, setConnection] = useState<RestoDeliveryConnection | null>(null);
    useEffect(() => {
        let cancelled = false;
        void restoDeliveryApi.connection(locationId).then((result) => {
            if (!cancelled && result.ok) setConnection(result.data);
        });
        return () => {
            cancelled = true;
        };
    }, [locationId]);

    const connected = connection?.connected ?? false;
    return (
        <SettingsSection id="uber-direct" title="Delivery con Uber Direct" description="Envía pedidos con repartidores de Uber usando la cuenta de tu negocio.">
            <SettingsRow
                title="Uber Direct"
                description={!connection ? 'Consultando el estado…' : connected ? 'Tu cuenta está conectada. Se usa en todos tus locales.' : 'Conecta tu cuenta para recibir pedidos a domicilio.'}
                badge={connection ? <span className="rp-status" data-tone={connected ? (connection.testMode ? 'warning' : 'success') : undefined}>{!connected ? 'Sin conectar' : connection.testMode ? 'Modo de prueba' : 'Conectado'}</span> : null}
                control={<Link href="/panel/delivery" className="rp-ghost-link">{connected ? 'Administrar' : 'Conectar'} <IconArrowRight size={16} stroke={1.8} /></Link>}
            />
        </SettingsSection>
    );
}
