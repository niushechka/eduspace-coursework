-- Ограничения, которые Prisma-схема выразить не может, и справочные данные.

-- 1. Email уникален без учёта регистра (приложение дополнительно приводит email к нижнему регистру)
CREATE UNIQUE INDEX "users_email_lower_key" ON "users" (lower("email"));

-- 2. CHECK-ограничения
ALTER TABLE "users"
  ADD CONSTRAINT "users_email_format_chk" CHECK ("email" LIKE '%_@_%._%'),
  ADD CONSTRAINT "users_email_lowercase_chk" CHECK ("email" = lower("email"));

ALTER TABLE "lessons"
  ADD CONSTRAINT "lessons_order_index_chk" CHECK ("order_index" >= 0);

ALTER TABLE "homeworks"
  ADD CONSTRAINT "homeworks_max_score_chk" CHECK ("max_score" > 0),
  ADD CONSTRAINT "homeworks_order_index_chk" CHECK ("order_index" >= 0);

ALTER TABLE "submissions"
  ADD CONSTRAINT "submissions_grade_chk" CHECK ("grade" IS NULL OR "grade" >= 0);

ALTER TABLE "tests"
  ADD CONSTRAINT "tests_time_limit_chk" CHECK ("time_limit_min" IS NULL OR "time_limit_min" > 0),
  ADD CONSTRAINT "tests_max_attempts_chk" CHECK ("max_attempts" >= 1),
  ADD CONSTRAINT "tests_passing_score_chk" CHECK ("passing_score" BETWEEN 0 AND 100),
  ADD CONSTRAINT "tests_order_index_chk" CHECK ("order_index" >= 0);

ALTER TABLE "questions"
  ADD CONSTRAINT "questions_points_chk" CHECK ("points" >= 0),
  ADD CONSTRAINT "questions_order_index_chk" CHECK ("order_index" >= 0);

ALTER TABLE "answer_options"
  ADD CONSTRAINT "answer_options_order_index_chk" CHECK ("order_index" >= 0);

ALTER TABLE "test_attempts"
  ADD CONSTRAINT "test_attempts_number_chk" CHECK ("attempt_number" >= 1),
  ADD CONSTRAINT "test_attempts_score_chk" CHECK ("score" IS NULL OR "score" >= 0),
  ADD CONSTRAINT "test_attempts_finished_chk" CHECK ("finished_at" IS NULL OR "finished_at" >= "started_at");

ALTER TABLE "login_attempts"
  ADD CONSTRAINT "login_attempts_fail_count_chk" CHECK ("fail_count" >= 0);

-- 3. Справочник ролей (нужен приложению всегда, поэтому часть миграции, а не сида)
INSERT INTO "roles" ("code", "name") VALUES
  ('student', 'Студент'),
  ('teacher', 'Преподаватель'),
  ('admin',   'Администратор')
ON CONFLICT ("code") DO NOTHING;
