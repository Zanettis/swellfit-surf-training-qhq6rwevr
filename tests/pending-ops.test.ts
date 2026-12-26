// Third layer of the foundation: the data-layer rules that protect a user's
// history. These are the rules the app already got wrong once (orphaned rows
// with user_id NULL, cache beating the server) — the tests below lock in the
// behavior the fixes established.

import { beforeEach, describe, expect, it, vi } from 'vitest'

const upsert = vi.fn()
const insert = vi.fn()

vi.mock('@/lib/supabase/client', () => ({
  supabase: {
    from: (_table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: null }),
          order: () => ({ limit: async () => ({ data: [], error: null }) }),
        }),
      }),
      upsert,
      insert,
      delete: () => ({ eq: async () => ({ error: null }) }),
    }),
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'user-1' } } } }),
    },
    rpc: vi.fn(),
  },
}))

import { replayPendingOps, readQueue, enqueue, pendingOpsCount } from '@/lib/pending-ops'

describe('fila de operações pendentes', () => {
  beforeEach(() => {
    localStorage.clear()
    upsert.mockReset()
    insert.mockReset()
    insert.mockResolvedValue({ error: null })
    upsert.mockResolvedValue({ error: null })
  })

  it('começa vazia', () => {
    expect(readQueue()).toEqual([])
    expect(pendingOpsCount()).toBe(0)
  })

  it('enfileira e conta uma operação', () => {
    enqueue({
      kind: 'rep_log',
      entry: { date: '2026-12-26', exerciseId: 'pushup', setIndex: 0, reps: 10 },
    })
    expect(pendingOpsCount()).toBe(1)
  })

  it('mantém a ordem FIFO das operações', () => {
    enqueue({ kind: 'rep_log', entry: { date: '2026-12-26', exerciseId: 'a', setIndex: 0, reps: 1 } })
    enqueue({ kind: 'rep_log', entry: { date: '2026-12-26', exerciseId: 'b', setIndex: 0, reps: 2 } })
    expect(readQueue().map((op) => (op.entry as { exerciseId: string }).exerciseId)).toEqual([
      'a',
      'b',
    ])
  })

  it('drena a fila quando o servidor aceita', async () => {
    enqueue({ kind: 'rep_log', entry: { date: '2026-12-26', exerciseId: 'a', setIndex: 0, reps: 1 } })
    const sent = await replayPendingOps()
    expect(sent).toBe(1)
    expect(pendingOpsCount()).toBe(0)
  })

  it('NÃO drena nada quando o servidor recusa — mantém para a próxima tentativa', async () => {
    insert.mockResolvedValue({ error: { message: 'network' } })
    enqueue({ kind: 'rep_log', entry: { date: '2026-12-26', exerciseId: 'a', setIndex: 0, reps: 1 } })
    const sent = await replayPendingOps()
    expect(sent).toBe(0)
    expect(pendingOpsCount()).toBe(1)
  })

  it('drena as que dão certo e guarda só a que falhou', async () => {
    insert
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: { message: 'boom' } })
    enqueue({ kind: 'rep_log', entry: { date: '2026-12-26', exerciseId: 'a', setIndex: 0, reps: 1 } })
    enqueue({ kind: 'rep_log', entry: { date: '2026-12-26', exerciseId: 'b', setIndex: 0, reps: 2 } })
    const sent = await replayPendingOps()
    expect(sent).toBe(1)
    expect(readQueue()[0].entry).toMatchObject({ exerciseId: 'b' })
  })

  it('respeita o teto de 100 operações na fila', () => {
    for (let i = 0; i < 120; i++) {
      enqueue({
        kind: 'rep_log',
        entry: { date: '2026-12-26', exerciseId: `e${i}`, setIndex: 0, reps: 1 },
      })
    }
    expect(pendingOpsCount()).toBe(100)
  })

  it('descarta lixo no localStorage em vez de quebrar', () => {
    localStorage.setItem('swellfit:pending-ops', 'isto não é json')
    expect(readQueue()).toEqual([])
  })
})
