import '../../../../../../packages/ui/src/operator-site/operator-site.css';
import './industry-preview.css';
import { operatorSiteSerif } from '@/lib/operator-site-fonts';

export default function IndustryPreviewLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className={`contents ${operatorSiteSerif.variable}`}>
            {children}
        </div>
    );
}
