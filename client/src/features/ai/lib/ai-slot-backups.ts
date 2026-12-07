import type { AiModelPrices, AiSlotBackup } from '@bookorbit/types'

/** Fork: a backup model as the slot editor holds it, the connection as the select's string value. */
export interface AiBackupDraft {
  connectionId: string
  model: string
  prices: AiModelPrices | null
  maxOutputTokens: number | null
}

export function backupDrafts(backups: readonly AiSlotBackup[] | undefined): AiBackupDraft[] {
  return (backups ?? []).map((backup) => ({
    connectionId: String(backup.connectionId),
    model: backup.model,
    prices: backup.prices,
    maxOutputTokens: backup.maxOutputTokens,
  }))
}

/** A backup with a provider but no model, or a model but no provider. */
export function backupIncomplete(backup: AiBackupDraft): boolean {
  return !backup.connectionId || !backup.model.trim()
}

/** The same provider and model twice, the slot's own included. */
export function backupRepeats(own: { connectionId: string; model: string }, backups: readonly AiBackupDraft[]): boolean {
  const keys = [own, ...backups]
    .filter((entry) => entry.connectionId && entry.model.trim())
    .map((entry) => `${entry.connectionId}|${entry.model.trim()}`)
  return new Set(keys).size !== keys.length
}

export function backupRequest(backups: readonly AiBackupDraft[]): AiSlotBackup[] {
  return backups.map((backup) => ({
    connectionId: Number(backup.connectionId),
    model: backup.model.trim(),
    prices: backup.prices,
    maxOutputTokens: backup.maxOutputTokens,
  }))
}
