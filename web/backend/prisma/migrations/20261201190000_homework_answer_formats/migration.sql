-- Форматы ответа на ДЗ, которые разрешает преподаватель: text (текст) и/или file (файлы).
-- Существующие задания получают прежнее поведение: можно прислать и текст, и файлы.
ALTER TABLE "homeworks" ADD COLUMN     "answer_formats" TEXT[] DEFAULT ARRAY['text', 'file']::TEXT[];
