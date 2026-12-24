import '../../../../../packages/ui/src/operator-site/operator-site.css';
import { operatorSiteSerif } from '@/lib/operator-site-fonts';

export default function AgendaAppearancePreviewLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className={`contents ${operatorSiteSerif.variable}`}>
            {children}
        </div>
    );
}
