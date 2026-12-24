import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PanelConfirmProvider, usePanelConfirm } from './panel-confirm-provider';

function Ask({ onResult }: { onResult: (value: string | boolean | null) => void }) {
    const { confirm, prompt } = usePanelConfirm();
    return (
        <>
            <button type="button" onClick={() => void confirm({ title: 'Eliminar', message: '¿Seguro?' }).then(onResult)}>Confirmar algo</button>
            <button type="button" onClick={() => void prompt({ title: 'Precio', message: 'Nuevo precio', inputLabel: 'Monto', defaultValue: '1000' }).then(onResult)}>Pedir dato</button>
        </>
    );
}

function setup() {
    const onResult = vi.fn();
    render(<PanelConfirmProvider><Ask onResult={onResult} /></PanelConfirmProvider>);
    return onResult;
}

afterEach(cleanup);

describe('PanelConfirmProvider', () => {
    it('devuelve lo escrito al aceptar', async () => {
        const onResult = setup();
        fireEvent.click(screen.getByText('Pedir dato'));
        fireEvent.change(screen.getByDisplayValue('1000'), { target: { value: '2500' } });
        fireEvent.click(screen.getByText('Confirmar'));
        await waitFor(() => expect(onResult).toHaveBeenCalledWith('2500'));
        expect(screen.queryByRole('alertdialog')).toBeNull();
    });

    it('devuelve null al cancelar un dato y false al cancelar una confirmación', async () => {
        const onResult = setup();
        fireEvent.click(screen.getByText('Pedir dato'));
        fireEvent.click(screen.getByText('Cancelar'));
        await waitFor(() => expect(onResult).toHaveBeenLastCalledWith(null));
        fireEvent.click(screen.getByText('Confirmar algo'));
        fireEvent.click(screen.getByText('Cancelar'));
        await waitFor(() => expect(onResult).toHaveBeenLastCalledWith(false));
    });
});
