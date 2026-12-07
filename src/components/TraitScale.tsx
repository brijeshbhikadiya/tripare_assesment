import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { TraitMeta } from '../domain/constants';
import { useAppTheme } from '../theme/theme';

interface Props {
  meta: TraitMeta;
  value: number | null;
}

/**
 * Visual scale for one trait:
 *  - 'score'   → 5 segments (rounded score filled)
 *  - 'minutes' → continuous bar against a 120-min reference, with the minutes printed
 * Exposed to screen readers as a progressbar with a spoken value.
 */
function TraitScaleBase({ meta, value }: Props) {
  const { colors } = useAppTheme();
  const known = value !== null;
  const spoken = !known
    ? `${meta.label}: no data`
    : meta.kind === 'minutes'
      ? `${meta.label}: ${Math.round(value)} minutes per day`
      : `${meta.label}: ${value} out of ${meta.max}`;

  return (
    <View
      style={styles.row}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={spoken}
      accessibilityValue={known ? { min: 0, max: meta.max, now: Math.min(value, meta.max) } : undefined}
    >
      <View style={styles.labelRow}>
        <Text style={[styles.label, { color: colors.text }]}>{meta.label}</Text>
        <Text style={[styles.value, { color: colors.textMuted }]}>
          {!known ? '—' : meta.kind === 'minutes' ? `${Math.round(value)} min/day` : `${value}/${meta.max}`}
        </Text>
      </View>
      {meta.kind === 'score' ? (
        <View style={styles.segments}>
          {Array.from({ length: meta.max }, (_, i) => (
            <View
              key={i}
              style={[styles.segment, { backgroundColor: known && i < Math.round(value) ? colors.primary : colors.skeleton }]}
            />
          ))}
        </View>
      ) : (
        <View style={[styles.track, { backgroundColor: colors.skeleton }]}>
          <View
            style={[
              styles.fill,
              { backgroundColor: colors.primary, width: `${known ? Math.min(100, (value / meta.max) * 100) : 0}%` },
            ]}
          />
        </View>
      )}
    </View>
  );
}

export const TraitScale = memo(TraitScaleBase);

const styles = StyleSheet.create({
  row: { gap: 6, paddingVertical: 8 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between' },
  label: { fontSize: 15, fontWeight: '600' },
  value: { fontSize: 13, fontVariant: ['tabular-nums'] },
  segments: { flexDirection: 'row', gap: 4 },
  segment: { flex: 1, height: 8, borderRadius: 4 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
});
