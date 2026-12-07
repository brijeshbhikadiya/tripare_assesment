import { createMaterialTopTabNavigator } from '@react-navigation/material-top-tabs';
import { useLayoutEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { GalleryTab } from './detail/GalleryTab';
import { OverviewTab } from './detail/OverviewTab';
import { TraitsTab } from './detail/TraitsTab';
import { EmptyState } from '../components/EmptyState';
import { withErrorBoundary } from '../components/ErrorBoundary';
import { useBreedDetail } from '../hooks/useBreedDetail';
import type { DetailTabParamList, RootScreenProps } from '../navigation/types';
import { useAppTheme } from '../theme/theme';

const Tab = createMaterialTopTabNavigator<DetailTabParamList>();

// Each tab gets its own boundary: a broken gallery image payload can't blank the Overview.
const SafeOverview = withErrorBoundary(OverviewTab, 'Overview');
const SafeTraits = withErrorBoundary(TraitsTab, 'Traits');
const SafeGallery = withErrorBoundary(GalleryTab, 'Gallery');

export function BreedDetailScreen({ route, navigation }: RootScreenProps<'BreedDetail'>) {
  const { breedId, name } = route.params;
  const { colors } = useAppTheme();
  const { breed, isRefreshing, refreshFailed } = useBreedDetail(breedId);

  useLayoutEffect(() => {
    navigation.setOptions({ title: breed?.name ?? name });
  }, [navigation, breed?.name, name]);

  if (breed === null) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.background }]}>
        <EmptyState
          loading={isRefreshing}
          title={isRefreshing ? 'Loading breed…' : 'Breed not available offline'}
          message={isRefreshing ? undefined : 'Connect to the internet to load this breed.'}
        />
      </View>
    );
  }

  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      {refreshFailed ? (
        <Text style={[styles.notice, { color: colors.textMuted }]} accessibilityLiveRegion="polite">
          Couldn&apos;t refresh — showing saved details
        </Text>
      ) : null}
      <Tab.Navigator
        screenOptions={{
          lazy: true,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarIndicatorStyle: { backgroundColor: colors.primary },
          tabBarStyle: { backgroundColor: colors.card },
          tabBarLabelStyle: { fontWeight: '700', textTransform: 'none' },
        }}
      >
        <Tab.Screen name="Overview" component={SafeOverview} initialParams={{ breedId }} />
        <Tab.Screen name="Traits" component={SafeTraits} initialParams={{ breedId }} />
        <Tab.Screen name="Gallery" component={SafeGallery} initialParams={{ breedId }} />
      </Tab.Navigator>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  notice: { fontSize: 12, textAlign: 'center', paddingVertical: 4 },
});
