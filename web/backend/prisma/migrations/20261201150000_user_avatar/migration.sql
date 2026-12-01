-- Фото профиля хранится в БД (файловая система хостинга эфемерная):
-- data URL вида data:image/jpeg;base64,... (клиент сжимает до 256×256, сервер ограничивает 300 КБ).
ALTER TABLE "users" ADD COLUMN "avatar" TEXT;
