import type {
  AudiobookshelfHistoryImportPayload,
  ReadHistoryImportPreview,
  ReadHistoryImportResult,
  StorygraphHistoryImportPayload,
} from '@bookorbit/types'
import { api } from '@/lib/api'
import { readApiErrorDetail } from '@/lib/api-error'

export class ReadHistoryImportError extends Error {
  constructor(readonly detail: string | null) {
    super(detail ?? 'Read history import failed')
  }
}

async function post<T>(path: string, payload: unknown): Promise<T> {
  const res = await api(`/api/v1/read-history-import/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) throw new ReadHistoryImportError(await readApiErrorDetail(res))
  return res.json() as Promise<T>
}

export function previewStorygraphImport(payload: StorygraphHistoryImportPayload): Promise<ReadHistoryImportPreview> {
  return post('storygraph/preview', payload)
}

export function applyStorygraphImport(payload: StorygraphHistoryImportPayload): Promise<ReadHistoryImportResult> {
  return post('storygraph/apply', payload)
}

export function previewAudiobookshelfImport(payload: AudiobookshelfHistoryImportPayload): Promise<ReadHistoryImportPreview> {
  return post('audiobookshelf/preview', payload)
}

export function applyAudiobookshelfImport(payload: AudiobookshelfHistoryImportPayload): Promise<ReadHistoryImportResult> {
  return post('audiobookshelf/apply', payload)
}
