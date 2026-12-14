import { constants } from 'fs';
import { open } from 'fs/promises';
import { basename, join } from 'path';

/** Audiobookshelf's metadata file, and the copy BookOrbit keeps of it before writing its own. */
const FOLDER_METADATA_FILES = ['metadata.json.bak', 'metadata.json'] as const;
const FOLDER_METADATA_MAX_BYTES = 2 * 1024 * 1024;
/** "03. Title", "1.5 - Title": the series position a folder name leads with. */
const LEADING_POSITION = /^\d+(?:\.\d+)?\s*[.\-_]\s+/;
/** The longest title and subtitle (book_metadata) and author name (authors) the database holds. */
const MAX_TITLE_LENGTH = 1000;
const MAX_AUTHOR_LENGTH = 500;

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
  const title = fitting(basename(bookFolder).replace(LEADING_POSITION, '').trim(), MAX_TITLE_LENGTH);
  return title ? { source: 'folder_name', title, subtitle: null, description: null, authors: [] } : null;
}

async function readFolderMetadata(path: string): Promise<IdentityFallback | null> {
  try {
    const content = await readSmallFile(path);
    if (content === null) return null;
    const raw: unknown = JSON.parse(content);
    if (!isRecord(raw)) return null;
    const title = fitting(text(raw.title), MAX_TITLE_LENGTH);
    if (!title) return null;
    return {
      source: 'folder_metadata',
      title,
      subtitle: fitting(text(raw.subtitle), MAX_TITLE_LENGTH),
      description: text(raw.description),
      authors: Array.isArray(raw.authors)
        ? raw.authors.map((name) => fitting(text(name), MAX_AUTHOR_LENGTH)).filter((name): name is string => name !== null)
        : [],
    };
  } catch {
    return null;
  }
}

/**
 * A link is not followed, a pipe is not waited on, and no more than the size limit is ever read,
 * even if the file grows meanwhile.
 */
async function readSmallFile(path: string): Promise<string | null> {
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    if (!(await handle.stat()).isFile()) return null;
    const buffer = Buffer.alloc(FOLDER_METADATA_MAX_BYTES + 1);
    let total = 0;
    while (total < buffer.length) {
      const { bytesRead } = await handle.read(buffer, total, buffer.length - total, total);
      if (bytesRead === 0) break;
      total += bytesRead;
    }
    return total > FOLDER_METADATA_MAX_BYTES ? null : buffer.toString('utf8', 0, total);
  } finally {
    await handle.close();
  }
}

/** A value the database cannot hold is left out, so the next source can still be used. */
function fitting(value: string | null, maxLength: number): string | null {
  return value !== null && value.length <= maxLength ? value : null;
}

/** PostgreSQL text cannot hold a NUL character, so such a value is treated as missing. */
function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() && !value.includes('\0') ? value.trim() : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
