import { readFile, stat } from 'fs/promises';
import { basename, join } from 'path';

/** Audiobookshelf's metadata file, and the copy BookOrbit keeps of it before writing its own. */
const FOLDER_METADATA_FILES = ['metadata.json.bak', 'metadata.json'] as const;
const FOLDER_METADATA_MAX_BYTES = 2 * 1024 * 1024;
/** "03. Title", "1.5 - Title": the series position a folder name leads with. */
const LEADING_POSITION = /^\d+(?:\.\d+)?\s*[.\-_]\s+/;

export interface IdentityFallback {
  source: 'folder_metadata' | 'folder_name';
  title: string;
  subtitle: string | null;
  description: string | null;
  authors: string[];
}

/**
 * Fork: what a book's own folder still says about it when its files carry no title. Its saved
 * metadata comes first, the original kept as metadata.json.bak ahead of the one BookOrbit writes,
 * then the folder's own name. Only a folder that belongs to this one book is read.
 */
export async function readIdentityFallback(bookFolder: string): Promise<IdentityFallback | null> {
  for (const name of FOLDER_METADATA_FILES) {
    const fromFile = await readFolderMetadata(join(bookFolder, name));
    if (fromFile) return fromFile;
  }
  const title = basename(bookFolder).replace(LEADING_POSITION, '').trim();
  return title ? { source: 'folder_name', title, subtitle: null, description: null, authors: [] } : null;
}

async function readFolderMetadata(path: string): Promise<IdentityFallback | null> {
  try {
    const info = await stat(path);
    if (!info.isFile() || info.size > FOLDER_METADATA_MAX_BYTES) return null;
    const raw: unknown = JSON.parse(await readFile(path, 'utf8'));
    if (!isRecord(raw)) return null;
    const title = text(raw.title);
    if (!title) return null;
    return {
      source: 'folder_metadata',
      title,
      subtitle: text(raw.subtitle),
      description: text(raw.description),
      authors: Array.isArray(raw.authors) ? raw.authors.map(text).filter((name): name is string => name !== null) : [],
    };
  } catch {
    return null;
  }
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
