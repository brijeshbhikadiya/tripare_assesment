/**
 * Wires OS signals to the sync engine ("background sync when network returns"):
 *   - launch (after hydration)
 *   - network offline → online transition (NetInfo)
 *   - app returns to foreground (AppState)
 * Also: flush thumbnail LRU access times on background, drop decoded images on memory warning.
 */
import FastImage from '@d11/react-native-fast-image';
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { requestSync } from './syncEngine';
import { shouldAutoSync, type SyncTrigger } from './syncPolicy';
import { env } from '../config/env';
import { thumbnailCache } from '../images/thumbnailCache';
import { useBreedStore } from '../store/breedStore';

export function toNetworkState(state: NetInfoState): { isOnline: boolean | null; isExpensive: boolean } {
  const isOnline = state.isConnected === null ? null : state.isConnected && state.isInternetReachable !== false;
  const details = state.details;
  const isExpensive = details !== null && 'isConnectionExpensive' in details ? details.isConnectionExpensive : false;
  return { isOnline, isExpensive };
}

function maybeSync(trigger: SyncTrigger): void {
  const { sync, network } = useBreedStore.getState();
  const go = shouldAutoSync({
    trigger,
    isOnline: network.isOnline,
    isSyncing: sync.isSyncing,
    lastSyncedAt: sync.lastSyncedAt,
    lastResult: sync.lastResult,
    now: Date.now(),
    staleMs: env.syncStaleMs,
  });
  if (go) void requestSync(trigger);
}

export function useSyncLifecycle(): void {
  const hydrated = useBreedStore((s) => s.hydrated);

  useEffect(() => {
    if (!hydrated) return undefined;
    maybeSync('launch');

    let wasOnline = useBreedStore.getState().network.isOnline;
    const unsubscribeNet = NetInfo.addEventListener((state) => {
      const next = toNetworkState(state);
      useBreedStore.getState().setNetwork(next);
      if (next.isOnline === true && wasOnline === false) maybeSync('reconnect');
      wasOnline = next.isOnline;
    });

    const appStateSub = AppState.addEventListener('change', (status) => {
      if (status === 'active') maybeSync('foreground');
      if (status === 'background') void thumbnailCache.flushAccessTimes();
    });

    const memorySub = AppState.addEventListener('memoryWarning', () => {
      FastImage.clearMemoryCache().catch(() => undefined);
    });

    return () => {
      unsubscribeNet();
      appStateSub.remove();
      memorySub.remove();
    };
  }, [hydrated]);
}
