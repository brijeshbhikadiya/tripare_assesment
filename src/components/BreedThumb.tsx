import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import FastImage from '@d11/react-native-fast-image';

import { thumbnailCache } from '../images/thumbnailCache';
import { useAppTheme } from '../theme/theme';

interface Props {
  url: string | null;
  size: number;
}

/**
 * List thumbnail. Prefers our persisted LRU copy (offline-safe); otherwise loads remote through
 * FastImage's memory+disk cache (`immutable`).
 *
 * PERF: deliberately NO `key={url}`. FlashList recycles cells; a key would destroy and recreate the
 * native image view on every recycle during a fling. Changing `source` on the SAME view is cheap:
 * SDWebImage / Glide cancel the old request and clear the old bitmap, and the 56 px thumb is
 * usually already in FastImage's memory cache, so it paints in the same frame.
 */
function BreedThumbBase({ url, size }: Props) {
  const { colors } = useAppTheme();
  const localUri = useMemo(() => (url === null ? null : thumbnailCache.resolve(url)), [url]);
  const box = { width: size, height: size, borderRadius: 10, backgroundColor: colors.skeleton };

  if (url === null) {
    return (
      <View style={[box, styles.center]} accessible={false}>
        <Text style={{ color: colors.textMuted, fontSize: size * 0.35 }}>🐾</Text>
      </View>
    );
  }

  return (
    <FastImage
      source={{ uri: localUri ?? url, cache: 'immutable', priority: 'normal' }}
      style={box}
      resizeMode="cover"
      accessible={false}
      onError={() => {
        if (localUri !== null) {
          thumbnailCache.invalidate(url).catch(() => undefined);
        }
      }}
    />
  );
}

export const BreedThumb = memo(BreedThumbBase);

const styles = StyleSheet.create({ center: { alignItems: 'center', justifyContent: 'center' } });
