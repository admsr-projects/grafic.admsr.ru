import { scheduleNavbarHeading } from '../config/schedule'
import type {
  ScheduleAttachmentFile,
  ScheduleDateBlock,
  ScheduleDayEntry,
  ScheduleRow,
  ScheduleSubstituteSlug,
  ScheduleTitleValue,
} from '../types/schedule'
import {
  formatAttachmentsLabel,
  formatParticipantShortName,
  formatSchedulePlace,
  formatScheduleRowTime,
  isScheduleAttachmentRedacted,
  isScheduleRowCancelled,
  isScheduleRowViewRestricted,
  parseDateFromScheduleBlockTitle,
  SCHEDULE_CANCELLED_LABEL,
} from './schedule'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function attachmentLabel(file: ScheduleAttachmentFile): string {
  if (isScheduleAttachmentRedacted(file))
    return 'Файл скрыт'
  return file.name.trim() || 'Без названия'
}

function printedAtLabel(): string {
  return new Date().toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function openPrintDocument(html: string, title: string): boolean {
  const iframe = document.createElement('iframe')
  iframe.setAttribute('aria-hidden', 'true')
  iframe.setAttribute('title', title)
  iframe.style.cssText = 'position:fixed;inset:0;width:0;height:0;border:0;opacity:0;pointer-events:none;'
  document.body.appendChild(iframe)

  const frameWindow = iframe.contentWindow
  const frameDocument = iframe.contentDocument ?? frameWindow?.document
  if (!frameWindow || !frameDocument) {
    iframe.remove()
    return false
  }

  let cleaned = false
  const cleanup = () => {
    if (cleaned)
      return
    cleaned = true
    frameWindow.removeEventListener('afterprint', cleanup)
    iframe.remove()
  }

  frameWindow.addEventListener('afterprint', cleanup)

  frameDocument.open()
  frameDocument.write(html)
  frameDocument.close()

  const runPrint = () => {
    try {
      frameWindow.focus()
      frameWindow.print()
    }
    catch {
      cleanup()
      return
    }
    window.setTimeout(cleanup, 60_000)
  }

  window.requestAnimationFrame(() => {
    window.setTimeout(runPrint, 50)
  })

  return true
}

export interface PrintScheduleEventOptions {
  row: ScheduleRow
  /** Ключ графика заместителя — для заголовка со склонением. */
  substituteSlug?: ScheduleSubstituteSlug
  /** ФИО / должность руководителя графика (запасной вариант). */
  groupName?: string
  /** Дата ДД.ММ.ГГГГ, если нет в detail. */
  date?: string
}

function rowHtml(label: string, valueHtml: string, options?: { multiline?: boolean }): string {
  return `
    <tr>
      <th scope="row">${escapeHtml(label)}</th>
      <td class="${options?.multiline ? 'multiline' : ''}">${valueHtml}</td>
    </tr>
  `
}

function buildSchedulePrintHeader(options: Pick<PrintScheduleEventOptions, 'substituteSlug' | 'groupName'>): string {
  if (options.substituteSlug)
    return scheduleNavbarHeading(options.substituteSlug)
  const name = options.groupName?.trim()
  if (name)
    return `График ${name}`
  return 'График заместителя'
}

function buildEventPrintHtml(options: PrintScheduleEventOptions): string {
  const { row } = options
  const date = (options.date ?? row.detail?.date ?? '').trim()
  const restricted = isScheduleRowViewRestricted(row)
  const place = formatSchedulePlace(row).trim()
  const time = formatScheduleRowTime(row)
  const topic = row.topic.trim()
  const participants = row.participants
    .map(p => p.name.trim())
    .filter(Boolean)
  const files = row.attachmentFiles
  const creator = row.detail?.creator?.name?.trim()
  const printedAt = printedAtLabel()

  const scheduleHeader = `<p class="schedule-header">${escapeHtml(buildSchedulePrintHeader(options))}</p>`

  const rows: string[] = []

  rows.push(rowHtml('Дата', escapeHtml(date || '—')))
  rows.push(rowHtml('Время', escapeHtml(time || '—')))

  if (restricted) {
    rows.push(rowHtml(
      'Примечание',
      'Содержимое мероприятия скрыто. В графике доступны только дата и время.',
      { multiline: true },
    ))
  }
  else {
    rows.push(rowHtml('Место проведения', escapeHtml(place || '—'), { multiline: true }))
    rows.push(rowHtml('Тема', escapeHtml(topic || '—'), { multiline: true }))

    rows.push(rowHtml(
      'Участники',
      participants.length
        ? `<ol class="list">${participants.map(name => `<li>${escapeHtml(name)}</li>`).join('')}</ol>`
        : '<span class="empty">Участники не указаны</span>',
      { multiline: true },
    ))

    rows.push(rowHtml(
      'Приложения',
      files.length
        ? `<ol class="list">${files.map((file) => {
            const size = !isScheduleAttachmentRedacted(file) && file.size
              ? `, ${escapeHtml(file.size)}`
              : ''
            const hiddenMark = file.hidden && !file.redacted
              ? ' <em>(скрытый файл)</em>'
              : ''
            return `<li>${escapeHtml(attachmentLabel(file))}${size}${hiddenMark}</li>`
          }).join('')}</ol>`
        : '<span class="empty">Приложения отсутствуют</span>',
      { multiline: true },
    ))
  }

  if (creator) {
    rows.push(rowHtml('Создатель записи', escapeHtml(creator)))
  }

  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <title>Выписка из графика заместителей</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 6mm 6mm;
    }

    * { box-sizing: border-box; }

    html, body {
      margin: 0;
      padding: 0;
      background: #fff;
      color: #111;
    }

    body {
      font-family: "Times New Roman", "Liberation Serif", "PT Serif", Georgia, serif;
      font-size: 12pt;
      line-height: 1.35;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .schedule-header {
      margin: 0 0 10px;
      text-align: left;
      font-size: 11.5pt;
      font-weight: 700;
      letter-spacing: 0.01em;
    }

    table.meta {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      border: 1px solid #d0d0d0;
    }

    table.meta th,
    table.meta td {
      vertical-align: top;
      padding: 10px 12px;
      border: 1px solid #d0d0d0;
      font-size: 11.5pt;
      background: #fff;
    }

    table.meta th {
      width: 28%;
      font-weight: 700;
      text-align: left;
    }

    table.meta td {
      width: 72%;
      font-weight: 400;
      word-break: break-word;
    }

    table.meta td.multiline {
      white-space: pre-wrap;
    }

    .list {
      margin: 0;
      padding-left: 1.25em;
    }

    .list li {
      margin: 0 0 3px;
      padding-left: 0.15em;
    }

    .list li:last-child {
      margin-bottom: 0;
    }

    .empty {
      color: #555;
      font-style: italic;
    }

    .printed-at {
      margin: 14px 0 0;
      font-size: 10pt;
      color: #444;
    }
  </style>
</head>
<body>
  <div class="page">
    ${scheduleHeader}
    <table class="meta">
      <tbody>
        ${rows.join('')}
      </tbody>
    </table>

    <p class="printed-at">Дата формирования выписки: ${escapeHtml(printedAt)}</p>
  </div>
</body>
</html>`
}

/** Открывает системный диалог печати с карточкой мероприятия (А4). */
export function printScheduleEvent(options: PrintScheduleEventOptions): boolean {
  return openPrintDocument(buildEventPrintHtml(options), 'Печать мероприятия')
}

export interface PrintScheduleDayOptions {
  block: ScheduleDateBlock
  entries: ScheduleDayEntry[]
  /** Текущий график: общий или конкретный заместитель. */
  scope: ScheduleTitleValue
}

function dayTitle(block: ScheduleDateBlock): string {
  return block.title.trim() || 'День'
}

function dayDate(block: ScheduleDateBlock, entries: ScheduleDayEntry[]): string {
  return parseDateFromScheduleBlockTitle(block.title)
    ?? entries.find(e => e.row.detail?.date)?.row.detail?.date
    ?? ''
}

function buildDayPrintHtml(options: PrintScheduleDayOptions): string {
  const { block, entries, scope } = options
  const isGeneral = scope === 'general'
  const scheduleHeader = isGeneral
    ? 'График заместителей общий'
    : scheduleNavbarHeading(scope)
  const dateLabel = dayDate(block, entries)
  const dayLabel = dayTitle(block)
  const printedAt = printedAtLabel()

  const headCells = [
    '<th class="col-time">Время</th>',
    isGeneral ? '<th class="col-leader">Руководитель</th>' : '',
    '<th class="col-place">Место</th>',
    '<th class="col-topic">Тема</th>',
    '<th class="col-people">Участники</th>',
    '<th class="col-files">Файлы</th>',
  ].filter(Boolean).join('')

  const bodyRows = entries.length
    ? entries.map(({ group, row }) => {
        const time = formatScheduleRowTime(row)
        const cancelled = isScheduleRowCancelled(row)
        const restricted = isScheduleRowViewRestricted(row)
        const place = restricted ? '—' : (formatSchedulePlace(row).trim() || '—')
        const topic = restricted
          ? 'Мероприятие скрыто'
          : (row.topic.trim() || '—')
        const participants = restricted
          ? '—'
          : (row.participants.length
              ? row.participants
                  .map(p => formatParticipantShortName(p.name))
                  .filter(Boolean)
                  .join(', ')
              : '—')
        const filesLabel = restricted
          ? '—'
          : (row.attachmentFiles.length
              ? formatAttachmentsLabel(row.attachmentFiles.length)
              : '—')

        return `
          <tr class="${cancelled ? 'cancelled' : ''}">
            <td class="col-time">${escapeHtml(time || '—')}</td>
            ${isGeneral ? `<td class="col-leader">${escapeHtml(group.name)}</td>` : ''}
            <td class="col-place">${escapeHtml(place)}</td>
            <td class="col-topic">
              ${cancelled ? `<span class="mark">${escapeHtml(SCHEDULE_CANCELLED_LABEL)}</span> ` : ''}
              ${escapeHtml(topic)}
            </td>
            <td class="col-people">${escapeHtml(participants)}</td>
            <td class="col-files">${escapeHtml(filesLabel)}</td>
          </tr>
        `
      }).join('')
    : `<tr><td colspan="${isGeneral ? 6 : 5}" class="empty-day">На этот день мероприятий нет</td></tr>`

  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(dayLabel)}</title>
  <style>
    @page {
      size: A4 landscape;
      margin: 8mm 8mm;
    }

    * { box-sizing: border-box; }

    html, body {
      margin: 0;
      padding: 0;
      background: #fff;
      color: #111;
    }

    body {
      font-family: "Times New Roman", "Liberation Serif", "PT Serif", Georgia, serif;
      font-size: 8.5pt;
      line-height: 1.3;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .header {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 10px;
      margin: 0 0 6px;
    }

    .schedule-header {
      margin: 0;
      font-size: 9.5pt;
      font-weight: 700;
    }

    .day-header {
      margin: 0;
      font-size: 9.5pt;
      font-weight: 700;
      text-align: right;
      white-space: nowrap;
    }

    table.day {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      border: 1px solid #d0d0d0;
    }

    table.day th,
    table.day td {
      vertical-align: top;
      padding: 4px 5px;
      border: 1px solid #d0d0d0;
      font-size: 8.5pt;
      word-break: break-word;
      background: #fff;
    }

    table.day th {
      font-weight: 700;
      text-align: left;
      background: #fff;
    }

    .col-time { width: 9%; white-space: nowrap; }
    .col-leader { width: 14%; }
    .col-place { width: 16%; }
    .col-topic { width: ${isGeneral ? '28%' : '34%'}; }
    .col-people { width: ${isGeneral ? '23%' : '31%'}; }
    .col-files { width: 10%; white-space: nowrap; }

    tr.cancelled td {
      color: #555;
    }

    .mark {
      display: inline-block;
      margin-right: 3px;
      font-size: 7pt;
      font-weight: 700;
      letter-spacing: 0.03em;
      text-transform: uppercase;
    }

    .empty-day {
      text-align: center;
      font-style: italic;
      color: #555;
      padding: 12px 6px !important;
    }

    .printed-at {
      margin: 8px 0 0;
      font-size: 8pt;
      color: #444;
    }
  </style>
</head>
<body>
  <div class="page">
    <div class="header">
      <p class="schedule-header">${escapeHtml(scheduleHeader)}</p>
      <p class="day-header">${escapeHtml(dayLabel)}${dateLabel && !dayLabel.includes(dateLabel) ? ` · ${escapeHtml(dateLabel)}` : ''}</p>
    </div>

    <table class="day">
      <thead>
        <tr>${headCells}</tr>
      </thead>
      <tbody>
        ${bodyRows}
      </tbody>
    </table>

    <p class="printed-at">Дата формирования выписки: ${escapeHtml(printedAt)}</p>
  </div>
</body>
</html>`
}

/** Печать всех мероприятий дня (А4, альбомная ориентация). */
export function printScheduleDay(options: PrintScheduleDayOptions): boolean {
  return openPrintDocument(buildDayPrintHtml(options), 'Печать дня')
}
