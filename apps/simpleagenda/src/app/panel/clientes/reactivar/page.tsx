import { redirect } from 'next/navigation';

/** «Reactivar» ahora es el filtro «Sin volver +60 días» de Clientes. */
export default function ReactivarClientesPage() {
    redirect('/panel/clientes?filtro=sin-volver');
}
