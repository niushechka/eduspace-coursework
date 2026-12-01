import { api } from './http'

export async function getTest(testId) {
  return api.get(`/api/tests/${testId}`)
}

export async function startAttempt(testId) {
  return api.post(`/api/tests/${testId}/attempts`, {})
}

export async function saveAnswers(attemptId, answers) {
  return api.post(`/api/attempts/${attemptId}/answers`, { answers })
}

export async function finishAttempt(attemptId, answers) {
  const body = answers !== undefined ? { answers } : {}
  return api.post(`/api/attempts/${attemptId}/finish`, body)
}

export async function recordViolation(attemptId, payload) {
  return api.post(`/api/attempts/${attemptId}/violations`, payload)
}

export async function getAttempt(attemptId) {
  return api.get(`/api/attempts/${attemptId}`)
}
