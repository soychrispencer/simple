import type { Metadata } from 'next';
import { KioskScreen } from '@/components/kiosk/kiosk-screen';

/** Pantalla de autoservicio. El token es la credencial: no se indexa ni sale en el Referer. */
export const metadata: Metadata = { title: 'Pide aquí', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default async function KioskPage({ params }: { params: Promise<{ token: string }> }) {
    return <KioskScreen token={(await params).token} />;
}
