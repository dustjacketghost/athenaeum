import { createHash } from 'node:crypto';

import { discoveryWorkKey } from './discovery-work';

/** Fork: how Discover's lists store a work's key, shared with New Releases so a book hidden on one shelf is hidden on both. */
export function discoveryWorkHash(workKey: string): string {
  return createHash('sha256').update(workKey).digest('hex');
}

export function releaseWorkHash(release: { title: string; authors: string[] }): string {
  return discoveryWorkHash(discoveryWorkKey(release.title, release.authors[0] ?? ''));
}
