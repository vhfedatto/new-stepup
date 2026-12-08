// Workout Player — temporizadores por timestamps (src/services/playerClock.ts).
// Roda com: node --experimental-strip-types --test "scripts/test/*.test.mjs"  (npm run test:scripts)
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  backFromLog, durationSeconds, elapsedMs, finishWork, formatClock, isTicking, parseState, pauseRest, pauseWork,
  reconcile, restartRest, restFinished, restRemainingMs, resumeRest, resumeWork, startRest, startWork, STALE_MS, storageKey,
} from '../../src/services/playerClock.ts'

const T0 = 1_800_000_000_000

test('cronômetro conta pelo relógio, mesmo sem nenhum "tick" no meio (aba em segundo plano)', () => {
  const work = startWork(1, 1, T0)
  assert.equal(elapsedMs(work, T0), 0)
  // nenhum intervalo rodou por 95 s (aba estrangulada / tela bloqueada): o tempo continua certo
  assert.equal(elapsedMs(work, T0 + 95_000), 95_000)
  assert.equal(formatClock(elapsedMs(work, T0 + 95_000)), '01:35')
  assert.equal(isTicking(work, T0), true)
})

test('pausar congela; retomar soma só o tempo em execução', () => {
  let work = startWork(1, 2, T0)
  work = pauseWork(work, T0 + 30_000)
  assert.equal(work.startedAt, null)
  assert.equal(elapsedMs(work, T0 + 600_000), 30_000) // 10 min pausado não contam
  assert.equal(isTicking(work, T0 + 600_000), false)
  assert.equal(pauseWork(work, T0 + 700_000), work) // pausar de novo não muda nada
  work = resumeWork(work, T0 + 600_000)
  assert.equal(elapsedMs(work, T0 + 612_000), 42_000)
  assert.equal(resumeWork(work, T0 + 650_000), work) // retomar duas vezes não zera
})

test('concluir série para o cronômetro; voltar devolve pausado com o tempo medido', () => {
  const log = finishWork(startWork(3, 1, T0), T0 + 41_600)
  assert.deepEqual(log, { kind: 'log', position: 3, setNumber: 1, workedMs: 41_600 })
  assert.equal(durationSeconds(log.workedMs), 42)
  const back = backFromLog(log)
  assert.equal(back.kind, 'work')
  assert.equal(back.startedAt, null)
  assert.equal(elapsedMs(back, T0 + 999_999), 41_600)
  assert.deepEqual(backFromLog({ kind: 'log', position: 3, setNumber: 1, workedMs: null }), { kind: 'idle' })
})

test('duração enviada: nada sem medição, nada abaixo de 1 s, teto de 6 h', () => {
  assert.equal(durationSeconds(null), undefined)
  assert.equal(durationSeconds(400), undefined)
  assert.equal(durationSeconds(1_000), 1)
  assert.equal(durationSeconds(30 * 60 * 60 * 1000), 21_600)
  assert.equal(durationSeconds(Number.NaN), undefined)
})

test('relógio do sistema voltando para trás não gera tempo negativo', () => {
  const work = startWork(1, 1, T0)
  assert.equal(elapsedMs(work, T0 - 5_000), 0)
  const rest = startRest(1, 2, 30, T0)
  assert.equal(restRemainingMs(rest, T0 - 5_000), 30_000) // nunca passa da duração prescrita
})

test('descanso regressivo: 00:30 → 00:29 → ... → 00:00, nunca negativo', () => {
  const rest = startRest(2, 2, 30, T0)
  assert.equal(formatClock(restRemainingMs(rest, T0), 'down'), '00:30')
  assert.equal(formatClock(restRemainingMs(rest, T0 + 1), 'down'), '00:30') // arredonda para cima
  assert.equal(formatClock(restRemainingMs(rest, T0 + 1_000), 'down'), '00:29')
  assert.equal(formatClock(restRemainingMs(rest, T0 + 3_000), 'down'), '00:27')
  assert.equal(restFinished(rest, T0 + 29_999), false)
  assert.equal(restFinished(rest, T0 + 30_000), true)
  assert.equal(restRemainingMs(rest, T0 + 90_000), 0) // voltou depois do fim: 0, não -60
  assert.equal(isTicking(rest, T0 + 90_000), false)
})

test('descanso: pausar, retomar, reiniciar', () => {
  let rest = startRest(1, 3, 60, T0)
  rest = pauseRest(rest, T0 + 15_000)
  assert.equal(restRemainingMs(rest, T0 + 500_000), 45_000)
  rest = resumeRest(rest, T0 + 500_000)
  assert.equal(restRemainingMs(rest, T0 + 510_000), 35_000)
  rest = restartRest(rest, T0 + 520_000)
  assert.equal(restRemainingMs(rest, T0 + 520_000), 60_000)
})

test('formatação: horas quando passa de 59:59', () => {
  assert.equal(formatClock(3_725_000), '1:02:05')
  assert.equal(formatClock(-10), '00:00')
})

test('reconciliação com o servidor: série já salva (outro aparelho/retry) descarta o cronômetro', () => {
  const items = [{ position: 1, done: false, skipped: false, savedSets: 1 }, { position: 2, done: true, skipped: false, savedSets: 3 }]
  assert.equal(reconcile(startWork(1, 2, T0), items).kind, 'work') // próxima série: mantém
  assert.equal(reconcile(startWork(1, 1, T0), items).kind, 'idle') // série 1 já salva
  assert.equal(reconcile(startRest(1, 2, 30, T0), items).kind, 'rest')
  assert.equal(reconcile(startRest(1, 3, 30, T0), items).kind, 'idle')
  assert.equal(reconcile(startRest(2, 4, 30, T0), items).kind, 'idle') // exercício já concluído: sem descanso pendente
  assert.equal(reconcile(startWork(2, 4, T0), items).kind, 'work') // série extra num exercício concluído
  assert.equal(reconcile(startWork(9, 1, T0), items).kind, 'idle') // exercício inexistente
  assert.equal(reconcile(startWork(1, 2, T0), [{ position: 1, done: false, skipped: true, savedSets: 1 }]).kind, 'idle')
})

test('estado salvo: recupera depois do refresh, ignora outra execução, corrompido ou velho demais', () => {
  const saved = JSON.stringify({ v: 1, executionId: 7, view: 2, activity: startWork(2, 1, T0), touchedAt: T0 })
  const restored = parseState(saved, 7, T0 + 20_000)
  assert.equal(restored.view, 2)
  assert.equal(restored.activity.kind, 'work')
  assert.equal(elapsedMs(restored.activity, T0 + 20_000), 20_000) // o refresh não zera nem perde o tempo
  assert.equal(parseState(saved, 8, T0).activity.kind, 'idle')
  assert.equal(parseState('{nope', 7, T0).activity.kind, 'idle')
  assert.equal(parseState(JSON.stringify({ v: 1, executionId: 7, view: 2, activity: { kind: 'work', position: 'x' }, touchedAt: T0 }), 7, T0).activity.kind, 'idle')
  const stale = parseState(saved, 7, T0 + STALE_MS + 1)
  assert.equal(stale.activity.kind, 'idle')
  assert.equal(stale.view, 2) // continua no mesmo exercício, só sem o cronômetro esquecido
  assert.equal(storageKey(7), 'stepup.player.7')
})
