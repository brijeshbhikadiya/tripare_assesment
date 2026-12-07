import { memo, useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BreedThumb } from './BreedThumb';
import type { BreedSummary } from '../domain/types';
import { useAppTheme } from '../theme/theme';

export const ROW_HEIGHT = 80;
const THUMB = 56;

interface Props {
  summary: BreedSummary;
  onPress: (id: string, name: string) => void;
}

/**
 * Deliberately flat: one image + two pre-computed text lines + optional badge.
 * No nested traits/images/origin are read here (see DECISIONS.md: payload richness vs row cost).
 * Fixed height → FlashList never has to re-measure on recycle.
 */
function BreedRowBase({ summary, onPress }: Props) {
  const { colors } = useAppTheme();
  const handlePress = useCallback(() => onPress(summary.id, summary.name), [onPress, summary.id, summary.name]);

  return (
    <Pressable
      onPress={handlePress}
      testID={`breed-row-${summary.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${summary.name}. ${summary.metaLine}${summary.hypoallergenic === true ? '. Hypoallergenic' : ''}`}
      accessibilityHint="Opens breed details"
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.pressed : colors.card, borderBottomColor: colors.border }]}
    >
      <BreedThumb url={summary.thumbUrl} size={THUMB} />
      <View style={styles.text}>
        <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
          {summary.name}
        </Text>
        <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>
          {summary.metaLine}
        </Text>
      </View>
      {summary.hypoallergenic === true ? (
        <View style={[styles.badge, { borderColor: colors.success }]}>
          <Text style={[styles.badgeText, { color: colors.success }]}>Hypo</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export const BreedRow = memo(BreedRowBase);

const styles = StyleSheet.create({
  row: {
    height: ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  text: { flex: 1, gap: 4 },
  name: { fontSize: 16, fontWeight: '600' },
  meta: { fontSize: 13 },
  badge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { fontSize: 11, fontWeight: '700' },
});
