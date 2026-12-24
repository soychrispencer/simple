import { buildSimplePageMetadata } from '@simple/config';
import { SiteInfoPage } from '@/components/content/site-info-page';
import { getSitePage, SITE_PAGE_NAMES } from '@/lib/site-pages';

const page = getSitePage('terminos');

export const metadata = buildSimplePageMetadata('simplepropiedades', { title: SITE_PAGE_NAMES.terminos, description: page.intro });

export default function TerminosPage() {
    return <SiteInfoPage page={page} />;
}
