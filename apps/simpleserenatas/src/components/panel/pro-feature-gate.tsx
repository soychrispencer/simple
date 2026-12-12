'use client';

import type { ReactNode } from 'react';

type ProFeatureGateProps = {
    featureName?: string;
    description?: string;
    children: ReactNode;
};

/** Gratis es permanente: este componente no bloquea; los límites los aplica la API. */
export function ProFeatureGate({ children }: ProFeatureGateProps) {
    return <>{children}</>;
}
