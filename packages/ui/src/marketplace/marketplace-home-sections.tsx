import Link from 'next/link';
import { SimpleAction } from '../layout/simple-action';

export type MarketplaceHomeClosingProps = {
    title: string;
    text: string;
    actionLabel: string;
    assistedLabel: string;
    /** Pasos o garantías, en una frase corta cada una. */
    reasons: Array<{ title: string; text: string }>;
};

/** Cierre de la portada: por qué publicar aquí y el botón para hacerlo. */
export function MarketplaceHomeClosing({ title, text, actionLabel, assistedLabel, reasons }: MarketplaceHomeClosingProps) {
    return (
        <section className="container-app pb-12 lg:pb-20">
            <div className="simple-card simple-card--ink grid gap-8 p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16 lg:p-12">
                <div className="flex flex-col items-start gap-4">
                    <h2 className="type-page-title">{title}</h2>
                    <p className="max-w-md">{text}</p>
                    <SimpleAction href="/panel/publicar" LinkComponent={Link} className="mt-2 w-full sm:max-w-sm">{actionLabel}</SimpleAction>
                    <Link href="/servicios/venta-asistida" className="simple-link">{assistedLabel}</Link>
                </div>
                <dl className="grid content-center gap-5">
                    {reasons.map((reason) => (
                        <div key={reason.title}>
                            <dt className="text-xl font-semibold tracking-tight">{reason.title}</dt>
                            <dd className="mt-1 opacity-75">{reason.text}</dd>
                        </div>
                    ))}
                </dl>
            </div>
        </section>
    );
}
