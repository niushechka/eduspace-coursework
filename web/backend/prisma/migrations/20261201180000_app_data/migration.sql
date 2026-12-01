-- CreateEnum
CREATE TYPE "course_status" AS ENUM ('draft', 'published');

-- CreateEnum
CREATE TYPE "violation_type" AS ENUM ('tab_hidden', 'window_blur', 'copy_attempt');

-- AlterEnum
ALTER TYPE "submission_status" ADD VALUE 'replaced';

-- AlterTable
ALTER TABLE "certificates" ADD COLUMN     "score" INTEGER;

-- AlterTable
ALTER TABLE "courses" ADD COLUMN     "block_reason" TEXT,
ADD COLUMN     "complaint_note" TEXT,
ADD COLUMN     "complaints_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "cover" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "duration_hours" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "level" VARCHAR(20) NOT NULL DEFAULT 'Начальный',
ADD COLUMN     "slug" VARCHAR(100),
ADD COLUMN     "status" "course_status" NOT NULL DEFAULT 'published';

-- AlterTable
ALTER TABLE "homeworks" ADD COLUMN     "accept" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "module_id" INTEGER,
ADD COLUMN     "requirements" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "lessons" ADD COLUMN     "block_reason" TEXT,
ADD COLUMN     "duration_min" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "module_id" INTEGER,
ADD COLUMN     "video_url" VARCHAR(500);

-- AlterTable
ALTER TABLE "questions" ADD COLUMN     "explanation" TEXT;

-- AlterTable
ALTER TABLE "submissions" ADD COLUMN     "attempt" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "test_attempts" ADD COLUMN     "correct_count" INTEGER,
ADD COLUMN     "invalid" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "invalid_reason" VARCHAR(255),
ADD COLUMN     "passed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "question_times" JSONB,
ADD COLUMN     "total_count" INTEGER;

-- AlterTable
ALTER TABLE "tests" ADD COLUMN     "module_id" INTEGER,
ADD COLUMN     "show_explanations" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "course_modules" (
    "id" SERIAL NOT NULL,
    "course_id" INTEGER NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "order_index" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "course_modules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_violations" (
    "id" SERIAL NOT NULL,
    "attempt_id" INTEGER NOT NULL,
    "type" "violation_type" NOT NULL,
    "at" TIMESTAMPTZ(6) NOT NULL,
    "duration_away_ms" INTEGER,
    "at_question_index" INTEGER,
    "invalid" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "test_violations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attachments" (
    "id" SERIAL NOT NULL,
    "homework_id" INTEGER NOT NULL,
    "submission_id" INTEGER,
    "uploaded_by_id" INTEGER NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "size" INTEGER NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "data" BYTEA NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "kind" VARCHAR(30) NOT NULL DEFAULT 'info',
    "title" VARCHAR(255) NOT NULL,
    "body" TEXT,
    "link" VARCHAR(255),
    "read_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "course_modules_course_id_order_index_idx" ON "course_modules"("course_id", "order_index");

-- CreateIndex
CREATE INDEX "test_violations_attempt_id_idx" ON "test_violations"("attempt_id");

-- CreateIndex
CREATE UNIQUE INDEX "test_violations_attempt_id_at_type_key" ON "test_violations"("attempt_id", "at", "type");

-- CreateIndex
CREATE INDEX "attachments_homework_id_idx" ON "attachments"("homework_id");

-- CreateIndex
CREATE INDEX "attachments_submission_id_idx" ON "attachments"("submission_id");

-- CreateIndex
CREATE INDEX "notifications_user_id_read_at_idx" ON "notifications"("user_id", "read_at");

-- CreateIndex
CREATE UNIQUE INDEX "courses_slug_key" ON "courses"("slug");

-- CreateIndex
CREATE INDEX "homeworks_module_id_idx" ON "homeworks"("module_id");

-- CreateIndex
CREATE INDEX "lessons_module_id_idx" ON "lessons"("module_id");

-- CreateIndex
CREATE UNIQUE INDEX "submissions_homework_id_student_id_attempt_key" ON "submissions"("homework_id", "student_id", "attempt");

-- CreateIndex
CREATE INDEX "tests_module_id_idx" ON "tests"("module_id");

-- AddForeignKey
ALTER TABLE "course_modules" ADD CONSTRAINT "course_modules_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_module_id_fkey" FOREIGN KEY ("module_id") REFERENCES "course_modules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "homeworks" ADD CONSTRAINT "homeworks_module_id_fkey" FOREIGN KEY ("module_id") REFERENCES "course_modules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tests" ADD CONSTRAINT "tests_module_id_fkey" FOREIGN KEY ("module_id") REFERENCES "course_modules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_violations" ADD CONSTRAINT "test_violations_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "test_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_homework_id_fkey" FOREIGN KEY ("homework_id") REFERENCES "homeworks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Ограничения целостности (на уровне БД, дублируют проверки API)
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_size_check" CHECK ("size" > 0 AND "size" <= 10485760);
ALTER TABLE "courses" ADD CONSTRAINT "courses_level_check" CHECK ("level" IN ('Начальный', 'Средний', 'Продвинутый'));
ALTER TABLE "courses" ADD CONSTRAINT "courses_duration_check" CHECK ("duration_hours" >= 0);
ALTER TABLE "test_attempts" ADD CONSTRAINT "test_attempts_score_check" CHECK ("score" IS NULL OR ("score" >= 0 AND "score" <= 100));
