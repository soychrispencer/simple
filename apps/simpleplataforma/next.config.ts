import { buildSimpleNextConfig } from '../../packages/config/next-config';

export default buildSimpleNextConfig({
    // La portada no usa la API: no necesita el proxy.
    rewrites: undefined,
});
