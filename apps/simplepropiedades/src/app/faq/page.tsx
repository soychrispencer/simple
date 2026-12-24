import { buildSimplePageMetadata } from '@simple/config';
import { SiteInfoPage } from '@/components/content/site-info-page';
import { getSitePage, SITE_PAGE_NAMES } from '@/lib/site-pages';

const page = getSitePage('faq');

export const metadata = buildSimplePageMetadata('simplepropiedades', { title: SITE_PAGE_NAMES.faq, description: page.intro });

export default function FaqPage() {
    return <SiteInfoPage page={page} />;
}
