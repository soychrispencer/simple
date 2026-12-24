import { buildSimplePageMetadata } from '@simple/config';
import { SiteInfoPage } from '@/components/content/site-info-page';
import { getSitePage, SITE_PAGE_NAMES } from '@/lib/site-pages';

const page = getSitePage('privacidad');

export const metadata = buildSimplePageMetadata('simplepropiedades', { title: SITE_PAGE_NAMES.privacidad, description: page.intro });

export default function PrivacidadPage() {
    return <SiteInfoPage page={page} />;
}
