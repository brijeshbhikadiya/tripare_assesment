/**
 * TanStack Query is used for per-breed detail refresh (dedupe, staleTime, refetch on reconnect/focus).
 * Retries are owned by our HTTP client (exponential backoff), so Query retries are disabled to avoid
 * multiplying attempts.
 */
import NetInfo from '@react-native-community/netinfo';
import { QueryClient, focusManager, onlineManager } from '@tanstack/react-query';
import { AppState } from 'react-native';

onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((state) => {
    setOnline(state.isConnected !== false && state.isInternetReachable !== false);
  }),
);

focusManager.setEventListener((handleFocus) => {
  const sub = AppState.addEventListener('change', (status) => handleFocus(status === 'active'));
  return () => sub.remove();
});

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      staleTime: 10 * 60_000,
      gcTime: 30 * 60_000,
      networkMode: 'online',
    },
  },
});
