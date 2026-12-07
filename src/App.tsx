import { NavigationContainer } from '@react-navigation/native';
import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect } from 'react';
import { ActivityIndicator, StatusBar, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { queryClient } from './api/queryClient';
import { ErrorBoundary } from './components/ErrorBoundary';
import { RootNavigator } from './navigation/RootNavigator';
import { useBreedStore } from './store/breedStore';
import { bootstrap } from './sync/bootstrap';
import { useSyncLifecycle } from './sync/useSyncLifecycle';
import { useAppTheme } from './theme/theme';

export default function App() {
  const theme = useAppTheme();
  const hydrated = useBreedStore((s) => s.hydrated);

  useEffect(() => {
    void bootstrap(); // SQLite → store; never throws
  }, []);
  useSyncLifecycle(); // starts after hydration: launch / reconnect / foreground syncs

  return (
    <ErrorBoundary label="App">
      <QueryClientProvider client={queryClient}>
        <SafeAreaProvider>
          <NavigationContainer theme={theme.navigation}>
            <StatusBar barStyle={theme.isDark ? 'light-content' : 'dark-content'} />
            {hydrated ? (
              <RootNavigator />
            ) : (
              <View style={[styles.splash, { backgroundColor: theme.colors.background }]}>
                <ActivityIndicator color={theme.colors.primary} accessibilityLabel="Loading saved breeds" />
              </View>
            )}
          </NavigationContainer>
        </SafeAreaProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({ splash: { flex: 1, alignItems: 'center', justifyContent: 'center' } });
