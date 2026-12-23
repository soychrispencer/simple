// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ResetPasswordPage } from './reset-password-page';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@simple/config', () => ({ API_BASE: '', getSimpleAppBrand: () => ({ name: 'SimpleAutos' }) }));
vi.mock('@simple/ui/brand', () => ({ BrandLogo: () => null }));
vi.mock('@simple/ui/panel', () => ({
    PanelButton: ({ children, ...props }: any) => <button {...props}>{children}</button>,
    PanelNotice: ({ children }: any) => <div>{children}</div>,
}));

afterEach(() => { cleanup(); push.mockClear(); });

it.each(['https://malo.example', '//malo.example', 'javascript:alert(1)'])('no redirige fuera de la app: %s', (target) => {
    window.history.replaceState({}, '', `/auth/reset-password?token=t&returnTo=${encodeURIComponent(target)}`);
    render(<ResetPasswordPage appId="simpleautos" defaultReturnTo="/panel" />);
    fireEvent.click(screen.getByText('Volver'));
    expect(push).toHaveBeenCalledWith('/panel');
});
