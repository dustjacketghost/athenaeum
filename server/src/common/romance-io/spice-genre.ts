const SPICE_GENRE = /^Spice: ([0-5](?:\.\d+)?)\/5 - (.+)$/i;

/** Romance.io's provider sends the spice level as a genre, "Spice: 4/5 - Explicit open door". */
export function parseSpiceGenre(genre: string): { level: number; label: string } | null {
  const match = SPICE_GENRE.exec(genre.trim());
  if (!match) return null;
  const level = Number(match[1]);
  return level <= 5 ? { level, label: match[2].trim() } : null;
}

/** The level is not a genre: left in, each level becomes a tag, or a word waiting for a decision. */
export function withoutSpiceGenres(genres: string[] | undefined): string[] | undefined {
  const kept = genres?.filter((genre) => parseSpiceGenre(genre) === null);
  return kept?.length ? kept : undefined;
}
