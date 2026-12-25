import type { Metadata } from 'next';
import Image from 'next/image';
import { IconBrandWhatsapp, IconCheck, IconShieldCheck, IconTrendingUp, IconUsers } from '@tabler/icons-react';
import { PartnershipForm } from './partnership-form';

export const metadata: Metadata = {
    title: 'Alianzas inmobiliarias | SimplePropiedades',
    description: 'Un canal digital y apoyo comercial para su cartera de venta y arriendo. Evaluemos una alianza directa con inventario autorizado y condiciones acordadas.',
    alternates: { canonical: 'https://simplepropiedades.app/alianzas-inmobiliarias' },
    openGraph: {
        title: 'Alianzas inmobiliarias | SimplePropiedades',
        description: 'Un canal digital y apoyo comercial para venta y arriendo. Evaluemos una alianza directa para su cartera.',
        url: 'https://simplepropiedades.app/alianzas-inmobiliarias',
        images: [{ url: 'https://simplepropiedades.app/hero/projects.jpg', width: 1536, height: 1024, alt: 'Alianzas inmobiliarias con SimplePropiedades' }],
    },
};

const whatsappHref = `https://wa.me/56978623828?text=${encodeURIComponent('Hola, represento a una inmobiliaria y quiero evaluar una alianza con SimplePropiedades para una cartera de venta o arriendo.')}`;
const comparison = [
    { task: 'Publicación autorizada', digital: 'Simple', assisted: 'Simple', included: true },
    { task: 'Atención de consultas', digital: 'Su equipo', assisted: 'Simple, según acuerdo' },
    { task: 'Seguimiento de interesados', digital: 'Su equipo', assisted: 'Simple, según acuerdo' },
    { task: 'Coordinación de visitas', digital: 'Su equipo', assisted: 'Coordinación conjunta' },
    { task: 'Aprobación y contratos', digital: 'Su equipo', assisted: 'Su equipo' },
];

const benefits = [
    { Icon: IconTrendingUp, title: 'Más presencia', text: 'Sume un canal digital para publicar las unidades que autorice y recibir nuevas consultas.' },
    { Icon: IconUsers, title: 'Apoyo para su equipo', text: 'Elija entre derivar las consultas a su equipo o sumar atención y seguimiento comercial.' },
    { Icon: IconShieldCheck, title: 'Control de la operación', text: 'Usted define el inventario, las condiciones y la aprobación final de cada operación.' },
];
const steps = [
    { title: 'Definimos la cartera', text: 'Conversamos sobre sus objetivos y el tipo de unidades, en venta, arriendo o ambos.' },
    { title: 'Acordamos roles', text: 'Definimos la modalidad, la atribución de consultas y las condiciones del piloto.' },
    { title: 'Activamos el piloto', text: 'Publicamos las unidades autorizadas y revisamos juntos las consultas y el seguimiento.' },
];

function Responsible({ who, bySimple }: { who: string; bySimple?: boolean }) {
    return bySimple ? <><IconCheck size={20} aria-hidden /><span className="sr-only">A cargo de Simple</span></> : who;
}

export default function AlianzasInmobiliariasPage() {
    return (
        <div className="simple-enter container-app grid grid-cols-[minmax(0,1fr)] gap-12 pt-4 pb-12 lg:gap-20 lg:pt-8 lg:pb-20">
            <section className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-10" aria-labelledby="partnership-title">
                <div className="flex flex-col gap-5 lg:py-2">
                    <h1 id="partnership-title" className="type-hero-title">Su cartera, conectada con nuevas oportunidades</h1>
                    <p className="max-w-lg text-lg text-(--fg-muted)">Publicación y apoyo comercial para venta y arriendo, con roles y condiciones acordados directamente.</p>
                    <div className="relative min-h-56 flex-1 overflow-hidden rounded-(--radius-large)">
                        <Image src="/hero/projects.jpg" alt="Edificio de departamentos iluminado al anochecer" fill priority sizes="(max-width: 1023px) 100vw, 50vw" className="object-cover" />
                    </div>
                </div>
                <PartnershipForm />
            </section>

            <section aria-labelledby="partnership-value">
                <h2 id="partnership-value" className="type-page-title">Más valor para su operación</h2>
                <ul className="mt-6 grid gap-4 lg:grid-cols-3">
                    {benefits.map(({ Icon, title, text }) => (
                        <li key={title} className="simple-card p-6">
                            <Icon size={28} stroke={1.7} aria-hidden />
                            <h3 className="mt-6 text-xl font-semibold tracking-tight">{title}</h3>
                            <p className="mt-1 text-(--fg-muted)">{text}</p>
                        </li>
                    ))}
                </ul>
            </section>

            <section id="modalidades" className="grid grid-cols-[minmax(0,1fr)] scroll-mt-24 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-10" aria-labelledby="partnership-modalities">
                <div className="grid gap-4">
                    <h2 id="partnership-modalities" className="type-page-title">Elija cómo trabajamos juntos</h2>
                    <p className="text-(--fg-muted)">Puede publicar sus unidades y gestionar directamente las consultas, o sumar a Simple en la atención y el seguimiento comercial.</p>
                    <p className="text-(--fg-muted)">Ambas modalidades aplican a venta y arriendo. El alcance y los honorarios se acuerdan con su equipo antes de comenzar.</p>
                </div>
                <div className="simple-card p-6">
                    <div className="simple-table">
                        <table>
                            <caption className="sr-only">Responsabilidades por modalidad de alianza, para venta y arriendo</caption>
                            <thead><tr>
                                <th scope="col"><span className="sr-only">Tarea</span></th>
                                <th scope="col" className="min-w-36 font-semibold">Canal digital<span className="block text-sm font-normal text-(--fg-muted)">Publicación y derivación de consultas</span></th>
                                <th scope="col" className="min-w-36 font-semibold">Comercialización asistida<span className="block text-sm font-normal text-(--fg-muted)">Publicación y apoyo comercial, según acuerdo</span></th>
                            </tr></thead>
                            <tbody>{comparison.map((row) => (
                                <tr key={row.task} className="border-t border-(--border)">
                                    <th scope="row" className="font-normal">{row.task}</th>
                                    <td><Responsible who={row.digital} bySimple={row.included} /></td>
                                    <td><Responsible who={row.assisted} bySimple={row.included} /></td>
                                </tr>
                            ))}</tbody>
                        </table>
                    </div>
                    <p className="mt-4 text-sm text-(--fg-muted)">La administración posterior del arriendo requiere un acuerdo independiente. Esta alianza se enfoca en la comercialización de las unidades.</p>
                </div>
            </section>

            <section aria-labelledby="partnership-pilot">
                <h2 id="partnership-pilot" className="type-page-title">En tres pasos, a su medida</h2>
                <ol className="mt-6 grid gap-4 lg:grid-cols-3">
                    {steps.map((step, index) => (
                        <li key={step.title} className="simple-card p-6">
                            <span className="flex size-10 items-center justify-center rounded-full bg-(--accent) font-semibold text-(--accent-contrast)" aria-hidden>{index + 1}</span>
                            <h3 className="mt-6 text-xl font-semibold tracking-tight">{step.title}</h3>
                            <p className="mt-1 text-(--fg-muted)">{step.text}</p>
                        </li>
                    ))}
                </ol>
            </section>

            <section className="simple-card simple-card--signal grid gap-8 p-6 lg:grid-cols-2 lg:items-center lg:gap-16 lg:p-12" aria-labelledby="partnership-next-step">
                <div>
                    <h2 id="partnership-next-step" className="type-page-title">Partamos con un piloto a su medida</h2>
                    <p className="mt-3 max-w-md">Conversemos sobre sus objetivos y evaluemos una alianza para su cartera, en venta, arriendo o ambos.</p>
                </div>
                <div className="grid justify-items-center gap-3">
                    <a href="#evaluar-alianza" className="simple-card__button">Evaluar una alianza</a>
                    <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 font-semibold underline underline-offset-4"><IconBrandWhatsapp size={20} aria-hidden /> Hablar por WhatsApp</a>
                    <a href="mailto:hola@simpleplataforma.app?subject=Alianza%20inmobiliaria" className="inline-flex min-h-11 items-center underline underline-offset-4">O escríbanos por correo</a>
                </div>
            </section>
        </div>
    );
}
