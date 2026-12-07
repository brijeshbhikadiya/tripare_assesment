import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Chip } from '../../components/Chip';
import { ProgressiveImage } from '../../components/ProgressiveImage';
import { COAT_LABEL, SIZE_LABEL } from '../../domain/constants';
import { deriveSizeBand } from '../../domain/size';
import type { DetailTabProps } from '../../navigation/types';
import { useBreedStore } from '../../store/breedStore';
import { useAppTheme } from '../../theme/theme';
import { formatRange } from '../../utils/format';

export function OverviewTab({ route }: DetailTabProps<'Overview'>) {
  const { colors } = useAppTheme();
  const breed = useBreedStore((s) => s.breedsById[route.params.breedId]);
  const groupName = useBreedStore((s) => (breed?.groupId ? s.groupsById[breed.groupId]?.name : undefined));
  if (breed === undefined) return null;

  const hero = breed.images[0];
  const origin = [breed.origin.era, breed.origin.region, breed.origin.country].filter((x): x is string => x !== null);
  const yesNo = breed.hypoallergenic === null ? 'Unknown' : breed.hypoallergenic ? 'Yes' : 'No';
  // Source often repeats the length as the type ("short" / "short"); only show a type that adds info.
  const coatTypeExtra =
    breed.coatType !== null && breed.coatType.toLowerCase() !== COAT_LABEL[breed.coatLength].toLowerCase()
      ? breed.coatType.charAt(0).toUpperCase() + breed.coatType.slice(1)
      : null;

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content}>
      {hero ? (
        <ProgressiveImage
          uri={hero.medium}
          placeholderUri={hero.thumb}
          style={styles.hero}
          accessibilityLabel={`Photo of a ${breed.name}`}
        />
      ) : null}

      {breed.description !== null ? <Text style={[styles.description, { color: colors.text }]}>{breed.description}</Text> : null}

      <Card>
        <Row label="Group" value={groupName ?? 'Unclassified'} />
        <Row label="Life span" value={formatRange(breed.life, 'years')} />
        <Row label="Size" value={SIZE_LABEL[deriveSizeBand(breed)]} />
        <Row label="Coat" value={[COAT_LABEL[breed.coatLength], coatTypeExtra].filter(Boolean).join(' · ')} />
        {breed.coatColors.length > 0 ? <Row label="Colours" value={breed.coatColors.join(', ')} /> : null}
        <Row label="Hypoallergenic" value={yesNo} />
      </Card>

      <Card title="Weight">
        <Row label="Male" value={formatRange(breed.maleWeight, 'kg')} />
        <Row label="Female" value={formatRange(breed.femaleWeight, 'kg')} />
      </Card>

      <Card title="Height">
        <Row label="Male" value={formatRange(breed.maleHeight, 'cm')} />
        <Row label="Female" value={formatRange(breed.femaleHeight, 'cm')} />
      </Card>

      <Card title="Origin">
        <Row label="Era" value={breed.origin.era ?? 'Unknown'} />
        <Row label="Region" value={breed.origin.region ?? 'Unknown'} />
        <Row label="Country" value={breed.origin.country ?? 'Unknown'} />
        {origin.length === 0 ? <Text style={{ color: colors.textMuted }}>No origin data in source.</Text> : null}
      </Card>

      <Card title="Other names">
        <ChipList items={breed.otherNames} empty="None listed" />
      </Card>

      <Card title="Recognized by kennel clubs">
        <ChipList items={breed.kennelClubs} empty="None listed" />
      </Card>
    </ScrollView>
  );
}

function Card({ title, children }: { title?: string; children: React.ReactNode }) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      {title !== undefined ? (
        <Text style={[styles.cardTitle, { color: colors.text }]} accessibilityRole="header">
          {title}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={[styles.rowLabel, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[styles.rowValue, { color: colors.text }]}>{value}</Text>
    </View>
  );
}

function ChipList({ items, empty }: { items: string[]; empty: string }) {
  const { colors } = useAppTheme();
  if (items.length === 0) return <Text style={{ color: colors.textMuted }}>{empty}</Text>;
  return (
    <View style={styles.chips}>
      {items.map((i) => (
        <Chip key={i} label={i} role="text" />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  hero: { width: '100%', aspectRatio: 4 / 3, borderRadius: 14, overflow: 'hidden' },
  description: { fontSize: 15, lineHeight: 22 },
  card: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '700', marginBottom: 2 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  rowLabel: { fontSize: 14 },
  rowValue: { fontSize: 14, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
