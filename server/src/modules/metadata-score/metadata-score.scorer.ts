import { Injectable } from '@nestjs/common';
import {
  hasRealAudiobookChapters,
  isPositiveSeriesIndex,
  metadataScoreFromWeights,
  seriesFieldsApply,
  seriesTotalApplies,
  type MetadataScoreField,
  type MetadataScoreWeights,
} from '@bookorbit/types';

/**
 * Fork. Raise this whenever a change alters what a book scores (a rule, a field, a rule's `applies`). On the next start
 * the server sees stored scores were worked out with older rules and recalculates every book by itself.
 */
export const METADATA_SCORE_RULES_VERSION = 2;

export type ScoreData = {
  title: string | null;
  subtitle: string | null;
  description: string | null;
  isbn10: string | null;
  isbn13: string | null;
  publisher: string | null;
  publishedYear: number | null;
  /** Fork. The edition's own name, and the year the work first came out. */
  editionName: string | null;
  originalPublishedYear: number | null;
  language: string | null;
  pageCount: number | null;
  seriesName: string | null;
  seriesIndex: string | null;
  /** Fork. The main series' total (the "of" number) and kind; the total is shared by every book in the series. */
  seriesTotal: number | null;
  seriesKind: string | null;
  rating: number | null;
  coverSource: string | null;
  googleBooksId: string | null;
  goodreadsId: string | null;
  amazonId: string | null;
  hardcoverId: string | null;
  openLibraryId: string | null;
  itunesId: string | null;
  koboId: string | null;
  aladinId: string | null;
  authorCount: number;
  genreCount: number;
  tagCount: number;
  /** Fork. How many book sites have a rating stored for the book; this is what the "Community rating" field scores. */
  communityRatingCount: number;
  /** Fork. How many book sites list the book with no ratings yet (a stored 0); the field is not scored when only those exist. */
  unratedCommunityRatingCount: number;
  /** Fork. The stored audiobook chapter list's length, and how many of its titles are bare track numbers. */
  chapterCount: number;
  numberedChapterCount: number;
  /** Fork. Where the chapter list came from; a checked list counts even when its titles are bare numbers. */
  chaptersSource: string | null;
  /** Fork. Whether the book has an M4B file; audiobook chapters are only scored when it does. */
  hasM4b: boolean;
  /** Fork. Whether the book has an audio file and no ebook or comic file; page count is not scored when it does. */
  audioOnly: boolean;
  /** Fork. Whether the book has an audiobook file; narrators are only scored when it does. */
  hasAudio: boolean;
  narratorCount: number;
  /** Fork. Whether the book has an age group. */
  hasAgeGroup: boolean;
};

type ScoreRuleKind = 'string' | 'positive-number' | 'count' | 'series-index' | 'flag';
type ScoreRule = {
  kind: ScoreRuleKind;
  value: (data: ScoreData) => string | number | boolean | null;
  /** Fork. A field that does not apply to a book is left out of its score, denominator included. */
  applies?: (data: ScoreData) => boolean;
};

const SCORE_RULES: Record<MetadataScoreField, ScoreRule> = {
  title: { kind: 'string', value: (data) => data.title },
  subtitle: { kind: 'string', value: (data) => data.subtitle },
  description: { kind: 'string', value: (data) => data.description },
  coverSource: { kind: 'string', value: (data) => data.coverSource },
  genres: { kind: 'count', value: (data) => data.genreCount },
  ageGroup: { kind: 'flag', value: (data) => data.hasAgeGroup },
  narrators: { kind: 'count', value: (data) => data.narratorCount, applies: (data) => data.hasAudio },
  isbn13: { kind: 'string', value: (data) => data.isbn13 },
  publisher: { kind: 'string', value: (data) => data.publisher },
  publishedYear: { kind: 'positive-number', value: (data) => data.publishedYear },
  editionName: { kind: 'string', value: (data) => data.editionName },
  originalPublishedYear: { kind: 'positive-number', value: (data) => data.originalPublishedYear },
  language: { kind: 'string', value: (data) => data.language },
  isbn10: { kind: 'string', value: (data) => data.isbn10 },
  pageCount: { kind: 'positive-number', value: (data) => data.pageCount, applies: (data) => !data.audioOnly },
  rating: {
    kind: 'count',
    value: (data) => data.communityRatingCount,
    applies: (data) => data.communityRatingCount > 0 || data.unratedCommunityRatingCount === 0,
  },
  seriesName: { kind: 'string', value: (data) => data.seriesName, applies: (data) => seriesFieldsApply(data.seriesName) },
  seriesIndex: { kind: 'series-index', value: (data) => data.seriesIndex, applies: (data) => seriesFieldsApply(data.seriesName) },
  seriesTotal: {
    kind: 'positive-number',
    value: (data) => data.seriesTotal,
    applies: (data) => seriesTotalApplies(data.seriesName, data.seriesKind),
  },
  tags: { kind: 'count', value: (data) => data.tagCount },
  authors: { kind: 'count', value: (data) => data.authorCount },
  googleBooksId: { kind: 'string', value: (data) => data.googleBooksId },
  goodreadsId: { kind: 'string', value: (data) => data.goodreadsId },
  amazonId: { kind: 'string', value: (data) => data.amazonId },
  hardcoverId: { kind: 'string', value: (data) => data.hardcoverId },
  openLibraryId: { kind: 'string', value: (data) => data.openLibraryId },
  itunesId: { kind: 'string', value: (data) => data.itunesId },
  koboId: { kind: 'string', value: (data) => data.koboId },
  aladinId: { kind: 'string', value: (data) => data.aladinId },
  audiobookChapters: {
    kind: 'flag',
    value: (data) => hasRealAudiobookChapters(data.chapterCount, data.numberedChapterCount, data.chaptersSource),
    applies: (data) => data.hasM4b,
  },
};

@Injectable()
export class MetadataScoreScorer {
  compute(data: ScoreData, weights: MetadataScoreWeights): number {
    let earned = 0;
    let total = 0;

    for (const [field, rawWeight] of Object.entries(weights) as [MetadataScoreField, number][]) {
      const weight = Number(rawWeight);
      if (!Number.isFinite(weight) || weight <= 0) continue;
      const rule = SCORE_RULES[field];
      if (!rule || (rule.applies && !rule.applies(data))) continue;
      total += weight;

      if (this.hasValue(rule, data)) {
        earned += weight;
      }
    }

    return metadataScoreFromWeights(earned, total);
  }

  private hasValue(rule: ScoreRule, data: ScoreData): boolean {
    const raw = rule.value(data);

    switch (rule.kind) {
      case 'string':
        return typeof raw === 'string' && raw.trim().length > 0;
      case 'count':
      case 'positive-number':
        return typeof raw === 'number' && raw > 0;
      case 'series-index':
        return typeof raw === 'string' && isPositiveSeriesIndex(raw);
      case 'flag':
        return raw === true;
    }
  }
}
