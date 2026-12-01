import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  addAttachments,
  listAttachments,
  removeAttachment,
  subscribeAttachments,
} from '../api/attachments'

const messageOf = (error) => (error instanceof Error ? error.message : 'Не удалось получить файлы')

/** Реактивный список вложений ДЗ: { items, loading, error, add, remove, reload }. */
export function useAttachments(homeworkId) {
  const [state, setState] = useState({ key: null, items: [], error: '' })

  const fetchList = useCallback(
    () =>
      listAttachments(homeworkId).then(
        (items) => setState({ key: homeworkId, items, error: '' }),
        (error) => setState({ key: homeworkId, items: [], error: messageOf(error) }),
      ),
    [homeworkId],
  )

  useEffect(() => {
    if (!homeworkId) return undefined
    let active = true
    const load = () =>
      listAttachments(homeworkId).then(
        (items) => active && setState({ key: homeworkId, items, error: '' }),
        (error) => active && setState({ key: homeworkId, items: [], error: messageOf(error) }),
      )
    void load()
    const unsubscribe = subscribeAttachments((changedId) => {
      if (!changedId || changedId === homeworkId) void load()
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [homeworkId])

  const ready = !homeworkId || state.key === homeworkId
  const currentItems = useMemo(() => (ready ? state.items : []), [ready, state.items])

  const add = useCallback(
    (files) => addAttachments(homeworkId, files, ready ? currentItems.length : null),
    [homeworkId, ready, currentItems.length],
  )
  const remove = useCallback((attachmentId) => removeAttachment(homeworkId, attachmentId), [homeworkId])

  return {
    items: currentItems,
    loading: Boolean(homeworkId) && !ready,
    error: ready ? state.error : '',
    add,
    remove,
    reload: fetchList,
  }
}

/** Число вложений по заданным ID домашних заданий курса: { [homeworkId]: n }. */
export function useAttachmentCounts(homeworkIds = []) {
  const key = homeworkIds.join(',')
  const [state, setState] = useState({ key: '', counts: {} })

  useEffect(() => {
    const ids = key ? key.split(',').map(Number).filter(Boolean) : []
    if (ids.length === 0) return undefined
    let active = true
    const loadAll = async () => {
      const entries = await Promise.all(
        ids.map(async (id) => {
          try {
            const list = await listAttachments(id)
            return [id, list.length]
          } catch {
            return [id, 0]
          }
        }),
      )
      if (active) setState({ key, counts: Object.fromEntries(entries) })
    }
    void loadAll()
    const unsubscribe = subscribeAttachments((changedId) => {
      if (!changedId || ids.includes(Number(changedId))) void loadAll()
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [key])

  return key && state.key === key ? state.counts : {}
}
