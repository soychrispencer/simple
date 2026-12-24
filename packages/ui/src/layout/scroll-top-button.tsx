'use client';

import { useEffect, useState } from 'react';
import { IconArrowUp } from '@tabler/icons-react';

export function ScrollTopButton() {
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        const onScroll = () => setVisible(window.scrollY > 260);
        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    const scrollTop = () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    return (
        <button
            type="button"
            tabIndex={visible ? 0 : -1}
            onClick={scrollTop}
            aria-label="Ir arriba"
            className={`fixed right-4 md:right-6 bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:bottom-6 z-40 h-10 w-10 rounded-button border border-(--border) bg-(--surface) text-(--fg-secondary) shadow-(--shadow-sm) flex items-center justify-center transition ${
                visible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
            }`}
        >
            <IconArrowUp size={15} stroke={1.9} />
        </button>
    );
}
