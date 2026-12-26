// Tests for the workout engine's state machine: the bugs it already fixed must
// never come back. Each test is written against the exact invariant documented
// at the top of use-workout-engine.ts.
//
// Time is the hard part: the engine reads Date.now() and runs two 100ms
// setIntervals. Vitest's fake timers replace both, so a "block of 30 seconds"
// really elapses without waiting.

import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/sound', () => ({
  beepCountdown: vi.fn(),
  chimeComplete: vi.fn(),
  chimeFinish: vi.fn(),
  beepRestOver: vi.fn(),
  primeAudio: vi.fn(),
}))

import { useWorkoutEngine } from '@/hooks/use-workout-engine'
import type { PlayerExercise, PlayerSession } from '@/data/player-types'

function exercise(over: Partial<PlayerExercise> = {}): PlayerExercise {
  return {
    id: 'pushup',
    name: 'Push-Up',
    dose: '3 × 10',
    rank: 1,
    stress: {},
    type: 'reps',
    sets: 3,
    reps: 10,
    restSeconds: 30,
    surfCue: '',
    formTips: [],
    alternativeTags: [],
    alternatives: [],
    ...over,
  }
}

function session(exercises: PlayerExercise[]): PlayerSession {
  return {
    title: 'Sessão de teste',
    description: '',
    durationMin: 20,
    focusTags: [],
    exercises,
  }
}

/** Run the engine for `seconds` of fake time, flushing the 100ms intervals. */
function tick(seconds: number) {
  act(() => {
    vi.advanceTimersByTime(seconds * 1000)
  })
}

function mount(
  exercises: PlayerExercise[],
  opts: Partial<{ soundOn: boolean; startIndex: number; startSet: number }> = {},
) {
  const onFinish = vi.fn()
  const hook = renderHook(() =>
    useWorkoutEngine(session(exercises), {
      soundOn: opts.soundOn ?? false,
      onFinish,
      startIndex: opts.startIndex,
      startSet: opts.startSet,
    }),
  )
  return { ...hook, onFinish }
}

describe('useWorkoutEngine — avanço entre blocos', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('começa no primeiro exercício, set 1, em work e correndo', () => {
    const { result } = mount([exercise()])
    expect(result.current.phase).toBe('work')
    expect(result.current.exerciseIndex).toBe(0)
    expect(result.current.setNumber).toBe(1)
    expect(result.current.running).toBe(true)
  })

  it('do último set do último exercício vai para done, não para um descanso que não existe', () => {
    const { result } = mount([exercise({ sets: 1, restSeconds: 30 })])
    act(() => result.current.completeSet())
    expect(result.current.phase).toBe('done')
  })

  it('vai para o descanso quando o set acabou e ainda há exercício depois', () => {
    const { result } = mount([
      exercise({ id: 'a', sets: 1, restSeconds: 30 }),
      exercise({ id: 'b', name: 'B' }),
    ])
    act(() => result.current.completeSet())
    expect(result.current.phase).toBe('rest')
    expect(result.current.exerciseIndex).toBe(0)
  })

  it('do descanso segue para o próximo exercício, set 1', () => {
    const { result } = mount([
      exercise({ id: 'a', sets: 1, restSeconds: 10 }),
      exercise({ id: 'b', name: 'B', sets: 2 }),
    ])
    act(() => result.current.completeSet()) // work → rest
    act(() => result.current.goNext()) // rest → próximo exercício
    expect(result.current.phase).toBe('work')
    expect(result.current.exerciseIndex).toBe(1)
    expect(result.current.setNumber).toBe(1)
  })

  it('incrementa o set quando ainda há sets no mesmo exercício', () => {
    const { result } = mount([exercise({ sets: 2, restSeconds: 10 })])
    act(() => result.current.completeSet())
    act(() => result.current.goNext())
    expect(result.current.setNumber).toBe(2)
    expect(result.current.exerciseIndex).toBe(0)
  })

  it('termina na última série do último exercício: phase done e onFinish uma vez', () => {
    const { result, onFinish } = mount([exercise({ sets: 1, restSeconds: 10 })])
    act(() => result.current.completeSet()) // work → rest
    act(() => result.current.skipRest()) // rest do último → done
    expect(result.current.phase).toBe('done')
    expect(result.current.running).toBe(false)
    expect(onFinish).toHaveBeenCalledTimes(1)
  })

  it('nunca chama onFinish duas vezes, mesmo com Skip repetido no fim', () => {
    const { result, onFinish } = mount([exercise({ sets: 1, restSeconds: 0 })])
    act(() => result.current.completeSet())
    act(() => result.current.skipRest())
    act(() => result.current.goNext())
    act(() => result.current.goNext())
    expect(onFinish).toHaveBeenCalledTimes(1)
  })
})

describe('useWorkoutEngine — relógio e contagem', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('conta o tempo do bloco por tempo e avança sozinho quando o tempo acaba', () => {
    const { result } = mount([exercise({ type: 'time', durationSeconds: 3, restSeconds: 30 })])
    expect(result.current.total).toBe(3)
    tick(3)
    expect(result.current.phase).toBe('rest')
  })

  it('bloco de reps (total 1) NUNCA avança sozinho — espera o Set Complete', () => {
    const { result } = mount([exercise({ type: 'reps', sets: 1, restSeconds: 5 })])
    tick(60)
    expect(result.current.phase).toBe('work')
    expect(result.current.exerciseIndex).toBe(0)
  })

  it('pausado, o tempo não anda', () => {
    const { result } = mount([exercise({ type: 'time', durationSeconds: 10, restSeconds: 30 })])
    act(() => result.current.pause())
    tick(5)
    expect(result.current.remaining).toBe(10)
  })

  it('ao retomar, o bloco continua do ponto em que parou e não recomeça', () => {
    const { result } = mount([exercise({ type: 'time', durationSeconds: 10, restSeconds: 30 })])
    tick(3)
    act(() => result.current.pause())
    const frozen = result.current.remaining
    tick(30) // tempo parado não conta
    act(() => result.current.resume())
    expect(result.current.remaining).toBe(frozen)
    tick(1)
    expect(result.current.remaining).toBeLessThan(frozen)
  })

  it('elapsedSeconds exclui o tempo pausado', () => {
    const { result } = mount([exercise({ type: 'reps', sets: 1 })])
    tick(5)
    act(() => result.current.pause())
    tick(100)
    act(() => result.current.resume())
    tick(5)
    // 5s correndo + 100s parado + 5s correndo → só 10s contam
    expect(result.current.elapsedSeconds).toBeGreaterThanOrEqual(9)
    expect(result.current.elapsedSeconds).toBeLessThanOrEqual(12)
  })

  it('blockElapsed zera a cada novo bloco (é o count-up da série atual)', () => {
    const { result } = mount([exercise({ type: 'reps', sets: 2, restSeconds: 5 })])
    tick(4)
    expect(result.current.blockElapsed).toBeGreaterThanOrEqual(3)
    act(() => result.current.completeSet())
    expect(result.current.blockElapsed).toBe(0)
  })
})

describe('useWorkoutEngine — navegação Previous / Skip', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('Previous dentro do exercício volta um set', () => {
    const { result } = mount([exercise({ sets: 3 })], { startSet: 3 })
    act(() => result.current.goPrev())
    expect(result.current.setNumber).toBe(2)
    expect(result.current.exerciseIndex).toBe(0)
  })

  it('Previous no set 1 volta para o exercício anterior, set 1', () => {
    const { result } = mount([exercise({ id: 'a' }), exercise({ id: 'b' })], {
      startIndex: 1,
      startSet: 1,
    })
    act(() => result.current.goPrev())
    expect(result.current.exerciseIndex).toBe(0)
    expect(result.current.setNumber).toBe(1)
  })

  it('Previous no primeiríssimo set não navega para lugar nenhum', () => {
    const { result } = mount([exercise({ id: 'a' })])
    act(() => result.current.goPrev())
    expect(result.current.exerciseIndex).toBe(0)
    expect(result.current.setNumber).toBe(1)
    expect(result.current.phase).toBe('work')
  })

  it('Previous depois de terminar reabre em work sem disparar o relógio sozinho', () => {
    // Comportamento real do motor: voltar de uma sessão terminada devolve o
    // usuário ao bloco de trabalho, mas pausado — ele toca o play para
    // continuar. Nada de timer (nem som) começando por acidente.
    const { result } = mount(
      [exercise({ id: 'a' }), exercise({ id: 'b', sets: 1, restSeconds: 0 })],
      { startIndex: 1 },
    )
    act(() => result.current.completeSet())
    act(() => result.current.skipRest())
    expect(result.current.phase).toBe('done')
    expect(result.current.running).toBe(false)
    act(() => result.current.goPrev())
    expect(result.current.phase).toBe('work')
    expect(result.current.exerciseIndex).toBe(0)
    expect(result.current.running).toBe(false)
    act(() => result.current.toggleRunning())
    expect(result.current.running).toBe(true)
  })

  it('Previous durante a sessão mantém o relógio correndo', () => {
    const { result } = mount([exercise({ id: 'a', sets: 3 })], { startSet: 2 })
    expect(result.current.running).toBe(true)
    act(() => result.current.goPrev())
    expect(result.current.setNumber).toBe(1)
    expect(result.current.running).toBe(true)
  })

  it('Skip no descanso pula direto para o próximo bloco de trabalho', () => {
    const { result } = mount([
      exercise({ id: 'a', sets: 1, restSeconds: 60 }),
      exercise({ id: 'b' }),
    ])
    act(() => result.current.completeSet())
    expect(result.current.phase).toBe('rest')
    act(() => result.current.skipRest())
    expect(result.current.phase).toBe('work')
    expect(result.current.exerciseIndex).toBe(1)
  })
})

describe('useWorkoutEngine — descanso extra e troca de exercício', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('addRest soma 15s por padrão ao descanso', () => {
    const { result } = mount([
      exercise({ id: 'a', sets: 1, restSeconds: 30 }),
      exercise({ id: 'b', name: 'B' }),
    ])
    act(() => result.current.completeSet())
    act(() => result.current.addRest())
    expect(result.current.total).toBe(45)
  })

  it('addRest aceita outro valor', () => {
    const { result } = mount([
      exercise({ id: 'a', sets: 1, restSeconds: 30 }),
      exercise({ id: 'b', name: 'B' }),
    ])
    act(() => result.current.completeSet())
    act(() => result.current.addRest(45))
    expect(result.current.total).toBe(75)
  })

  it('addRest fora do descanso não faz nada', () => {
    const { result } = mount([exercise({ sets: 1, restSeconds: 30 })])
    act(() => result.current.addRest(45))
    expect(result.current.total).toBe(1) // bloco de reps = 1s
  })

  it('swapExercise troca o exercício no slot sem alterar os outros', () => {
    const replacement = exercise({ id: 'row', name: 'Remada', sets: 3 })
    const { result } = mount([exercise({ id: 'a' }), exercise({ id: 'b' })])
    act(() => result.current.swapExercise(1, replacement))
    expect(result.current.session.exercises[1].name).toBe('Remada')
    expect(result.current.session.exercises[0].id).toBe('a')
  })

  it('swapExercise no exercício atual ajusta o total do bloco novo', () => {
    const replacement = exercise({ id: 'row', type: 'time', durationSeconds: 40 })
    const { result } = mount([exercise({ id: 'a' })], {})
    act(() => result.current.pause())
    act(() => result.current.swapExercise(0, replacement))
    expect(result.current.total).toBe(40)
  })

  it('swapExercise não muta a sessão de entrada', () => {
    const original = [exercise({ id: 'a' })]
    const input = session(original)
    const onFinish = vi.fn()
    const { result } = renderHook(() => useWorkoutEngine(input, { soundOn: false, onFinish }))
    act(() => result.current.swapExercise(0, exercise({ id: 'row' })))
    expect(input.exercises[0].id).toBe('a')
  })
})

describe('useWorkoutEngine — proteção do estado inicial', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('clampeia um startIndex fora da faixa para o último exercício válido', () => {
    const { result } = mount([exercise({ id: 'a' }), exercise({ id: 'b' })], { startIndex: 99 })
    expect(result.current.exerciseIndex).toBe(1)
  })

  it('clampeia um startSet acima dos sets do exercício', () => {
    const { result } = mount([exercise({ sets: 2 })], { startSet: 99 })
    expect(result.current.setNumber).toBe(2)
  })

  it('aceita startSet válido', () => {
    const { result } = mount([exercise({ sets: 4 })], { startSet: 3 })
    expect(result.current.setNumber).toBe(3)
  })

  it('expõe exerciseCount e o próximo exercício para a UI', () => {
    const { result } = mount([exercise({ id: 'a' }), exercise({ id: 'b', name: 'B' })])
    expect(result.current.exerciseCount).toBe(2)
    expect(result.current.nextExercise?.name).toBe('B')
  })

  it('prevTargetLabel descreve o alvo do Previous para o leitor de tela', () => {
    const { result } = mount(
      [exercise({ id: 'a', name: 'A' }), exercise({ id: 'b', name: 'B' })],
      { startIndex: 1, startSet: 1 },
    )
    expect(result.current.prevTargetLabel).toContain('A')
  })

  it('prevTargetLabel avisa quando não há para onde voltar', () => {
    const { result } = mount([exercise({ id: 'a' })])
    expect(result.current.prevTargetLabel).toBe('This is the first exercise')
  })
})
