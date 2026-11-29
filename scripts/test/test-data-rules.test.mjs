// v1.1.1 — regras da limpeza de dados de teste (sem banco). Rode: npm run test:scripts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { classify, isEmptyPlan, sameDayGroups, stampOf, studentEvidenceGaps } from '../lib/test-data-rules.mjs'

const T = 1795871505042 // carimbo Date.now() típico dos E2E
const personal = { id: 1, name: 'Personal Demo', email: 'personal@stepup.dev', role: 'PERSONAL', active: true, createdAtMs: 0 }
const outro = { id: 2, name: 'Outro Personal', email: 'outro@stepup.dev', role: 'PERSONAL', active: true, createdAtMs: 0 }
const realPersonal = { id: 9, name: 'Paula Real', email: 'paula@academia.com', role: 'PERSONAL', active: true, createdAtMs: 0 }

const testStudent = (id, stamp = T + id, extra = {}) => ({ id, name: `Aluno E2E ${stamp}-421`, email: `aluno-e2e-${stamp}-421@test.dev`, role: 'STUDENT', active: true, createdAtMs: stamp + 2_000, ...extra })

function base() {
  return {
    users: [personal, outro, realPersonal,
      testStudent(10),
      { id: 3, name: 'Ana Beatriz Martins', email: 'aluno@stepup.dev', role: 'STUDENT', active: true, createdAtMs: 0 },
      { id: 11, name: 'Lucas Oliveira', email: 'lucas.oliveira@demo.stepup.dev', role: 'STUDENT', active: true, createdAtMs: 0 }],
    links: [
      { id: 100, userId: 10, personalId: 1, active: true, permissionsUpdatedBy: null },
      { id: 101, userId: 3, personalId: 1, active: true, permissionsUpdatedBy: 3 },
      { id: 102, userId: 11, personalId: 1, active: true, permissionsUpdatedBy: null },
    ],
    workouts: [
      { id: 500, name: `Treino E2E ${T + 10}-421`, personalId: 1, studentId: 100, active: true, createdAtMs: T + 10 + 5_000, sessions: 1, executions: 1 },
      { id: 501, name: 'Treino de Terça', personalId: 1, studentId: 100, active: false, createdAtMs: 0, sessions: 0, executions: 0 },
      { id: 502, name: 'Treino A - Inferiores', personalId: 1, studentId: 101, active: true, createdAtMs: 0, sessions: 5, executions: 0 },
      { id: 503, name: `Treino UX ${T}`, personalId: 1, studentId: 101, active: true, createdAtMs: T + 1_000, sessions: 2, executions: 0 },
      { id: 504, name: `Treino Vínculo ${T}`, personalId: 1, studentId: 101, active: true, createdAtMs: T + 1_000, sessions: 0, executions: 0 },
    ],
    exercises: [
      { id: 700, name: `Exercício E2E ${T + 10}-421`, personalId: 1, active: true, createdAtMs: T + 10 + 3_000 },
      { id: 701, name: 'Agachamento livre', personalId: 1, active: true, createdAtMs: 0 },
      { id: 702, name: `Vínculo ${T} Editado`, personalId: 1, active: false, createdAtMs: T + 500 },
      { id: 703, name: `Persistência ${T}`, personalId: 1, active: false, createdAtMs: T + 500 },
    ],
    workoutItems: [
      { workoutId: 500, exerciseId: 700 }, { workoutId: 500, exerciseId: 701 },
      { workoutId: 502, exerciseId: 701 }, { workoutId: 504, exerciseId: 702 },
    ],
    executionItems: [{ workoutId: 500, exerciseId: 700 }],
    measurements: [
      { id: 1, userId: 3, recordedBy: 3, measuredAt: '2026-11-29T03:33:11Z', weightKg: 62, heightCm: 172, discarded: false },
      { id: 2, userId: 3, recordedBy: 3, measuredAt: '2026-11-29T03:33:42Z', weightKg: null, heightCm: 174, discarded: false },
      { id: 3, userId: 10, recordedBy: 1, measuredAt: '2026-11-28T12:00:00Z', weightKg: 70, heightCm: null, discarded: false },
    ],
    revisions: [],
    profiles: [{ userId: 10, updatedBy: 1 }, { userId: 3, updatedBy: 3 }],
    linkRequests: [],
  }
}

test('carimbo: só 13 dígitos isolados', () => {
  assert.equal(stampOf('Aluno E2E 1795871505042-421'), 1795871505042)
  assert.equal(stampOf('telefone 11987654321'), null)
  assert.equal(stampOf('17958715050420'), null)
  assert.equal(stampOf(null), null)
})

test('aluno de teste exige domínio, mesmo carimbo no nome e no e-mail e criação no instante do carimbo', () => {
  assert.deepEqual(studentEvidenceGaps(testStudent(10)), [])
  assert.ok(studentEvidenceGaps(testStudent(10, T, { email: `aluno-e2e-${T}@gmail.com` })).some(g => g.includes('domínio')))
  assert.ok(studentEvidenceGaps(testStudent(10, T, { email: `aluno-e2e-${T + 1}@test.dev` })).some(g => g.includes('diferente')))
  assert.ok(studentEvidenceGaps(testStudent(10, T, { createdAtMs: T + 3 * 24 * 3600_000 })).some(g => g.includes('data de criação')))
  assert.ok(studentEvidenceGaps(testStudent(10, T, { name: 'Maria Souza' })).some(g => g.includes('nome sem carimbo')))
})

test('plano: remove o aluno de teste com tudo o que é dele e preserva os legítimos', () => {
  const plan = classify(base())
  assert.deepEqual(plan.removed.users.map(u => u.id), [10])
  assert.deepEqual(plan.removed.links.map(l => l.id), [100])
  assert.deepEqual(plan.removed.workouts.map(w => w.id).sort(), [500, 501])
  assert.match(plan.removed.workouts.find(w => w.id === 501).why, /sem carimbo/)
  assert.deepEqual(plan.removed.exercises.map(e => e.id).sort(), [700, 703])
  assert.equal(plan.removed.counts.workout_sessions, 1)
  assert.equal(plan.removed.counts.workout_executions, 1)
  assert.equal(plan.removed.counts.execution_exercises, 1)
  assert.equal(plan.removed.counts.workout_exercises, 2)
  assert.equal(plan.removed.counts.body_measurements, 1)
  assert.equal(plan.removed.counts.student_profiles, 1)
  // conta legítima com nome "Demo" e alunos de demonstração continuam; exercício usado por treino que fica também
  for (const id of [3, 11]) assert.ok(!plan.removed.users.some(u => u.id === id))
  assert.ok(!plan.removed.exercises.some(e => e.id === 701))
})

test('treinos de teste em aluno legítimo são sinalizados, não removidos; sem histórico só com opção explícita', () => {
  const plan = classify(base())
  assert.deepEqual(plan.flagged.workouts.map(w => w.id).sort(), [503, 504])
  assert.match(plan.flagged.workouts.find(w => w.id === 503).reason, /histórico/)
  assert.ok(plan.flagged.exercises.some(e => e.id === 702)) // usado pelo treino 504, que fica
  const withOption = classify(base(), { includeOrphanTestWorkouts: true })
  assert.ok(withOption.removed.workouts.some(w => w.id === 504))
  assert.ok(!withOption.removed.workouts.some(w => w.id === 503)) // tem conclusões: nunca
  assert.ok(withOption.removed.exercises.some(e => e.id === 702)) // ninguém mais o usa
  assert.notEqual(withOption.planId, plan.planId)
})

test('nome parecido sem prova de origem é preservado e listado como semelhante', () => {
  const snap = base()
  snap.users.push({ id: 12, name: 'Aluno Demo', email: 'aluno.demo@gmail.com', role: 'STUDENT', active: true, createdAtMs: 0 })
  snap.users.push(testStudent(13, T, { email: `fluxo-${T}@empresa.com.br`, name: `Aluno Fluxo ${T}` }))
  const plan = classify(snap)
  assert.ok(!plan.removed.users.some(u => u.id === 12 || u.id === 13))
  assert.ok(plan.preservedSimilar.some(u => u.id === 12))
  assert.ok(plan.preservedSimilar.some(u => u.id === 13 && u.reasons.some(r => r.includes('domínio'))))
})

test('vínculo com personal real ou autoria sobre dados de outra pessoa bloqueiam a exclusão', () => {
  const snap = base()
  snap.links.push({ id: 103, userId: 10, personalId: 9, active: true, permissionsUpdatedBy: null })
  let plan = classify(snap)
  assert.equal(plan.removed.users.length, 0)
  assert.ok(plan.preservedSimilar.some(u => u.id === 10 && u.reasons.some(r => r.includes('paula@academia.com'))))

  const authored = base()
  authored.measurements.push({ id: 9, userId: 3, recordedBy: 10, measuredAt: '2026-11-20T12:00:00Z', weightKg: 61, heightCm: null, discarded: false })
  plan = classify(authored)
  assert.equal(plan.removed.users.length, 0)
  assert.ok(plan.flagged.students.some(s => s.id === 10 && s.reasons.some(r => r.includes('usuário 3'))))
  // ... e os treinos dele não entram no plano
  assert.ok(!plan.removed.workouts.some(w => w.id === 500))
})

test('idempotência: depois de aplicado, o mesmo retrato sem os removidos gera plano vazio', () => {
  const snap = base()
  const plan = classify(snap)
  const gone = key => new Set(plan.removed[key].map(x => x.id))
  const users = gone('users'), links = gone('links'), workouts = gone('workouts'), exercises = gone('exercises')
  const after = {
    ...snap,
    users: snap.users.filter(u => !users.has(u.id)),
    links: snap.links.filter(l => !links.has(l.id)),
    workouts: snap.workouts.filter(w => !workouts.has(w.id)),
    exercises: snap.exercises.filter(e => !exercises.has(e.id)),
    workoutItems: snap.workoutItems.filter(i => !workouts.has(i.workoutId)),
    executionItems: snap.executionItems.filter(i => !workouts.has(i.workoutId)),
    measurements: snap.measurements.filter(m => !users.has(m.userId)),
    profiles: snap.profiles.filter(p => !users.has(p.userId)),
  }
  const again = classify(after)
  assert.ok(isEmptyPlan(again))
  assert.equal(classify(snap).planId, plan.planId) // determinístico
})

test('inconsistências de mesmo dia são só relatadas (dia em America/Sao_Paulo), nunca corrigidas', () => {
  const snap = base()
  const groups = sameDayGroups(snap.measurements, snap.users, new Set([10]))
  assert.equal(groups.length, 1)
  assert.equal(groups[0].kind, 'altura')
  assert.equal(groups[0].day, '2026-11-29')
  assert.deepEqual(groups[0].observations.map(o => o.value), [172, 174])
  // descartada não conta
  snap.measurements[0].discarded = true
  assert.equal(sameDayGroups(snap.measurements, snap.users).length, 0)
})
