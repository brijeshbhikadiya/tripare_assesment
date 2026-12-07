import { DarkTheme, DefaultTheme, type Theme } from '@react-navigation/native';
import { useMemo } from 'react';
import { useColorScheme } from 'react-native';

export interface AppColors {
  background: string;
  card: string;
  pressed: string;
  text: string;
  textMuted: string;
  border: string;
  primary: string;
  onPrimary: string;
  chip: string;
  chipActive: string;
  success: string;
  warning: string;
  danger: string;
  info: string;
  bannerText: string;
  skeleton: string;
}

const light: AppColors = {
  background: '#F6F7F9',
  card: '#FFFFFF',
  pressed: '#EEF0F4',
  text: '#14171F',
  textMuted: '#5B6472',
  border: '#E2E5EA',
  primary: '#2F6FEB',
  onPrimary: '#FFFFFF',
  chip: '#EEF0F4',
  chipActive: '#2F6FEB',
  success: '#1F8A4C',
  warning: '#B26A00',
  danger: '#C62828',
  info: '#2F6FEB',
  bannerText: '#FFFFFF',
  skeleton: '#E2E5EA',
};

const dark: AppColors = {
  background: '#0E1116',
  card: '#171B22',
  pressed: '#20252E',
  text: '#ECEFF4',
  textMuted: '#9AA3B2',
  border: '#272D38',
  primary: '#6C9BFF',
  onPrimary: '#0E1116',
  chip: '#232934',
  chipActive: '#6C9BFF',
  success: '#4CC38A',
  warning: '#F0A43A',
  danger: '#FF6B6B',
  info: '#6C9BFF',
  bannerText: '#0E1116',
  skeleton: '#232934',
};

export interface AppTheme {
  isDark: boolean;
  colors: AppColors;
  navigation: Theme;
}

export function useAppTheme(): AppTheme {
  const isDark = useColorScheme() === 'dark';
  return useMemo(() => {
    const colors = isDark ? dark : light;
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      isDark,
      colors,
      navigation: {
        ...base,
        colors: { ...base.colors, background: colors.background, card: colors.card, text: colors.text, border: colors.border, primary: colors.primary },
      },
    };
  }, [isDark]);
}
