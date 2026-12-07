import { memo, useCallback, useRef, useState } from 'react';
import {
  FlatList,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyState } from '../../components/EmptyState';
import { ProgressiveImage } from '../../components/ProgressiveImage';
import type { BreedImage } from '../../domain/types';
import { shouldAutoLoadLarge } from '../../images/imagePolicy';
import type { DetailTabProps } from '../../navigation/types';
import { useBreedStore } from '../../store/breedStore';
import { useAppTheme } from '../../theme/theme';

const VIEWABILITY = { itemVisiblePercentThreshold: 60 };

export function GalleryTab({ route }: DetailTabProps<'Gallery'>) {
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const breed = useBreedStore((s) => s.breedsById[route.params.breedId]);
  const [index, setIndex] = useState(0);
  const pagerRef = useRef<FlatList<BreedImage>>(null);
  const count = breed?.images.length ?? 0;

  // Screen-reader friendly paging: swipe gestures are awkward with VoiceOver/TalkBack.
  const goTo = useCallback(
    (next: number) => {
      if (count === 0) return;
      const clamped = Math.min(Math.max(next, 0), count - 1);
      pagerRef.current?.scrollToIndex({ index: clamped, animated: true });
      setIndex(clamped);
    },
    [count],
  );
  const [fullscreen, setFullscreen] = useState<BreedImage | null>(null);

  // Must be referentially stable: FlatList throws if this changes between renders.
  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: { index?: number | null }[] }) => {
    const first = viewableItems[0]?.index;
    if (first !== null && first !== undefined) setIndex(first);
  }, []);

  const renderItem = useCallback(
    ({ item }: { item: BreedImage }) => <GalleryPage image={item} width={width} onOpen={setFullscreen} />,
    [width],
  );

  if (breed === undefined) return null;
  const images = breed.images;
  if (images.length === 0) return <EmptyState title="No photos" message="The source has no images for this breed." />;

  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <FlatList
        ref={pagerRef}
        testID="gallery-pager"
        data={images}
        keyExtractor={(img) => img.id}
        renderItem={renderItem}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        initialNumToRender={1}
        maxToRenderPerBatch={2}
        windowSize={3}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={VIEWABILITY}
      />
      <View style={styles.pagerControls}>
        <Pressable
          onPress={() => goTo(index - 1)}
          disabled={index === 0}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Previous photo"
          accessibilityState={{ disabled: index === 0 }}
          testID="gallery-prev"
        >
          <Text style={[styles.pagerButton, { color: index === 0 ? colors.textMuted : colors.primary }]}>‹ Prev</Text>
        </Pressable>
        <Text
          style={[styles.counter, { color: colors.textMuted }]}
          accessibilityLiveRegion="polite"
          accessibilityLabel={`Photo ${index + 1} of ${images.length}`}
        >
          {index + 1} / {images.length}
        </Text>
        <Pressable
          onPress={() => goTo(index + 1)}
          disabled={index >= images.length - 1}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Next photo"
          accessibilityState={{ disabled: index >= images.length - 1 }}
          testID="gallery-next"
        >
          <Text style={[styles.pagerButton, { color: index >= images.length - 1 ? colors.textMuted : colors.primary }]}>
            Next ›
          </Text>
        </Pressable>
      </View>
      <FullscreenImage image={fullscreen} onClose={() => setFullscreen(null)} />
    </View>
  );
}

const GalleryPage = memo(function GalleryPageBase({
  image,
  width,
  onOpen,
}: {
  image: BreedImage;
  width: number;
  onOpen: (img: BreedImage) => void;
}) {
  return (
    <View style={{ width }}>
      <Pressable onPress={() => onOpen(image)} accessibilityRole="imagebutton" accessibilityLabel="Open photo full screen">
        <ProgressiveImage uri={image.medium} placeholderUri={image.thumb} style={{ width, height: width * 0.8 }} />
      </Pressable>
      <Attribution image={image} />
    </View>
  );
});

/**
 * The API ships author / license / source per image (attribution.author, .license, .license_url,
 * .source, .source_url). Always surfaced, never dropped; links open the license text and the
 * original photo page. Each line is its own accessibility element so VoiceOver can reach the links.
 */
function Attribution({ image }: { image: BreedImage }) {
  const { colors } = useAppTheme();
  const open = (url: string) => () => {
    Linking.openURL(url).catch(() => undefined);
  };
  const license = image.license ?? 'License not specified';
  return (
    <View style={styles.attribution}>
      <Text style={[styles.attrText, { color: colors.text }]}>
        {image.author !== null ? `Photo: ${image.author}` : 'Photographer unknown'}
      </Text>
      {image.licenseUrl !== null ? (
        <Text
          style={[styles.attrLink, { color: colors.primary }]}
          onPress={open(image.licenseUrl)}
          accessibilityRole="link"
          accessibilityLabel={`License: ${license}. Opens license text`}
        >
          License: {license}
        </Text>
      ) : (
        <Text style={[styles.attrText, { color: colors.textMuted }]}>License: {license}</Text>
      )}
      {image.sourceUrl !== null ? (
        <Text
          style={[styles.attrLink, { color: colors.primary }]}
          onPress={open(image.sourceUrl)}
          accessibilityRole="link"
          accessibilityLabel={`Source: ${image.source ?? 'original'}. Opens original photo`}
          numberOfLines={1}
        >
          Source: {image.source ?? 'View original'}
        </Text>
      ) : image.source !== null ? (
        <Text style={[styles.attrText, { color: colors.textMuted }]}>Source: {image.source}</Text>
      ) : null}
    </View>
  );
}

/** Upgrade path: medium shown instantly as placeholder → large on unmetered networks or on tap. */
function FullscreenImage({ image, onClose }: { image: BreedImage | null; onClose: () => void }) {
  const network = useBreedStore((s) => s.network);
  const [forceLarge, setForceLarge] = useState(false);
  const loadLarge = forceLarge || shouldAutoLoadLarge(network);

  const close = (): void => {
    setForceLarge(false);
    onClose();
  };

  return (
    <Modal visible={image !== null} animationType="fade" onRequestClose={close} transparent={false}>
      <SafeAreaView style={styles.fullscreen}>
        {image !== null ? (
          <>
            <ProgressiveImage
              uri={loadLarge ? image.large : image.medium}
              placeholderUri={image.medium}
              style={styles.flex}
              resizeMode="contain"
              cache="web"
              accessibilityLabel="Full screen photo"
            />
            <View style={styles.fullscreenBar}>
              {!loadLarge && network.isOnline !== false ? (
                <Pressable onPress={() => setForceLarge(true)} accessibilityRole="button" style={styles.fsButton}>
                  <Text style={styles.fsText}>Load full resolution</Text>
                </Pressable>
              ) : null}
              <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Close photo" style={styles.fsButton}>
                <Text style={styles.fsText}>Close</Text>
              </Pressable>
            </View>
          </>
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  counter: { textAlign: 'center', paddingVertical: 8, fontVariant: ['tabular-nums'] },
  pagerControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  pagerButton: { fontSize: 15, fontWeight: '700', paddingVertical: 8 },
  attribution: { padding: 16, gap: 4 },
  attrText: { fontSize: 13 },
  attrLink: { fontSize: 13, textDecorationLine: 'underline' },
  fullscreen: { flex: 1, backgroundColor: '#000' },
  fullscreenBar: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, padding: 16 },
  fsButton: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.15)' },
  fsText: { color: '#fff', fontWeight: '700' },
});
