-- Скрытие отдельных вложений вместо флага на всём мероприятии.
ALTER TABLE event_attachments ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;

UPDATE event_attachments
SET hidden = 1
WHERE event_id IN (
  SELECT id FROM events WHERE attachments_hidden = 1
);
