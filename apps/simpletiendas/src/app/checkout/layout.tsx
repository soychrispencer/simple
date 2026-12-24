import type { ReactNode } from 'react';
import { buildSimplePageMetadata } from '@simple/config';

export const metadata = buildSimplePageMetadata('simpletiendas', {
    title: 'Finalizar compra',
    description: 'Confirma tu entrega y paga directo a la tienda.',
    index: false,
});

export default function CheckoutLayout({ children }: { children: ReactNode }) {
    return children;
}
