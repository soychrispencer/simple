'use client';

import Link from 'next/link';
import { MarketplaceMobileNav } from '@simple/ui/layout';

const SEARCH_PATHS = ['/ventas', '/arriendos', '/proyectos', '/descubre'];
const DETAIL_PATHS = ['/propiedad/', '/proyecto/'];

export function MobileNav() {
    return <MarketplaceMobileNav LinkComponent={Link} searchPaths={SEARCH_PATHS} hiddenPrefixes={DETAIL_PATHS} />;
}
