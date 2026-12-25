import { buildSimpleNextConfig } from '../../packages/config/next-config';

export default buildSimpleNextConfig({
    devIndicators: false,
    experimental: { proxyClientMaxBodySize: '254mb' },
    async redirects() {
        return [
            { source: '/panel/mi-negocio/contacto', destination: '/panel/mi-negocio', permanent: true },
            { source: '/panel/mi-negocio/redes', destination: '/panel/mi-negocio', permanent: true },
            { source: '/panel/mi-negocio/cobros', destination: '/panel/mi-negocio/configuraciones', permanent: true },
            { source: '/panel/mi-negocio/integraciones', destination: '/panel/mi-cuenta/integraciones', permanent: true },
            { source: '/panel/finanzas', destination: '/panel/estadisticas', permanent: false },
        ];
    },
});
