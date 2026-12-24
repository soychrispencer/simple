import { buildSimplePageMetadata } from '@simple/config';
import { SiteInfoPage } from '@/components/content/site-info-page';
import { getSitePage, SITE_PAGE_NAMES } from '@/lib/site-pages';

const page = getSitePage('nosotros');

export const metadata = buildSimplePageMetadata('simplepropiedades', { title: SITE_PAGE_NAMES.nosotros, description: page.intro });

export default function NosotrosPage() {
    return <SiteInfoPage page={page} />;
}
