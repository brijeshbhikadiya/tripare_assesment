import { memo, useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import FastImage, { type ResizeMode } from '@d11/react-native-fast-image';

/**
 * FastImage 8.x types its style via RN's `FlexStyle`, which RN 0.88 no longer exports, so a
 * layout-only literal fails TS's weak-type check. Including one property FastImage's ImageStyle
 * does declare (`borderRadius`) keeps this fully typed without casts. Runtime is unaffected.
 */
const FILL = { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0, borderRadius: 0 };

type CachePolicy = 'immutable' | 'web';

interface Props {
  /** low-res image shown immediately (usually the already-cached thumb or medium) */
  placeholderUri?: string | null;
  uri: string;
  style: StyleProp<ViewStyle>;
  resizeMode?: ResizeMode;
  cache?: CachePolicy;
  accessibilityLabel?: string;
}

/**
 * Variant upgrade without a blank frame: the placeholder renders underneath, the target variant
 * fades in on top; once it has loaded, the placeholder is unmounted to free its bitmap.
 * (FastImage has no built-in `placeholder` prop, unlike expo-image.)
 */
function ProgressiveImageBase({ placeholderUri, uri, style, resizeMode = 'cover', cache = 'immutable', accessibilityLabel }: Props) {
  // Track WHICH uri finished loading, so switching variants (medium → large) re-shows the placeholder.
  const [loadedUri, setLoadedUri] = useState<string | null>(null);
  const loaded = loadedUri === uri;
  const showPlaceholder = !loaded && placeholderUri !== null && placeholderUri !== undefined && placeholderUri !== uri;

  return (
    <View style={style} accessible={accessibilityLabel !== undefined} accessibilityLabel={accessibilityLabel} accessibilityRole="image">
      {showPlaceholder ? (
        <FastImage source={{ uri: placeholderUri, cache: 'immutable' }} style={FILL} resizeMode={resizeMode} />
      ) : null}
      <FastImage
        key={uri}
        source={{ uri, cache, priority: 'normal' }}
        style={FILL}
        resizeMode={resizeMode}
        transition="fade"
        onLoad={() => setLoadedUri(uri)}
      />
    </View>
  );
}

export const ProgressiveImage = memo(ProgressiveImageBase);
