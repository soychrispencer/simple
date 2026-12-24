/** Descripción de la página Integraciones en Mi cuenta, por vertical. */

export function accountIntegrationsDescription(appLabel: string): string {
    const label = appLabel.toLowerCase();

    if (label.includes('agenda')) {
        return 'Activa Mercado Pago y Google Calendar con el interruptor. Requiere plan Pro o prueba activa.';
    }
    if (label.includes('serenata')) {
        return 'Activa Mercado Pago y Google Calendar con el interruptor para cobros y sincronizar tu agenda.';
    }
    if (label.includes('propiedad')) {
        return 'Conecta tus cuentas con el interruptor. Algunas requieren plan Pro o Empresa.';
    }
    if (label.includes('auto')) {
        return 'Conecta tus cuentas con el interruptor. Algunas requieren plan Pro o Empresa.';
    }
    return 'Conecta cada servicio con el interruptor.';
}
