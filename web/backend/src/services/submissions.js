// Представление сдач домашних заданий (статусы и подписи — как в интерфейсе).
import { SUBMISSION_STATUS_LABEL, toUiSubmissionStatus } from './curriculum.js'
import { toAttachmentDto } from './files.js'

export const submissionInclude = {
  attachments: { select: { id: true, homeworkId: true, submissionId: true, name: true, size: true, mimeType: true, createdAt: true }, orderBy: { id: 'asc' } },
}

/** @param s сдача с include: submissionInclude (+ homework для max) */
export function toSubmissionDto(s, { max, teacher } = {}) {
  const status = toUiSubmissionStatus(s.status)
  return {
    id: s.id,
    homeworkId: s.homeworkId,
    n: s.attempt,
    status,
    statusLabel: SUBMISSION_STATUS_LABEL[status],
    grade: s.grade,
    max: max ?? s.homework?.maxScore ?? null,
    comment: s.content ?? '',
    feedback: s.teacherComment ?? '',
    sentAt: s.submittedAt,
    reviewedAt: s.gradedAt,
    teacher: teacher ?? null,
    files: (s.attachments ?? []).map(toAttachmentDto),
  }
}
