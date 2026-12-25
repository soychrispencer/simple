import { Geist } from 'next/font/google';

const geist = Geist({
    subsets: ['latin'],
    variable: '--font-sans',
    display: 'swap',
});

/** Clases para body con la identidad en blanco y negro (ver theme-simple.css): una sola familia. */
export const simpleGeistClassName = `${geist.variable} font-sans antialiased`;
