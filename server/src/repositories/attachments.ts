import { getDb } from '../db/sqlite.js'
import type { Env } from '../config/env.js'
import {
  buildStorageKey,
  deleteStoredFile,
  formatFileSizeLabel,
  saveUploadedFileStream,
} from '../services/file-storage.js'

export interface AttachmentRecord {
  id: number
  eventId: number
  name: string
  sizeLabel: string
  mimeType: string
  sizeBytes: number
  storageKey: string | null
  hidden: boolean
}

function mapRow(row: {
  id: number
  event_id: number
  name: string
  size_label: string
  mime_type: string
  size_bytes: number
  storage_key: string | null
  hidden: number
}): AttachmentRecord {
  return {
    id: row.id,
    eventId: row.event_id,
    name: row.name,
    sizeLabel: row.size_label,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    storageKey: row.storage_key,
    hidden: row.hidden === 1,
  }
}

const ATTACHMENT_SELECT = `SELECT id, event_id, name, size_label, mime_type, size_bytes, storage_key, hidden
       FROM event_attachments`

export function listAttachmentsByEvent(eventId: number): AttachmentRecord[] {
  return getDb()
    .prepare(`${ATTACHMENT_SELECT} WHERE event_id = ? ORDER BY id`)
    .all(eventId)
    .map(row => mapRow(row as Parameters<typeof mapRow>[0]))
}

export function findAttachmentById(id: number): AttachmentRecord | null {
  const row = getDb()
    .prepare(`${ATTACHMENT_SELECT} WHERE id = ?`)
    .get(id) as Parameters<typeof mapRow>[0] | undefined
  return row ? mapRow(row) : null
}

function attachmentsLabelForCount(count: number): string {
  if (count <= 0)
    return 'Нет файлов'
  const mod100 = count % 100
  const mod10 = count % 10
  if (mod100 > 10 && mod100 < 20)
    return `${count} файлов`
  if (mod10 === 1)
    return `${count} файл`
  if (mod10 >= 2 && mod10 <= 4)
    return `${count} файла`
  return `${count} файлов`
}

/** Синхронизирует подпись и флаг «есть скрытые файлы» на мероприятии. */
export function refreshEventAttachmentsMeta(eventId: number): void {
  const stats = getDb()
    .prepare(
      `SELECT COUNT(*) AS c,
              COALESCE(SUM(CASE WHEN hidden = 1 THEN 1 ELSE 0 END), 0) AS hidden_c
       FROM event_attachments WHERE event_id = ?`,
    )
    .get(eventId) as { c: number, hidden_c: number }

  getDb()
    .prepare(
      `UPDATE events
       SET attachments_label = ?, attachments_hidden = ?
       WHERE id = ?`,
    )
    .run(
      attachmentsLabelForCount(stats.c),
      stats.hidden_c > 0 ? 1 : 0,
      eventId,
    )
}

export async function addAttachmentFromUpload(
  env: Env,
  eventId: number,
  originalName: string,
  mimeType: string,
  stream: NodeJS.ReadableStream,
  maxBytes: number,
  hidden = false,
): Promise<AttachmentRecord> {
  const storageKey = buildStorageKey(eventId, originalName)

  let sizeBytes = 0
  let head: Buffer = Buffer.alloc(0)

  try {
    const saved = await saveUploadedFileStream(env, storageKey, stream, maxBytes)
    sizeBytes = saved.sizeBytes
    head = saved.head

    const { assertAllowedUploadContent } = await import('../services/file-storage.js')
    await assertAllowedUploadContent(head, mimeType, originalName)
  } catch (error) {
    await deleteStoredFile(env, storageKey)
    throw error
  }

  const sizeLabel = formatFileSizeLabel(sizeBytes)
  const result = getDb()
    .prepare(
      `INSERT INTO event_attachments (
        event_id, name, size_label, storage_key, mime_type, size_bytes, hidden
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(eventId, originalName, sizeLabel, storageKey, mimeType, sizeBytes, hidden ? 1 : 0)

  refreshEventAttachmentsMeta(eventId)

  return findAttachmentById(Number(result.lastInsertRowid))!
}

export function updateAttachmentHidden(id: number, hidden: boolean): AttachmentRecord | null {
  const existing = findAttachmentById(id)
  if (!existing)
    return null

  getDb()
    .prepare('UPDATE event_attachments SET hidden = ? WHERE id = ?')
    .run(hidden ? 1 : 0, id)

  refreshEventAttachmentsMeta(existing.eventId)
  return findAttachmentById(id)
}

export async function deleteAttachment(env: Env, id: number): Promise<boolean> {
  const row = findAttachmentById(id)
  if (!row)
    return false

  await deleteStoredFile(env, row.storageKey)
  getDb().prepare('DELETE FROM event_attachments WHERE id = ?').run(id)
  refreshEventAttachmentsMeta(row.eventId)
  return true
}

export async function deleteAttachmentsForEvent(env: Env, eventId: number): Promise<void> {
  const rows = listAttachmentsByEvent(eventId)
  for (const row of rows)
    await deleteStoredFile(env, row.storageKey)
  getDb().prepare('DELETE FROM event_attachments WHERE event_id = ?').run(eventId)
  refreshEventAttachmentsMeta(eventId)
}
