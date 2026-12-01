-- Форматы ответа на ДЗ теперь хранят ключи категорий: text_field (ответ текстом в поле) и файловые
-- категории document, image, spreadsheet, presentation, archive, code (у каждой свой список расширений).
-- Прежние значения: text -> text_field, file -> все файловые категории. Лишние ключи отбрасываются,
-- порядок каноничный; пустой результат заменяется значением по умолчанию (все категории).
UPDATE "homeworks" AS h
SET "answer_formats" = COALESCE(
  (
    SELECT array_agg(s.k ORDER BY array_position(
      ARRAY['text_field', 'document', 'image', 'spreadsheet', 'presentation', 'archive', 'code']::TEXT[], s.k))
    FROM (
      SELECT DISTINCT m.k
      FROM unnest(h."answer_formats") AS f(v),
      LATERAL unnest(
        CASE f.v
          WHEN 'text' THEN ARRAY['text_field']::TEXT[]
          WHEN 'file' THEN ARRAY['document', 'image', 'spreadsheet', 'presentation', 'archive', 'code']::TEXT[]
          ELSE ARRAY[f.v]::TEXT[]
        END
      ) AS m(k)
      WHERE m.k = ANY (ARRAY['text_field', 'document', 'image', 'spreadsheet', 'presentation', 'archive', 'code']::TEXT[])
    ) AS s
  ),
  ARRAY['text_field', 'document', 'image', 'spreadsheet', 'presentation', 'archive', 'code']::TEXT[]
);

ALTER TABLE "homeworks" ALTER COLUMN "answer_formats"
  SET DEFAULT ARRAY['text_field', 'document', 'image', 'spreadsheet', 'presentation', 'archive', 'code']::TEXT[];
