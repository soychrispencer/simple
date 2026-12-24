import { buildSimpleNextConfig } from '../../packages/config/next-config';

export default buildSimpleNextConfig({
    // La venta de /embed se puede insertar en la web del organizador; el resto, no.
    protectedFromFrames: ['/((?!embed/).*)'],
});
