'use client';

import Link from 'next/link';
import { MarketplaceMobileNav } from '@simple/ui/layout';

const SEARCH_PATHS = ['/ventas', '/arriendos', '/subastas'];
const DETAIL_PATHS = ['/vehiculo/'];

export function MobileNav() {
    return <MarketplaceMobileNav LinkComponent={Link} searchPaths={SEARCH_PATHS} hiddenPrefixes={DETAIL_PATHS} />;
}
