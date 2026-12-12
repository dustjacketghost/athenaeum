import { VERSION } from './config.ts';
import { SITE_URL } from './mapper.ts';

/** What BookOrbit reads from `GET /provider/info`. The key must never change: stored ids are filed under it. */
export const PROVIDER_INFO = {
  name: 'AudiobookDB',
  key: 'audiobookdb',
  version: VERSION,
  avatarUrl: `${SITE_URL}/favicon.ico`,
  color: '#c2410c',
  mediaTypes: ['audiobook'],
  lookup: true,
  searchParams: ['limit'],
  supportedFields: [
    'title',
    'subtitle',
    'description',
    'audioCover',
    'authors',
    'narrators',
    'publisher',
    'publishedYear',
    'language',
    'seriesName',
    'seriesIndex',
    'genres',
  ],
  bookUrlTemplate: `${SITE_URL}/releases/{id}`,
  idMaxLength: 64,
  // Each search opens several AudiobookDB records, so BookOrbit sends one at a time.
  rateLimit: { maxConcurrency: 1, minIntervalMs: 1000 },
  coverShape: 'square',
  authenticationRequired: false,
} as const;
