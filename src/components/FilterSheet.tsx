import { useMemo } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Chip } from './Chip';
import { COAT_LABEL, COAT_LENGTHS, SIZE_BANDS, SIZE_LABEL, UNGROUPED_ID, UNGROUPED_LABEL } from '../domain/constants';
import { countActiveFilters, sortGroups, topTemperaments, type HypoFilter, type TraitFilterKey } from '../domain/filtering';
import { useBreedStore } from '../store/breedStore';
import { useFilterStore } from '../store/filterStore';
import { useAppTheme } from '../theme/theme';

interface Props {
  visible: boolean;
  resultCount: number;
  onClose: () => void;
}

const TRAIT_FILTERS: { key: TraitFilterKey; label: string }[] = [
  { key: 'good_with_children', label: 'Good with children' },
  { key: 'good_with_dogs', label: 'Good with dogs' },
  { key: 'good_with_strangers', label: 'Good with strangers' },
];
const THRESHOLDS = [3, 4, 5] as const;
const HYPO_OPTIONS: { value: HypoFilter; label: string }[] = [
  { value: 'any', label: 'Any' },
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
];

/** Multi-select filters. Applies live — the result count updates as chips are toggled. */
export function FilterSheet({ visible, resultCount, onClose }: Props) {
  const { colors } = useAppTheme();
  const groupsById = useBreedStore((s) => s.groupsById);
  const hasUngrouped = useBreedStore((s) => Object.values(s.summariesById).some((b) => b.groupId === null));
  const summariesById = useBreedStore((s) => s.summariesById);
  const breedsById = useBreedStore((s) => s.breedsById);
  const f = useFilterStore((s) => s.filters);
  const { toggleGroup, toggleSize, toggleCoat, setHypoallergenic, setMinTrait, toggleTemperament, clearFilters } =
    useFilterStore.getState();
  const groups = useMemo(() => sortGroups(Object.values(groupsById)), [groupsById]);
  const active = countActiveFilters(f);

  // Computed only while the sheet is open; 283 breeds → well under a millisecond.
  const temperamentOptions = useMemo(() => {
    if (!visible) return [];
    const labels = new Map<string, string>();
    for (const b of Object.values(breedsById)) for (const t of b.temperament) labels.set(t.toLowerCase(), t);
    const top = topTemperaments(Object.values(summariesById), labels);
    // keep already-selected tags visible even if they are not in the top list
    const missing = f.temperaments
      .filter((k) => !top.some((o) => o.key === k))
      .map((k) => ({ key: k, label: labels.get(k) ?? k, count: 0 }));
    return [...top, ...missing];
  }, [visible, breedsById, summariesById, f.temperaments]);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={[styles.flex, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
        <View style={[styles.topBar, { borderBottomColor: colors.border }]}>
          <Pressable onPress={clearFilters} disabled={active === 0} accessibilityRole="button" accessibilityLabel="Clear all filters">
            <Text style={[styles.clear, { color: active === 0 ? colors.textMuted : colors.primary }]}>Clear all</Text>
          </Pressable>
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
            Filters
          </Text>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close filters" testID="close-filters">
            <Text style={[styles.done, { color: colors.primary }]}>Done</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          <Section title="Breed group">
            {groups.length === 0 ? (
              <Text style={{ color: colors.textMuted }}>Groups appear after the first successful sync.</Text>
            ) : null}
            {groups.map((g) => (
              <Chip key={g.id} label={g.name} selected={f.groupIds.includes(g.id)} onPress={() => toggleGroup(g.id)} />
            ))}
            {hasUngrouped ? (
              <Chip label={UNGROUPED_LABEL} selected={f.groupIds.includes(UNGROUPED_ID)} onPress={() => toggleGroup(UNGROUPED_ID)} />
            ) : null}
          </Section>

          <Section title="Size" hint="Derived from average adult weight (height if weight is missing)">
            {SIZE_BANDS.map((s) => (
              <Chip key={s} testID={`filter-size-${s}`} label={SIZE_LABEL[s]} selected={f.sizes.includes(s)} onPress={() => toggleSize(s)} />
            ))}
          </Section>

          <Section title="Coat length">
            {COAT_LENGTHS.map((c) => (
              <Chip key={c} label={COAT_LABEL[c]} selected={f.coats.includes(c)} onPress={() => toggleCoat(c)} />
            ))}
          </Section>

          <Section title="Hypoallergenic">
            {HYPO_OPTIONS.map((o) => (
              <Chip key={o.value} role="radio" label={o.label} selected={f.hypoallergenic === o.value} onPress={() => setHypoallergenic(o.value)} />
            ))}
          </Section>

          <Section title="Temperament" hint="Most common tags. Breeds must have every selected tag">
            {temperamentOptions.length === 0 ? (
              <Text style={{ color: colors.textMuted }}>Temperament tags appear after the first sync.</Text>
            ) : null}
            {temperamentOptions.map((o) => (
              <Chip
                key={o.key}
                testID={`filter-temperament-${o.key}`}
                label={o.count > 0 ? `${o.label} (${o.count})` : o.label}
                selected={f.temperaments.includes(o.key)}
                onPress={() => toggleTemperament(o.key)}
              />
            ))}
          </Section>

          {TRAIT_FILTERS.map(({ key, label }) => {
            const current = f.minTraits[key];
            return (
              <Section key={key} title={label} hint="Minimum score out of 5 (breeds without a score are excluded)">
                <Chip role="radio" label="Any" selected={current === undefined} onPress={() => setMinTrait(key, null)} />
                {THRESHOLDS.map((t) => (
                  <Chip key={t} role="radio" label={`≥ ${t}`} selected={current === t} onPress={() => setMinTrait(key, t)} />
                ))}
              </Section>
            );
          })}
        </ScrollView>

        <View style={[styles.footer, { borderTopColor: colors.border }]}>
          <Pressable
            onPress={onClose}
            style={[styles.apply, { backgroundColor: colors.primary }]}
            accessibilityRole="button"
            accessibilityLabel={`Show ${resultCount} breeds`}
          >
            <Text style={[styles.applyText, { color: colors.onPrimary }]}>Show {resultCount} breeds</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.section} accessibilityRole="summary">
      <Text style={[styles.sectionTitle, { color: colors.text }]} accessibilityRole="header">
        {title}
      </Text>
      {hint !== undefined ? <Text style={[styles.hint, { color: colors.textMuted }]}>{hint}</Text> : null}
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 17, fontWeight: '700' },
  clear: { fontWeight: '600' },
  done: { fontWeight: '700' },
  applyText: { fontWeight: '700', fontSize: 16 },
  content: { padding: 16, gap: 20 },
  section: { gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  hint: { fontSize: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  footer: { padding: 16, borderTopWidth: StyleSheet.hairlineWidth },
  apply: { height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
