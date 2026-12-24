import { buildSimpleNextConfig } from '../../packages/config/next-config';

export default buildSimpleNextConfig({
    devIndicators: false,
    async redirects() {
        return [
            {
                source: '/panel/grupos',
                destination: '/mariachis',
                permanent: false,
            },
            {
                source: '/panel/contratar',
                destination: '/mariachis',
                permanent: false,
            },
            {
                source: '/panel/mariachis',
                destination: '/mariachis',
                permanent: false,
            },
            {
                source: '/mariachis/guardados',
                destination: '/panel/guardados',
                permanent: false,
            },
            {
                source: '/panel/grupo/:slug',
                destination: '/:slug',
                permanent: false,
            },
            {
                source: '/para-duenos',
                destination: '/registrar-mariachis',
                permanent: true,
            },
            {
                source: '/crear-mariachis',
                destination: '/registrar-mariachis',
                permanent: true,
            },
            {
                source: '/registrar-grupo',
                destination: '/registrar-mariachis',
                permanent: true,
            },
        ];
    },
});
