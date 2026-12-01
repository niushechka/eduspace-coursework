// Проверка тестов на сервере и правила недействительных попыток.

/** Нарушения, из-за которых попытка недействительна (копирование — только предупреждение). */
export const INVALIDATING_TYPES = new Set(['tab_hidden', 'window_blur'])
export const VIOLATION_TYPES = ['tab_hidden', 'window_blur', 'copy_attempt']
// В запросах допускаем и название из ТЗ: tab_switch = tab_hidden
export const normalizeViolationType = (type) => (type === 'tab_switch' ? 'tab_hidden' : type)

export const INVALID_REASON = 'Нарушение правил: уход со страницы теста'
export const INVALID_STATUS_LABEL = 'Не засчитан — нарушение правил'

const sameSet = (a, b) => a.size === b.size && [...a].every((x) => b.has(x))

/**
 * Оценивает попытку.
 * questions — [{ id, points, options: [{ id, isCorrect }] }], selected — Map<questionId, Set<optionId>>.
 * Вопрос засчитывается, только если выбран ровно набор верных вариантов.
 * score — процент набранных баллов (0–100).
 */
export function gradeAttempt(questions, selected) {
  let earned = 0
  let maxPoints = 0
  let correctCount = 0
  const perQuestion = questions.map((question) => {
    const right = new Set(question.options.filter((o) => o.isCorrect).map((o) => o.id))
    const chosen = selected.get(question.id) ?? new Set()
    const correct = right.size > 0 && sameSet(right, chosen)
    maxPoints += question.points
    if (correct) {
      earned += question.points
      correctCount += 1
    }
    return { questionId: question.id, correct }
  })
  const score = maxPoints > 0 ? Math.round((earned / maxPoints) * 100) : 0
  return { score, correctCount, total: questions.length, perQuestion }
}

/** Попытка засчитана: нет нарушений и набран проходной процент. */
export const isPassed = (score, passingScore, invalid) => !invalid && score >= passingScore

/** Баллы теста («x из N верных») → проходной процент и обратно (так хранит БД и показывает UI). */
export const pointsToPercent = (points, total) => (total > 0 ? Math.min(100, Math.round((points / total) * 100)) : 60)
export const percentToPoints = (percent, total) => (total > 0 ? Math.max(1, Math.round((percent / 100) * total)) : 1)
