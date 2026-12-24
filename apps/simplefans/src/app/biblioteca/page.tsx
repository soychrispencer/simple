import { redirect } from 'next/navigation';

/** Dirección antigua de Mi actividad. */
export default async function BibliotecaPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const query = new URLSearchParams(Object.entries(await searchParams).flatMap(([key, value]) => [value ?? []].flat().map((item) => [key, item]))).toString();
    redirect(query ? `/actividad?${query}` : '/actividad');
}
