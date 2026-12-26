'use client';

import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { readTabMemory, writeTabMemory } from '@simple/utils';

/** Un estado que la pestaña recuerda al recargar. Úsalo dentro del panel, donde ya hay sesión. */
export function useTabMemory<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
    const [value, setValue] = useState<T>(() => readTabMemory<T>(key) ?? initial);
    useEffect(() => { writeTabMemory(key, value); }, [key, value]);
    return [value, setValue];
}
