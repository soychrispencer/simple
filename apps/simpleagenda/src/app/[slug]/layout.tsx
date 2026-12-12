import '../../../../../packages/ui/src/operator-site/operator-site.css';
import { operatorSiteSerif } from '@/lib/operator-site-fonts';

/** Estilos del perfil público / landing del profesional (solo rutas /[slug]). */
export default function OperatorSiteLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className={operatorSiteSerif.variable} style={{ display: 'contents' }}>
            {children}
        </div>
    );
}
