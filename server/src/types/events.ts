export interface EventAttachmentRow {
  id: number
  name: string
  sizeLabel: string
  mimeType: string
  hasFile: boolean
  /** Файл скрыт: без доступа видно только «Файл скрыт». */
  hidden: boolean
  /** Имя и скачивание скрыты для пользователя без доступа. */
  redacted?: boolean
}

export interface EventRecord {
  id: number
  substituteSlug: string
  eventDate: string
  time: string
  allDay: boolean
  placeLabel: string
  placeAddress: string
  topic: string
  hidden: boolean
  attachmentsHidden: boolean
  completed: boolean
  cancelled: boolean
  createdAt: string | null
  /** CRM id создателя (колонка SQLite organizer_external_id). Не меняется после создания. */
  creatorExternalId: number | null
  attachmentsLabel: string
  detail: Record<string, unknown> | null
  participantIds: number[]
  attachments: EventAttachmentRow[]
}

export interface CreateEventInput {
  substituteSlug: string
  eventDate: string
  time?: string
  allDay?: boolean
  placeLabel?: string
  placeAddress?: string
  topic: string
  hidden?: boolean
  attachmentsHidden?: boolean
  completed?: boolean
  cancelled?: boolean
  createdAt?: string
  creatorExternalId?: number | null
  detail?: Record<string, unknown> | null
  participantIds?: number[]
}

export type UpdateEventInput = Partial<CreateEventInput>
