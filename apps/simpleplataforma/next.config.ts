import { buildSimpleNextConfig } from '../../packages/config/next-config';

export default buildSimpleNextConfig({
    // La portada solo presenta las apps: no usa cuentas ni la API.
    rewrites: undefined,
    // En local, la insignia de Next tapaba el contenido; los errores se siguen mostrando.
    devIndicators: false,
});
