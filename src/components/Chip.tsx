import { memo } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { useAppTheme } from '../theme/theme';

interface Props {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  /** 'checkbox' for multi-select, 'radio' for single-select groups */
  role?: 'checkbox' | 'radio' | 'text';
  testID?: string;
}

function ChipBase({ label, selected = false, onPress, role = 'checkbox', testID }: Props) {
  const { colors } = useAppTheme();
  const interactive = onPress !== undefined;
  return (
    <Pressable
      testID={testID}
      disabled={!interactive}
      onPress={onPress}
      hitSlop={4}
      accessibilityRole={interactive ? role : 'text'}
      accessibilityState={interactive ? { checked: selected } : undefined}
      accessibilityLabel={label}
      style={[styles.chip, { backgroundColor: selected ? colors.chipActive : colors.chip }]}
    >
      <Text style={[styles.label, { color: selected ? colors.onPrimary : colors.text }]}>{label}</Text>
    </Pressable>
  );
}

export const Chip = memo(ChipBase);

const styles = StyleSheet.create({
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, minHeight: 32, justifyContent: 'center' },
  label: { fontSize: 13, fontWeight: '600' },
});
