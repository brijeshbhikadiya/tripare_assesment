import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useNow } from '../hooks/useNow';
import { useBreedStore } from '../store/breedStore';
import { requestSync } from '../sync/syncEngine';
import { useAppTheme, type AppColors } from '../theme/theme';
import { formatRelativeTime } from '../utils/format';

type Tone = 'muted' | 'info' | 'warning' | 'error' | 'offline';

const toneColor = (tone: Tone, c: AppColors): string | null =>
  ({ muted: null, info: c.info, warning: c.warning, error: c.danger, offline: c.textMuted })[tone];

/** Freshness + connectivity + partial-failure indicator shown above the list. */
function SyncBannerBase() {
  const { colors } = useAppTheme();
  const sync = useBreedStore((s) => s.sync);
  const isOnline = useBreedStore((s) => s.network.isOnline);
  const breedCount = useBreedStore((s) => s.allIds.length);
  const now = useNow(60_000);

  const freshness = sync.lastSyncedAt !== null ? `Last synced ${formatRelativeTime(sync.lastSyncedAt, now)}` : 'Never synced';

  let tone: Tone = 'muted';
  let message = `${freshness} · ${breedCount} breeds`;
  let canRetry = false;

  if (isOnline === false) {
    tone = 'offline';
    message =
      breedCount > 0
        ? `You're offline · showing ${breedCount} cached breeds · ${freshness}`
        : "You're offline and nothing is cached yet. Connect once to download the catalogue.";
  } else if (sync.isSyncing) {
    tone = 'info';
    message = sync.progress ? `Syncing breeds… page ${sync.progress.done}/${sync.progress.total}` : 'Syncing breeds…';
  } else if (sync.lastResult === 'partial') {
    tone = 'warning';
    message = `Some breeds couldn't update (page ${sync.failedPages.join(', ')}). Showing cached data · ${freshness}`;
    canRetry = true;
  } else if (sync.lastResult === 'error') {
    tone = 'error';
    message = `Sync failed${breedCount > 0 ? ' · showing cached data' : ''} · ${freshness}`;
    canRetry = true;
  }

  const bg = toneColor(tone, colors);
  const textColor = bg === null ? colors.textMuted : colors.bannerText;

  return (
    <View
      testID={tone === 'offline' ? 'offline-banner' : 'sync-banner'}
      style={[styles.banner, { backgroundColor: bg ?? 'transparent' }]}
      accessibilityRole={tone === 'error' || tone === 'warning' || tone === 'offline' ? 'alert' : 'text'}
      accessibilityLiveRegion="polite"
    >
      <Text style={[styles.text, { color: textColor }]} numberOfLines={2}>
        {message}
      </Text>
      {canRetry ? (
        <Pressable
          onPress={() => void requestSync('manual')}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Retry sync"
        >
          <Text style={[styles.retry, { color: textColor }]}>Retry</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export const SyncBanner = memo(SyncBannerBase);

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, gap: 12 },
  text: { flex: 1, fontSize: 13 },
  retry: { fontSize: 13, fontWeight: '700', textDecorationLine: 'underline' },
});
