'use client';

import { useState } from 'react';
import { IconBellRinging, IconCheck, IconReceipt2 } from '@tabler/icons-react';
import { useT } from '@/lib/i18n';
import { restoPublicApi } from '@/lib/resto-api';

const CALLS = [
    { kind: 'waiter', label: 'Llamar al garzón', icon: IconBellRinging },
    { kind: 'bill', label: 'Pedir la cuenta', icon: IconReceipt2 },
] as const;

/** Tras avisar, el botón descansa un rato: insistir no hace que lleguen antes. */
const REST_MS = 60_000;

export function TableCalls({ tableToken }: { tableToken: string }) {
    const t = useT();
    const [sent, setSent] = useState<ReadonlySet<string>>(new Set());
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function call(kind: 'waiter' | 'bill') {
        if (busy) return;
        setBusy(true);
        setError(null);
        const result = await restoPublicApi.callFromTable(tableToken, kind);
        setBusy(false);
        if (!result.ok) return setError(result.error.message);
        setSent((current) => new Set(current).add(kind));
        window.setTimeout(() => setSent((current) => new Set([...current].filter((item) => item !== kind))), REST_MS);
    }

    return (
        <div>
            <div className="grid grid-cols-2 gap-2">
                {CALLS.map(({ kind, label, icon: Icon }) => (
                    <button key={kind} type="button" className="rm-call" data-sent={sent.has(kind)} disabled={busy || sent.has(kind)} onClick={() => void call(kind)}>
                        {sent.has(kind) ? <IconCheck size={18} stroke={2} aria-hidden /> : <Icon size={18} stroke={1.8} aria-hidden />}
                        <span aria-live="polite">{t(sent.has(kind) ? 'Ya avisamos' : label)}</span>
                    </button>
                ))}
            </div>
            {error ? <p role="alert" className="mt-2 text-sm font-medium text-(--color-error)">{error}</p> : null}
        </div>
    );
}
