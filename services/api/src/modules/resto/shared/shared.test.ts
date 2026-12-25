import { describe, expect, it } from 'vitest';
import { isRestoFeatureEnabled, parseLocationSettings, readEnvEnabledFlags, resolveEnabledFlags } from './flags.js';
import { permissionsForRole, restoRoleFromAccountRole, roleHasPermission } from './permissions.js';

describe('roles Owner/Staff', () => {
    it('deriva el rol de la membresía Core', () => {
        expect(restoRoleFromAccountRole('owner')).toBe('owner');
        expect(restoRoleFromAccountRole('admin')).toBe('owner');
        expect(restoRoleFromAccountRole('agent')).toBe('staff');
        expect(restoRoleFromAccountRole('desconocido')).toBeNull();
    });

    it('Staff vende y opera caja, pero no edita carta ni anula', () => {
        expect(roleHasPermission('staff', 'orders:write')).toBe(true);
        expect(roleHasPermission('staff', 'payments:capture')).toBe(true);
        expect(roleHasPermission('staff', 'catalog:write')).toBe(false);
        expect(roleHasPermission('staff', 'orders:cancel')).toBe(false);
        expect(roleHasPermission('staff', 'location:manage')).toBe(false);
        expect(permissionsForRole('owner')).toContain('sensitive:read');
    });
});

describe('flags y capabilities', () => {
    it('usa defaults seguros cuando settings está vacío o corrupto', () => {
        const settings = parseLocationSettings({ capabilities: 'basura' });
        expect(settings.capabilities.hasTables).toBe(false);
        expect(settings.pricesIncludeTax).toBe(true);
        expect(settings.taxRateBasisPoints).toBe(1900);
    });

    it('combina flags de entorno con overrides por local', () => {
        const env = readEnvEnabledFlags('catalog, pos, inexistente');
        expect([...env]).toEqual(['catalog', 'pos']);
        const base = parseLocationSettings({});
        expect(isRestoFeatureEnabled(base, 'catalog', env)).toBe(true);
        expect(isRestoFeatureEnabled(base, 'kitchen', env)).toBe(false);
        const overridden = parseLocationSettings({ flags: { catalog: false, kitchen: true } });
        expect(isRestoFeatureEnabled(overridden, 'catalog', env)).toBe(false);
        expect(isRestoFeatureEnabled(overridden, 'kitchen', env)).toBe(true);
        expect(resolveEnabledFlags(base, new Set()).pos).toBe(false);
    });
});
