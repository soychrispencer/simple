import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EMPTY_CATALOG_PACK_FORM, EMPTY_CATALOG_PROMOTION_FORM } from './business-catalog-form-types';
import { BusinessCatalogPackEditor } from './business-catalog-pack-editor';
import { BusinessCatalogPromotionEditor } from './business-catalog-promotion-editor';
import { PanelConfirmProvider } from './panel-confirm-provider';
import { PanelPageHeader } from './panel-display';

const ITEM = { id: 'uno', name: 'Primero', isActive: true };

function buildAdapter<V>(form: V) {
    return {
        load: vi.fn(async () => ({ ok: true as const, items: [ITEM] })),
        save: vi.fn(async (_id: string | null, _values: V) => ({ ok: true as const })),
        toggle: vi.fn(async () => ({ ok: false })),
        remove: vi.fn(async () => ({ ok: true })),
        toForm: () => form,
        validate: vi.fn((_values: V): string | null => null),
        getRowProps: () => ({ meta: 'Detalle' }),
    };
}

describe('editor de catálogo compartido', () => {
    it('lista los packs, avisa la validación y guarda', async () => {
        const adapter = buildAdapter(EMPTY_CATALOG_PACK_FORM);
        adapter.validate.mockReturnValueOnce('Falta el nombre.');
        const onNotice = vi.fn();
        render(
            <><PanelPageHeader title="Packs" /><BusinessCatalogPackEditor
                adapter={adapter}
                emptyForm={EMPTY_CATALOG_PACK_FORM}
                onNotice={onNotice}
                copy={{ actionLabel: 'Nuevo pack', createSubmitLabel: 'Guardar pack' }}
            /></>,
            { wrapper: PanelConfirmProvider },
        );
        expect(await screen.findByText('1 activo de 1')).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: /Nuevo pack/ }));
        fireEvent.click(screen.getByRole('button', { name: /Guardar pack/ }));
        expect(await screen.findByText('Falta el nombre.')).toBeTruthy();
        expect(adapter.save).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: /Guardar pack/ }));
        await waitFor(() => expect(adapter.save).toHaveBeenCalledWith(null, EMPTY_CATALOG_PACK_FORM));
        await waitFor(() => expect(onNotice).toHaveBeenCalledTimes(1));
    });

    it('habla de promociones cuando edita promociones', async () => {
        render(
            <BusinessCatalogPromotionEditor
                adapter={buildAdapter(EMPTY_CATALOG_PROMOTION_FORM)}
                emptyForm={EMPTY_CATALOG_PROMOTION_FORM}
            />,
            { wrapper: PanelConfirmProvider },
        );
        expect(await screen.findByText('1 activa de 1')).toBeTruthy();
        expect(screen.getByText('Primero')).toBeTruthy();
    });
});
