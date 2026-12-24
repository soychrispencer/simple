import { buildSimpleNextConfig } from '../../packages/config/next-config';

export default buildSimpleNextConfig({
    // En local, la insignia de Next tapaba botones; los errores se siguen mostrando.
    devIndicators: false,
    // La IA de «Mi página» puede tardar hasta 60 s; el proxy a la API corta a los 30 s por defecto.
    experimental: { proxyTimeout: 75_000 },
    // La reserva se puede insertar en la web del profesional; el panel y el acceso, no.
    protectedFromFrames: ['/panel/:path*', '/auth/:path*'],
    async redirects() {
        return [
            { source: '/panel/mi-negocio/contacto', destination: '/panel/mi-negocio', permanent: true },
            { source: '/panel/mi-negocio/cobros', destination: '/panel/mi-negocio/configuraciones', permanent: true },
            { source: '/panel/mi-negocio/disponibilidad', destination: '/panel/mi-negocio/horarios', permanent: true },
        ];
    },
});
