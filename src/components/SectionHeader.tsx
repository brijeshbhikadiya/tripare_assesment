import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '../theme/theme';

export const SECTION_HEADER_HEIGHT = 36;

function SectionHeaderBase({ title, count }: { title: string; count: number }) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.header, { backgroundColor: colors.background, borderBottomColor: colors.border }]} accessibilityRole="header">
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.count, { color: colors.textMuted }]}>{count}</Text>
    </View>
  );
}

export const SectionHeader = memo(SectionHeaderBase);

const styles = StyleSheet.create({
  header: {
    height: SECTION_HEADER_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 13, fontWeight: '800', letterSpacing: 0.6, textTransform: 'uppercase' },
  count: { fontSize: 13, fontWeight: '600' },
});
