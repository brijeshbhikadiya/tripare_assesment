import { memo } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useAppTheme } from '../theme/theme';

interface Props {
  value: string;
  onChangeText: (text: string) => void;
  activeFilterCount: number;
  onOpenFilters: () => void;
}

function SearchBarBase({ value, onChangeText, activeFilterCount, onOpenFilters }: Props) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.row}>
      <TextInput
        testID="search-input"
        value={value}
        onChangeText={onChangeText}
        placeholder="Search breeds or other names"
        placeholderTextColor={colors.textMuted}
        autoCorrect={false}
        autoCapitalize="none"
        clearButtonMode="while-editing"
        returnKeyType="search"
        accessibilityLabel="Search breeds"
        style={[styles.input, { backgroundColor: colors.card, color: colors.text, borderColor: colors.border }]}
      />
      <Pressable
        testID="open-filters"
        onPress={onOpenFilters}
        accessibilityRole="button"
        accessibilityLabel={activeFilterCount > 0 ? `Filters, ${activeFilterCount} active` : 'Filters'}
        style={[styles.button, { backgroundColor: activeFilterCount > 0 ? colors.primary : colors.card, borderColor: colors.border }]}
      >
        <Text style={[styles.buttonText, { color: activeFilterCount > 0 ? colors.onPrimary : colors.text }]}>
          Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
        </Text>
      </Pressable>
    </View>
  );
}

export const SearchBar = memo(SearchBarBase);

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  input: { flex: 1, height: 42, borderRadius: 10, paddingHorizontal: 12, borderWidth: StyleSheet.hairlineWidth, fontSize: 15 },
  buttonText: { fontWeight: '600' },
  button: { height: 42, borderRadius: 10, paddingHorizontal: 14, justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
});
