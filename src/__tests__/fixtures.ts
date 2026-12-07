import type { BreedSummary } from '../domain/types';

/** Build a JSON:API breed resource like the Dog API returns. */
export function rawBreed(id: string, name: string, extra: Record<string, unknown> = {}, groupId = 'g-hound'): unknown {
  return {
    id,
    type: 'breed',
    attributes: {
      name,
      description: `${name} description`,
      life: { min: 10, max: 12 },
      male_weight: { min: 20, max: 24 },
      female_weight: { min: 18, max: 22 },
      hypoallergenic: false,
      ...extra,
    },
    relationships: { group: { data: { id: groupId, type: 'group' } } },
  };
}

export function breedsPage(page: number, ids: string[], last = 6, records = 283): unknown {
  return {
    data: ids.map((id) => rawBreed(id, `Breed ${id}`)),
    meta: { pagination: { current: page, next: page < last ? page + 1 : null, last, records } },
    links: { self: `https://dogapi.dog/api/v2/breeds?page[number]=${page}` },
  };
}

export function summary(partial: Partial<BreedSummary> & Pick<BreedSummary, 'id' | 'name'>): BreedSummary {
  return {
    searchText: partial.name.toLowerCase(),
    groupId: 'g-hound',
    sizeBand: 'medium',
    coatLength: 'short',
    hypoallergenic: false,
    goodWithChildren: 3,
    goodWithDogs: 3,
    goodWithStrangers: 3,
    temperamentKeys: [],
    thumbUrl: null,
    metaLine: '',
    ...partial,
  };
}
