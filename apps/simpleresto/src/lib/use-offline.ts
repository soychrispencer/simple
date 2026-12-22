'use client';

import { useSyncExternalStore } from 'react';
import { isOffline, onConnectivity } from './connectivity';

export const useOffline = () => useSyncExternalStore(onConnectivity, isOffline, () => false);
