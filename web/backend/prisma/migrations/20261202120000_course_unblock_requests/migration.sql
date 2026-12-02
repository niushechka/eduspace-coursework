-- CreateEnum
CREATE TYPE "unblock_request_status" AS ENUM ('pending', 'approved', 'rejected');

-- CreateTable
CREATE TABLE "course_unblock_requests" (
    "id" SERIAL NOT NULL,
    "course_id" INTEGER NOT NULL,
    "teacher_id" INTEGER NOT NULL,
    "message" TEXT,
    "status" "unblock_request_status" NOT NULL DEFAULT 'pending',
    "admin_note" TEXT,
    "resolved_at" TIMESTAMPTZ(6),
    "resolved_by_id" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "course_unblock_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "course_unblock_requests_course_id_status_idx" ON "course_unblock_requests"("course_id", "status");

-- CreateIndex
CREATE INDEX "course_unblock_requests_teacher_id_status_idx" ON "course_unblock_requests"("teacher_id", "status");

-- CreateIndex
CREATE INDEX "course_unblock_requests_status_idx" ON "course_unblock_requests"("status");

-- AddForeignKey
ALTER TABLE "course_unblock_requests" ADD CONSTRAINT "course_unblock_requests_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_unblock_requests" ADD CONSTRAINT "course_unblock_requests_teacher_id_fkey" FOREIGN KEY ("teacher_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_unblock_requests" ADD CONSTRAINT "course_unblock_requests_resolved_by_id_fkey" FOREIGN KEY ("resolved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
