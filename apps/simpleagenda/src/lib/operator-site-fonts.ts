import { Instrument_Serif } from 'next/font/google';

/** Serif editorial para los acentos tipográficos del sitio público del profesional. */
export const operatorSiteSerif = Instrument_Serif({
    subsets: ['latin'],
    weight: '400',
    style: ['normal', 'italic'],
    variable: '--font-serif',
    display: 'swap',
});
