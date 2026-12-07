import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Chip } from '../../components/Chip';
import { TraitScale } from '../../components/TraitScale';
import { TRAIT_META } from '../../domain/constants';
import { TRAIT_KEYS } from '../../domain/types';
import type { DetailTabProps } from '../../navigation/types';
import { useBreedStore } from '../../store/breedStore';
import { useAppTheme } from '../../theme/theme';

export function TraitsTab({ route }: DetailTabProps<'Traits'>) {
  const { colors } = useAppTheme();
  const breed = useBreedStore((s) => s.breedsById[route.params.breedId]);
  if (breed === undefined) return null;
  const hasAnyTrait = TRAIT_KEYS.some((k) => breed.traits[k] !== undefined);

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content}>
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {!hasAnyTrait ? <Text style={{ color: colors.textMuted }}>No trait scores in the source data for this breed.</Text> : null}
        {TRAIT_KEYS.map((key) => (
          <TraitScale key={key} meta={TRAIT_META[key]} value={breed.traits[key] ?? null} />
        ))}
      </View>

      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
          Temperament
        </Text>
        {breed.temperament.length === 0 ? (
          <Text style={{ color: colors.textMuted }}>No temperament tags listed.</Text>
        ) : (
          <View style={styles.chips}>
            {breed.temperament.map((t) => (
              <Chip key={t} label={t} role="text" />
            ))}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  card: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 14 },
  title: { fontSize: 15, fontWeight: '700', marginBottom: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
