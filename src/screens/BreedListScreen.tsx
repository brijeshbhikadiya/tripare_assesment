import { FlashList, type FlashListRef, type ListRenderItem } from '@shopify/flash-list';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';

import { BreedRow } from '../components/BreedRow';
import { EmptyState } from '../components/EmptyState';
import { FilterSheet } from '../components/FilterSheet';
import { SearchBar } from '../components/SearchBar';
import { SectionHeader } from '../components/SectionHeader';
import { SyncBanner } from '../components/SyncBanner';
import { env } from '../config/env';
import { buildListItems, countActiveFilters, filterBreeds, type ListItem } from '../domain/filtering';
import type { BreedSummary } from '../domain/types';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useScrollBenchmark } from '../hooks/useScrollBenchmark';
import { reportListInteractive } from '../perf/startup';
import type { RootScreenProps } from '../navigation/types';
import { useBreedStore } from '../store/breedStore';
import { useFilterStore } from '../store/filterStore';
import { requestSync } from '../sync/syncEngine';
import { useAppTheme } from '../theme/theme';

const SEARCH_DEBOUNCE_MS = 250;

// Stable module-level functions: no new closures per render for FlashList to compare.
const keyExtractor = (item: ListItem): string => item.key;
const getItemType = (item: ListItem): ListItem['type'] => item.type;

export function BreedListScreen({ navigation }: RootScreenProps<'BreedList'>) {
  const { colors } = useAppTheme();
  const { allIds, summariesById, groupsById, isSyncing, isOnline } = useBreedStore(
    useShallow((s) => ({
      allIds: s.allIds,
      summariesById: s.summariesById,
      groupsById: s.groupsById,
      isSyncing: s.sync.isSyncing,
      isOnline: s.network.isOnline,
    })),
  );
  const query = useFilterStore((s) => s.query);
  const setQuery = useFilterStore((s) => s.setQuery);
  const filters = useFilterStore((s) => s.filters);
  const clearFilters = useFilterStore((s) => s.clearFilters);
  const debouncedQuery = useDebouncedValue(query, SEARCH_DEBOUNCE_MS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const listRef = useRef<FlashListRef<ListItem>>(null);
  const benchmark = useScrollBenchmark(listRef);

  // Derived data — each step memoized on its real inputs only.
  const summaries = useMemo(
    () => allIds.map((id) => summariesById[id]).filter((s): s is BreedSummary => s !== undefined),
    [allIds, summariesById],
  );
  const filtered = useMemo(() => filterBreeds(summaries, filters, debouncedQuery), [summaries, filters, debouncedQuery]);
  const { items, stickyHeaderIndices } = useMemo(() => buildListItems(filtered, groupsById), [filtered, groupsById]);
  const activeFilterCount = countActiveFilters(filters);

  const { startBenchmark, isBenchmarkRunning } = benchmark;
  useLayoutEffect(() => {
    navigation.setOptions({
      title: `Dog Breeds (${filtered.length})`,
      headerRight: env.enableBenchmark
        ? () => (
            <Pressable
              testID="run-benchmark"
              onPress={startBenchmark}
              disabled={isBenchmarkRunning}
              accessibilityRole="button"
              accessibilityLabel="Run scroll benchmark"
            >
              <Text style={[styles.headerButton, { color: colors.primary }]}>
                {isBenchmarkRunning ? 'Running…' : 'Benchmark'}
              </Text>
            </Pressable>
          )
        : undefined,
    });
  }, [navigation, filtered.length, startBenchmark, isBenchmarkRunning, colors.primary]);

  const openBreed = useCallback(
    (breedId: string, name: string) => navigation.navigate('BreedDetail', { breedId, name }),
    [navigation],
  );

  const renderItem: ListRenderItem<ListItem> = useCallback(
    ({ item }) =>
      item.type === 'header' ? <SectionHeader title={item.title} count={item.count} /> : <BreedRow summary={item.summary} onPress={openBreed} />,
    [openBreed],
  );

  const onRefresh = useCallback(async () => {
    if (isOnline === false) return; // banner already explains we're offline
    setManualRefreshing(true);
    try {
      await requestSync('manual');
    } finally {
      setManualRefreshing(false);
    }
  }, [isOnline]);

  const hasData = allIds.length > 0;
  const onListLoad = useCallback(
    ({ elapsedTimeInMs }: { elapsedTimeInMs: number }) => {
      reportListInteractive(elapsedTimeInMs, items.length);
    },
    [items.length],
  );

  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <SyncBanner />
      <SearchBar value={query} onChangeText={setQuery} activeFilterCount={activeFilterCount} onOpenFilters={() => setFiltersOpen(true)} />
      {benchmark.summary !== null ? (
        <Pressable
          testID="benchmark-result"
          onPress={benchmark.clearSummary}
          accessibilityRole="button"
          accessibilityLabel="Dismiss benchmark result"
          style={[styles.benchmark, { backgroundColor: benchmark.summary.passed ? colors.success : colors.danger }]}
        >
          <Text style={[styles.benchmarkText, { color: colors.bannerText }]}>
            {benchmark.summary.passed ? 'PASS' : 'BELOW TARGET'} · avg {benchmark.summary.averageFps ?? '–'} fps · min{' '}
            {benchmark.summary.minFps ?? '–'} fps (tap to dismiss)
          </Text>
        </Pressable>
      ) : null}
      <FlashList
        ref={listRef}
        testID="breed-list"
        data={items}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        getItemType={getItemType}
        stickyHeaderIndices={stickyHeaderIndices}
        drawDistance={600}
        onLoad={onListLoad}
        refreshing={manualRefreshing}
        onRefresh={() => void onRefresh()}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          !hasData ? (
            <EmptyState
              loading={isSyncing}
              title={isSyncing ? 'Downloading breeds…' : 'No breeds cached yet'}
              message={isOnline === false ? 'Connect to the internet once to download all breeds for offline use.' : undefined}
              actionLabel={!isSyncing && isOnline !== false ? 'Retry' : undefined}
              onAction={() => void requestSync('manual')}
            />
          ) : (
            <EmptyState
              title="No breeds match"
              message="Try a different search or relax a filter."
              actionLabel={activeFilterCount > 0 ? 'Clear filters' : undefined}
              onAction={clearFilters}
            />
          )
        }
      />
      <FilterSheet visible={filtersOpen} resultCount={filtered.length} onClose={() => setFiltersOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headerButton: { fontWeight: '700', fontSize: 15 },
  benchmark: { paddingHorizontal: 16, paddingVertical: 8 },
  benchmarkText: { fontWeight: '700', fontSize: 13 },
});
