import type { PanelBillingAccess } from './business-setup.js';
import { isMarketplaceLaunchActive } from '@simple/utils';

export function marketplaceMiNegocioHasProAccess(
    billing: PanelBillingAccess | null | undefined,
    vertical: 'autos' | 'propiedades' = 'autos',
): boolean {
    if (isMarketplaceLaunchActive(vertical)) return true;
    return billing?.status === 'pro';
}
