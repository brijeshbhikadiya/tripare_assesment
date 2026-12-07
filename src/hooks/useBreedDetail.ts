/**
 * Detail screen data: render the cached record instantly, refresh it from
 * GET /breeds/:id in the background when online, persist the fresh copy.
 */
import { useQuery } from '@tanstack/react-query';

import { dogApi } from '../api/client';
import { upsertBreeds } from '../db/breedRepository';
import type { Breed } from '../domain/types';
import { useBreedStore } from '../store/breedStore';

export interface BreedDetailState {
  breed: Breed | null;
  isRefreshing: boolean;
  refreshFailed: boolean;
}

export function useBreedDetail(breedId: string): BreedDetailState {
  const cached = useBreedStore((s) => s.breedsById[breedId]);

  const query = useQuery({
    queryKey: ['breed', breedId],
    queryFn: async ({ signal }): Promise<Breed> => {
      const parsed = await dogApi.fetchBreed(breedId, signal);
      await upsertBreeds([parsed], { detail: true });
      useBreedStore.getState().upsertBreeds([parsed.breed]);
      return parsed.breed;
    },
  });

  return {
    breed: cached ?? query.data ?? null,
    isRefreshing: query.isFetching,
    refreshFailed: query.isError,
  };
}
