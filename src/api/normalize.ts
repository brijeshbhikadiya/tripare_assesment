/**
 * Raw (untrusted, JSON:API) → domain model.
 * Every field is optional and defensively coerced: the source data is messy
 * (string numbers, reversed ranges, missing variants, comma-joined name lists...).
 * A record without an id or name is dropped (counted by the caller), never crashes the app.
 */
import { COAT_LABEL, SIZE_LABEL } from '../domain/constants';
import { shortGroupName } from '../domain/filtering';
import { deriveCoatLength, deriveSizeBand } from '../domain/size';
import { TRAIT_KEYS, type Breed, type BreedGroup, type BreedImage, type BreedSummary, type Traits } from '../domain/types';
import { formatRange, normalizeSearchText } from '../utils/format';
import {
  asBoolean,
  asNumber,
  asRange,
  asString,
  asStringArray,
  firstDefined,
  getPath,
  isHttpUrl,
  isRecord,
} from '../utils/guards';

const MAX_IMAGES_PER_BREED = 9;

const ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', '#39': "'" };

/** Real data contains HTML-escaped text, e.g. author "Alfredo&amp;Sara Aguirre". */
export function decodeEntities(text: string | null): string | null {
  if (text === null) return null;
  return text.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (match, code: string) => {
    const lower = code.toLowerCase();
    if (lower.startsWith('#x')) return String.fromCodePoint(Number.parseInt(lower.slice(2), 16));
    if (lower.startsWith('#')) return String.fromCodePoint(Number.parseInt(lower.slice(1), 10));
    return ENTITIES[lower] ?? match;
  });
}

const capitalize = (s: string): string => (s.length === 0 ? s : s.charAt(0).toUpperCase() + s.slice(1));

/** "wikimedia_commons" → "Wikimedia Commons"; a URL → its host. */
export function sourceLabel(raw: string | null): string | null {
  if (raw === null) return null;
  if (/^https?:\/\//i.test(raw)) {
    const host = /^https?:\/\/(?:www\.)?([^/]+)/i.exec(raw)?.[1];
    return host ?? raw;
  }
  return raw
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map(capitalize)
    .join(' ');
}

const firstUrl = (source: unknown, paths: readonly (readonly string[])[]): string | null => {
  for (const p of paths) {
    const v = getPath(source, p);
    if (isHttpUrl(v)) return v.trim();
  }
  return null;
};

const camel = (snake: string): string => snake.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

function normalizeTraits(source: unknown): Traits {
  const traits: Traits = {};
  for (const key of TRAIT_KEYS) {
    const value = asNumber(firstDefined(source, [[key], [camel(key)]]));
    if (value === null) continue;
    // exercise_minutes is minutes/day; every other trait is a 1–5 score. Clamp garbage.
    traits[key] = key === 'exercise_minutes' ? Math.min(Math.max(value, 0), 600) : Math.min(Math.max(value, 0), 5);
  }
  return traits;
}

/** A variant may be a URL string or an object like { url, width, height }. */
function variantUrl(value: unknown): string | null {
  if (isHttpUrl(value)) return value.trim();
  const nested = getPath(value, ['url']);
  return isHttpUrl(nested) ? nested.trim() : null;
}

function pickVariant(raw: unknown, name: 'thumb' | 'medium' | 'large'): string | null {
  const aliases: Record<typeof name, string[]> = {
    thumb: ['thumb', 'thumbnail', 'small'],
    medium: ['medium', 'regular'],
    large: ['large', 'full', 'original'],
  };
  for (const alias of aliases[name]) {
    for (const container of [[], ['urls'], ['sizes'], ['variants']]) {
      const url = variantUrl(getPath(raw, [...container, alias]));
      if (url !== null) return url;
    }
  }
  return null;
}

export function normalizeImage(raw: unknown, index: number): BreedImage | null {
  if (isHttpUrl(raw)) {
    const url = raw.trim();
    return { id: `img-${index}`, thumb: url, medium: url, large: url, author: null, license: null, licenseUrl: null, source: null, sourceUrl: null };
  }
  if (!isRecord(raw)) return null;

  const thumb = pickVariant(raw, 'thumb');
  const medium = pickVariant(raw, 'medium');
  const large = pickVariant(raw, 'large');
  const single = variantUrl(raw.url);
  const any = thumb ?? medium ?? large ?? single;
  if (any === null) return null;

  return {
    id: asString(raw.id) ?? `img-${index}`,
    // Fill missing variants with the nearest available size (never an empty URL).
    thumb: thumb ?? medium ?? single ?? any,
    medium: medium ?? large ?? single ?? any,
    large: large ?? medium ?? single ?? any,
    author: decodeEntities(asString(firstDefined(raw, [['attribution', 'author'], ['author'], ['credit'], ['photographer']]))),
    license: decodeEntities(asString(firstDefined(raw, [['attribution', 'license'], ['license'], ['license_name']]))),
    licenseUrl: firstUrl(raw, [['attribution', 'license_url'], ['license_url']]),
    // Real API: attribution.source = "wikimedia_commons" (a label), attribution.source_url = the link.
    source: sourceLabel(asString(firstDefined(raw, [['attribution', 'source'], ['source'], ['attribution', 'source_url'], ['source_url']]))),
    sourceUrl: firstUrl(raw, [['attribution', 'source_url'], ['source_url'], ['attribution', 'url'], ['source'], ['attribution', 'source']]),
  };
}

function normalizeImages(raw: unknown): BreedImage[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: BreedImage[] = [];
  raw.forEach((item, index) => {
    const image = normalizeImage(item, index);
    if (image === null || seen.has(image.medium)) return;
    seen.add(image.medium);
    out.push(image);
  });
  return out.slice(0, MAX_IMAGES_PER_BREED);
}

/**
 * @param resource a JSON:API resource object: { id, type, attributes, relationships }
 * @param groupFallback breedId → groupId map built from /groups (used if the breed lacks the relationship)
 */
export function normalizeBreed(resource: unknown, groupFallback?: ReadonlyMap<string, string>): Breed | null {
  if (!isRecord(resource)) return null;
  const attrs = isRecord(resource.attributes) ? resource.attributes : resource; // tolerate flat shape
  const id = asString(resource.id);
  const name = asString(attrs.name);
  if (id === null || name === null) return null;

  const groupId =
    asString(getPath(resource, ['relationships', 'group', 'data', 'id'])) ??
    asString(attrs.group_id) ??
    groupFallback?.get(id) ??
    null;

  const coatLengthRaw = asString(firstDefined(attrs, [['coat', 'length'], ['coat_length'], ['coat']]));
  const coatTypeRaw = asString(firstDefined(attrs, [['coat', 'type'], ['coat_type']]));
  const traitsSource = firstDefined(attrs, [['traits'], ['characteristics']]) ?? attrs;

  return {
    id,
    name,
    description: asString(attrs.description),
    otherNames: asStringArray(firstDefined(attrs, [['other_names'], ['otherNames'], ['aliases']])),
    groupId,
    life: asRange(firstDefined(attrs, [['life'], ['life_span'], ['lifespan']])),
    maleWeight: asRange(firstDefined(attrs, [['male_weight'], ['weight', 'male']])),
    femaleWeight: asRange(firstDefined(attrs, [['female_weight'], ['weight', 'female']])),
    maleHeight: asRange(firstDefined(attrs, [['male_height'], ['height', 'male']])),
    femaleHeight: asRange(firstDefined(attrs, [['female_height'], ['height', 'female']])),
    hypoallergenic: asBoolean(attrs.hypoallergenic),
    coatLength: deriveCoatLength(coatLengthRaw, coatTypeRaw),
    coatType: coatTypeRaw,
    coatColors: asStringArray(firstDefined(attrs, [['coat', 'colors'], ['coat_colors'], ['colors']])).map(capitalize),
    origin: {
      era: asString(firstDefined(attrs, [['origin', 'era'], ['era']])),
      region: asString(firstDefined(attrs, [['origin', 'region'], ['region']])),
      country: asString(firstDefined(attrs, [['origin', 'country'], ['country'], ['origin']])),
    },
    kennelClubs: asStringArray(firstDefined(attrs, [['kennel_clubs'], ['recognized_by'], ['kennelClubs']])),
    traits: normalizeTraits(traitsSource),
    // Source casing is inconsistent ("alert" vs "Alert"); normalise for display, dedupe case-insensitively.
    temperament: asStringArray(firstDefined(attrs, [['temperament'], ['temperaments'], ['traits', 'temperament']])).map(capitalize),
    images: normalizeImages(firstDefined(attrs, [['images'], ['photos']])),
  };
}

export function normalizeGroup(resource: unknown): BreedGroup | null {
  if (!isRecord(resource)) return null;
  const attrs = isRecord(resource.attributes) ? resource.attributes : resource;
  const id = asString(resource.id);
  const rawName = asString(attrs.name);
  if (id === null || rawName === null) return null;
  // Real API names are "Herding Group", "Miscellaneous Class"; the brief (and our UI) use "Herding"...
  const name = shortGroupName(rawName);
  const related = getPath(resource, ['relationships', 'breeds', 'data']);
  const breedIds = Array.isArray(related)
    ? related.map((r) => asString(getPath(r, ['id']))).filter((x): x is string => x !== null)
    : [];
  return { id, name, breedIds };
}

/** Pre-compute everything a list row needs, once per breed (not once per render). */
export function toSummary(breed: Breed): BreedSummary {
  const sizeBand = deriveSizeBand(breed);
  const parts = [SIZE_LABEL[sizeBand]];
  if (breed.coatLength !== 'unknown') parts.push(`${COAT_LABEL[breed.coatLength]} coat`);
  if (breed.life.min !== null || breed.life.max !== null) parts.push(formatRange(breed.life, 'yrs'));

  return {
    id: breed.id,
    name: breed.name,
    searchText: normalizeSearchText([breed.name, ...breed.otherNames].join(' ')),
    groupId: breed.groupId,
    sizeBand,
    coatLength: breed.coatLength,
    hypoallergenic: breed.hypoallergenic,
    goodWithChildren: breed.traits.good_with_children ?? null,
    goodWithDogs: breed.traits.good_with_dogs ?? null,
    goodWithStrangers: breed.traits.good_with_strangers ?? null,
    temperamentKeys: breed.temperament.map(t => t.toLowerCase()),
    thumbUrl: breed.images[0]?.thumb ?? null,
    metaLine: parts.join(' · '),
  };
}
