import { describe, expect, it } from 'vitest'

import {
  coachNote,
  formatClock,
  isShortSession,
  todayRows,
} from '@/pages/checkin-logic'
import type { RepLogEntry } from '@/lib/storage'

const TODAY = '2026-12-26'

const nameOf = (id: string) => ({ pushup: 'Push-Up', squat: 'Squat' })[id] ?? id

function log(over: Partial<RepLogEntry>): RepLogEntry {
  return { date: TODAY, exerciseId: 'pushup', setIndex: 0, reps: 10, ...over }
}

describe('todayRows — o resumo de reps do check-in', () => {
  it('ignora logs de outro dia', () => {
    const rows = todayRows(
      [log({ date: '2026-12-25', reps: 99 }), log({ reps: 12 })],
      nameOf,
      TODAY,
    )
    expect(rows).toHaveLength(1)
    expect(rows[0].reps).toBe(12)
  })

  it('mostra um row por exercício+set, descartando repetições do mesmo set', () => {
    const rows = todayRows([log({ reps: 10 }), log({ reps: 999 })], nameOf, TODAY)
    expect(rows).toHaveLength(1)
    expect(rows[0].reps).toBe(10)
  })

  it('converte setIndex 0-based em número de set 1-based', () => {
    const rows = todayRows([log({ setIndex: 0 }), log({ setIndex: 2 })], nameOf, TODAY)
    expect(rows.map((r) => r.setNumber)).toEqual([1, 3])
  })

  it('calcula o delta contra a última vez que aquele set foi feito', () => {
    const rows = todayRows(
      [log({ date: TODAY, reps: 14 }), log({ date: '2026-12-20', reps: 10 })],
      nameOf,
      TODAY,
    )
    expect(rows[0].delta).toBe(4)
  })

  it('registra delta negativo quando houve regressão', () => {
    const rows = todayRows(
      [log({ date: TODAY, reps: 8 }), log({ date: '2026-12-20', reps: 12 })],
      nameOf,
      TODAY,
    )
    expect(rows[0].delta).toBe(-4)
  })

  it('deixa o delta nulo quando não existe sessão anterior daquele set', () => {
    const rows = todayRows([log({ reps: 10 })], nameOf, TODAY)
    expect(rows[0].delta).toBeNull()
  })

  it('não confunde sets diferentes do mesmo exercício ao buscar o anterior', () => {
    const rows = todayRows(
      [
        log({ date: TODAY, setIndex: 0, reps: 12 }),
        log({ date: TODAY, setIndex: 1, reps: 6 }),
        log({ date: '2026-12-20', setIndex: 0, reps: 10 }),
        log({ date: '2026-12-20', setIndex: 1, reps: 10 }),
      ],
      nameOf,
      TODAY,
    )
    expect(rows.map((r) => r.delta)).toEqual([2, -4])
  })

  it('resolve o nome do exercício pela lista e cai no id quando não encontra', () => {
    const rows = todayRows([log({ exerciseId: 'desconhecido' })], nameOf, TODAY)
    expect(rows[0].exerciseName).toBe('desconhecido')
  })

  it('com histórico vazio devolve lista vazia', () => {
    expect(todayRows([], nameOf, TODAY)).toEqual([])
  })
})

describe('coachNote — a frase que o Coach devolve depois do check-in', () => {
  it('fica vazia sem feedback em dia normal', () => {
    expect(coachNote(null, [], false)).toBe('')
  })

  it('elogia a recuperação sem feedback em dia de surf', () => {
    expect(coachNote(null, [], true)).toContain('Paddled out and recovered well')
  })

  it('sobe a carga em too_easy', () => {
    expect(coachNote('too_easy', [], false)).toContain('add load and trim rest')
  })

  it('reduz o volume em brutal', () => {
    expect(coachNote('brutal', [], false)).toContain('dial the volume back')
  })

  it('mantém a dose em just_right', () => {
    expect(coachNote('just_right', [], false)).toContain('keeps this dose')
  })

  it('reconhece que as articulações estão bem', () => {
    expect(coachNote('just_right', ['all_good'], false)).toContain('Joints feel good')
  })

  it('acumula vários pontos apertados ao mesmo tempo', () => {
    const note = coachNote('brutal', ['shoulder', 'lower_back', 'knees'], false)
    expect(note).toContain('Shoulders were tight')
    expect(note).toContain('Lower back was tight')
    expect(note).toContain('Knees were tight')
  })

  it('usa o vocabulário de surf quando a sessão foi de surf', () => {
    const note = coachNote('just_right', ['shoulder'], true)
    expect(note).toContain('after the paddle')
    expect(note).toContain('Both surf routines adapt too')
  })

  it('não acrescenta a frase de surf num dia normal', () => {
    const note = coachNote('just_right', ['knees'], false)
    expect(note).not.toContain('Both surf routines adapt too')
  })

  it('sozinho, all_good só fala das articulações — nada de "tight"', () => {
    // O componente garante a exclusividade (setJoints): all_good só entra
    // sozinho e qualquer articulação apertada limpa o all_good.
    const note = coachNote('just_right', ['all_good'], false)
    expect(note).toContain('Joints feel good')
    expect(note).not.toContain('tight')
  })
})

describe('isShortSession — quando a sessão não merece "Nice work"', () => {
  it('é curta abaixo de dois minutos', () => {
    expect(isShortSession({ elapsedSeconds: 119, setCount: 3 }, 3)).toBe(true)
  })

  it('deixa de ser curta a partir de dois minutos com set feito', () => {
    expect(isShortSession({ elapsedSeconds: 120, setCount: 1 }, 1)).toBe(false)
  })

  it('é curta sem nenhum set e sem nada logado, mesmo demorando', () => {
    expect(isShortSession({ elapsedSeconds: 900, setCount: 0 }, 0)).toBe(true)
  })

  it('não é curta quando algo foi logado, mesmo sem set contado', () => {
    expect(isShortSession({ elapsedSeconds: 900, setCount: 0 }, 2)).toBe(false)
  })

  it('é curta em zero segundos', () => {
    expect(isShortSession({ elapsedSeconds: 0, setCount: 0 }, 0)).toBe(true)
  })
})

describe('formatClock — o relógio do resumo', () => {
  it('formata zero', () => expect(formatClock(0)).toBe('00:00'))
  it('formata segundos', () => expect(formatClock(45)).toBe('00:45'))
  it('formata dois minutos exatos', () => expect(formatClock(120)).toBe('02:00'))
  it('preenche os segundos com zero à esquerda', () => expect(formatClock(65)).toBe('01:05'))
  it('passa de uma hora em minutos corridos', () => expect(formatClock(3661)).toBe('61:01'))
})
