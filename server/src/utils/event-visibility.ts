import type { EventAttachmentRow, EventRecord } from '../types/events.js'
import type { CrmParticipant } from '../types/crm.js'
import type { UserAccessProfile } from '../types/auth.js'
import {
  shouldRedactAttachment,
  shouldRedactHiddenAttachments,
  shouldRedactHiddenEvent,
} from '../services/event-permissions.js'

export type EnrichedEvent = EventRecord & {
  participants?: CrmParticipant[]
  creator?: CrmParticipant | null
  viewRestricted?: boolean
  attachmentsRestricted?: boolean
}

function redactAttachment(attachment: EventAttachmentRow): EventAttachmentRow {
  return {
    id: attachment.id,
    name: '',
    sizeLabel: '',
    mimeType: '',
    hasFile: false,
    hidden: true,
    redacted: true,
  }
}

function applyAttachmentVisibility(
  event: EnrichedEvent,
  profile: UserAccessProfile,
): EnrichedEvent {
  const hasHidden = event.attachments.some(a => a.hidden)
  if (!hasHidden)
    return event

  const restricted = shouldRedactHiddenAttachments(profile, {
    ...event,
    attachmentsHidden: true,
  })

  return {
    ...event,
    attachmentsHidden: true,
    attachmentsRestricted: restricted || undefined,
    attachments: event.attachments.map(a =>
      shouldRedactAttachment(profile, event, a) ? redactAttachment(a) : a,
    ),
  }
}

export function applyEventVisibilityForProfile(
  event: EnrichedEvent,
  profile: UserAccessProfile,
): EnrichedEvent {
  if (shouldRedactHiddenEvent(profile, event)) {
    const detail = {
      ...(event.detail ?? {}),
      viewRestricted: true,
    }

    return {
      ...event,
      topic: '',
      placeLabel: '',
      placeAddress: '',
      attachmentsLabel: 'Нет файлов',
      attachments: [],
      participants: [],
      creator: null,
      detail,
      viewRestricted: true,
    }
  }

  return applyAttachmentVisibility(event, profile)
}
