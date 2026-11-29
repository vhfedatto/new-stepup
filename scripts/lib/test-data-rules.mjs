/**
 * v1.1.1 — regras PURAS (sem banco) que decidem o que é dado de teste comprovado. Usadas por
 * scripts/cleanup-test-data.mjs e testadas em scripts/test/test-data-rules.test.mjs.
 *
 * Princípio: nome parecido NÃO basta. Um registro só é candidato à exclusão com prova de origem:
 *  - ALUNO de teste: papel STUDENT, e-mail no domínio reservado aos testes (@test.dev), o MESMO carimbo de
 *    13 dígitos (Date.now() da suíte/roteiro) no e-mail e no nome, criação no instante do carimbo
 *    (created_at − carimbo entre −1 min e +10 min) e vínculos só com as contas de teste do seed
 *    (personal@stepup.dev / outro@stepup.dev). Além disso, não pode ser autor de nada de outra pessoa.
 *  - TREINO/EXERCÍCIO de teste: carimbo no nome que bate com o created_at, dono = conta de teste do seed.
 * Tudo o que falha em algum critério é PRESERVADO e, quando parece teste, SINALIZADO no relatório.
 */

export const TEST_EMAIL_DOMAIN = '@test.dev'
export const SEED_TEST_PERSONALS = ['personal@stepup.dev', 'outro@stepup.dev']
/** Tolerância entre o carimbo (relógio do cliente de teste) e o created_at (relógio do banco). */
export const STAMP_WINDOW_MS = { before: 60_000, after: 10 * 60_000 }

const STAMP = /(?<!\d)(\d{13})(?!\d)/

/** Carimbo Date.now() de 13 dígitos contido no texto (ou null). */
export function stampOf(text) {
  const match = STAMP.exec(text ?? '')
  return match ? Number(match[1]) : null
}

/** O carimbo do nome corresponde ao momento real de criação do registro. */
export function stampMatchesCreation(stamp, createdAtMs) {
  if (stamp === null || !Number.isFinite(createdAtMs)) return false
  const diff = createdAtMs - stamp
  return diff >= -STAMP_WINDOW_MS.before && diff <= STAMP_WINDOW_MS.after
}

export const isStampedRecord = (name, createdAtMs) => stampMatchesCreation(stampOf(name), createdAtMs)

/** Motivos pelos quais um usuário NÃO é aluno de teste comprovado ([] = comprovado, salvo autoria). */
export function studentEvidenceGaps(user) {
  const gaps = []
  if (user.role !== 'STUDENT') gaps.push('não é conta de aluno')
  const email = (user.email ?? '').toLowerCase()
  if (!email.endsWith(TEST_EMAIL_DOMAIN)) gaps.push(`e-mail fora do domínio ${TEST_EMAIL_DOMAIN}`)
  const emailStamp = stampOf(email.split('@')[0])
  const nameStamp = stampOf(user.name)
  if (emailStamp === null) gaps.push('e-mail sem carimbo de teste')
  if (nameStamp === null) gaps.push('nome sem carimbo de teste')
  if (emailStamp !== null && nameStamp !== null && emailStamp !== nameStamp) gaps.push('carimbo do nome diferente do e-mail')
  if (nameStamp !== null && !stampMatchesCreation(nameStamp, user.createdAtMs)) gaps.push('carimbo não corresponde à data de criação')
  return gaps
}

/** Parece teste (para o relatório), mesmo sem prova suficiente para excluir. */
export const looksLikeTest = text => stampOf(text) !== null || /\b(e2e|crud|teste?|demo|fluxo)\b/i.test(text ?? '')

const idSet = list => new Set(list.map(item => item.id))

/**
 * Plano de limpeza a partir de um retrato do banco. Não altera nada.
 * @param snapshot { users, links, workouts, exercises, workoutItems, executionItems, measurements, revisions, profiles, linkRequests }
 * @param options { includeOrphanTestWorkouts?: boolean } — remove também treinos de teste SEM histórico em alunos legítimos
 */
export function classify(snapshot, options = {}) {
  const { users, links, workouts, exercises, workoutItems, executionItems, measurements, revisions, profiles, linkRequests } = snapshot
  const personalsById = new Map(users.filter(u => u.role === 'PERSONAL').map(u => [u.id, u]))
  const seedPersonalIds = new Set([...personalsById.values()].filter(u => SEED_TEST_PERSONALS.includes(u.email)).map(u => u.id))
  const linksByUser = groupBy(links, link => link.userId)

  // ---------------------------------------------------------------- 1. alunos com prova de origem
  const evidenced = []
  const preservedSimilar = []
  for (const user of users) {
    if (user.role !== 'STUDENT') continue
    const gaps = studentEvidenceGaps(user)
    const userLinks = linksByUser.get(user.id) ?? []
    const foreign = userLinks.filter(link => !seedPersonalIds.has(link.personalId))
    if (foreign.length) gaps.push(`vínculo com personal fora das contas de teste (${foreign.map(l => personalsById.get(l.personalId)?.email ?? l.personalId).join(', ')})`)
    if (gaps.length === 0) evidenced.push(user)
    else if (looksLikeTest(user.name) || looksLikeTest(user.email)) preservedSimilar.push({ ...pick(user), reasons: gaps })
  }

  // ---------------------------------------------------------------- 2. autoria em dados de OUTRAS pessoas bloqueia a exclusão
  const candidateIds = new Set(evidenced.map(u => u.id))
  const blocked = new Map()
  const block = (userId, reason) => { if (candidateIds.has(userId)) blocked.set(userId, [...(blocked.get(userId) ?? []), reason]) }
  const measurementOwner = new Map(measurements.map(m => [m.id, m.userId]))
  for (const m of measurements) {
    for (const author of [m.recordedBy, m.revisedBy, m.discardedBy]) if (author != null && author !== m.userId) block(author, `autor de medida do usuário ${m.userId}`)
  }
  for (const r of revisions) if (r.revisedBy !== measurementOwner.get(r.measurementId)) block(r.revisedBy, `autor de correção na medida ${r.measurementId}`)
  for (const p of profiles) if (p.updatedBy != null && p.updatedBy !== p.userId) block(p.updatedBy, `editou a ficha do usuário ${p.userId}`)
  for (const l of links) if (l.permissionsUpdatedBy != null && l.permissionsUpdatedBy !== l.userId) block(l.permissionsUpdatedBy, `alterou permissões do vínculo ${l.id}`)
  // Ficha/medida de um candidato escrita por alguém que NÃO é o próprio candidato nem conta de teste: dado de terceiro.
  for (const m of measurements) if (candidateIds.has(m.userId)) for (const author of [m.recordedBy, m.revisedBy, m.discardedBy]) {
    if (author != null && author !== m.userId && !seedPersonalIds.has(author)) block(m.userId, `medida registrada por usuário ${author}, fora das contas de teste`)
  }
  for (const r of revisions) {
    const owner = measurementOwner.get(r.measurementId)
    if (candidateIds.has(owner) && r.revisedBy !== owner && !seedPersonalIds.has(r.revisedBy)) block(owner, `medida corrigida por usuário ${r.revisedBy}, fora das contas de teste`)
  }

  const students = evidenced.filter(u => !blocked.has(u.id))
  const flaggedStudents = evidenced.filter(u => blocked.has(u.id)).map(u => ({ ...pick(u), reasons: blocked.get(u.id) }))
  const studentIds = new Set(students.map(u => u.id))
  const studentLinks = links.filter(link => studentIds.has(link.userId))
  const linkIds = new Set(studentLinks.map(link => link.id))

  // ---------------------------------------------------------------- 3. treinos
  const removeWorkouts = []
  const flaggedWorkouts = []
  for (const w of workouts) {
    if (linkIds.has(w.studentId)) { removeWorkouts.push({ ...w, why: isStampedRecord(w.name, w.createdAtMs) ? 'treino de teste do aluno de teste' : 'pertence a aluno de teste (nome sem carimbo)' }); continue }
    if (!seedPersonalIds.has(w.personalId) || !isStampedRecord(w.name, w.createdAtMs)) continue
    const history = w.sessions > 0 || w.executions > 0
    const owner = links.find(link => link.id === w.studentId)
    const ownerName = users.find(u => u.id === owner?.userId)?.name ?? `vínculo ${w.studentId}`
    if (!history && options.includeOrphanTestWorkouts) removeWorkouts.push({ ...w, why: `treino de teste sem histórico em aluno legítimo (${ownerName})` })
    else flaggedWorkouts.push({ id: w.id, name: w.name, active: w.active, student: ownerName, sessions: w.sessions, executions: w.executions,
      reason: history ? 'treino de teste com histórico (conclusões/execuções) de aluno legítimo: preservado; sugestão: arquivar' : 'treino de teste sem histórico em aluno legítimo: preservado (use --include-orphan-test-workouts para remover)' })
  }
  const workoutIds = new Set(removeWorkouts.map(w => w.id))

  // ---------------------------------------------------------------- 4. exercícios (só se nada que fica os usa)
  const usedByKept = new Set([
    ...workoutItems.filter(item => !workoutIds.has(item.workoutId)).map(item => item.exerciseId),
    ...executionItems.filter(item => !workoutIds.has(item.workoutId)).map(item => item.exerciseId),
  ])
  const removeExercises = []
  const flaggedExercises = []
  for (const e of exercises) {
    if (!seedPersonalIds.has(e.personalId) || !isStampedRecord(e.name, e.createdAtMs)) continue
    if (usedByKept.has(e.id)) flaggedExercises.push({ id: e.id, name: e.name, active: e.active, reason: 'usado por treino/execução que permanece' })
    else removeExercises.push(e)
  }

  // ---------------------------------------------------------------- 5. dependentes (contagem exata esperada na exclusão)
  const removedMeasurements = measurements.filter(m => studentIds.has(m.userId))
  const removedMeasurementIds = idSet(removedMeasurements)
  const removed = {
    users: students.map(pick),
    links: studentLinks.map(l => ({ id: l.id, userId: l.userId, personalId: l.personalId, active: l.active })),
    workouts: removeWorkouts.map(w => ({ id: w.id, name: w.name, studentId: w.studentId, active: w.active, sessions: w.sessions, executions: w.executions, why: w.why })),
    exercises: removeExercises.map(e => ({ id: e.id, name: e.name, active: e.active })),
    counts: {
      users: students.length,
      students: studentLinks.length,
      workouts: removeWorkouts.length,
      workout_sessions: removeWorkouts.reduce((sum, w) => sum + w.sessions, 0),
      workout_executions: removeWorkouts.reduce((sum, w) => sum + w.executions, 0),
      execution_exercises: executionItems.filter(item => workoutIds.has(item.workoutId)).length,
      workout_exercises: workoutItems.filter(item => workoutIds.has(item.workoutId)).length,
      exercises: removeExercises.length,
      body_measurements: removedMeasurements.length,
      body_measurement_revisions: revisions.filter(r => removedMeasurementIds.has(r.measurementId)).length,
      student_profiles: profiles.filter(p => studentIds.has(p.userId)).length,
      link_requests: linkRequests.filter(r => studentIds.has(r.studentUserId)).length,
    },
  }

  return {
    removed,
    flagged: { students: flaggedStudents, workouts: flaggedWorkouts, exercises: flaggedExercises },
    preservedSimilar,
    planId: planId(removed),
  }
}

/** Identificador estável do plano (mesmos ids = mesmo plano). A exclusão exige o mesmo id do backup. */
export function planId(removed) {
  const ids = [removed.users, removed.links, removed.workouts, removed.exercises].map(list => list.map(item => item.id).sort((a, b) => a - b).join(','))
  let hash = 0xcbf29ce484222325n
  for (const char of ids.join('|')) {
    hash ^= BigInt(char.charCodeAt(0))
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn
  }
  return hash.toString(16).padStart(16, '0')
}

export const isEmptyPlan = plan => Object.values(plan.removed.counts).every(count => count === 0)

const dayInZone = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' })

/**
 * Possíveis inconsistências PREEXISTENTES (só relatório, nunca corrigidas aqui): mais de uma observação válida
 * do mesmo tipo no mesmo dia (America/Sao_Paulo) para usuários que permanecem. Duas pesagens podem ser
 * legítimas; a revisão é do titular, pela tela (Corrigir/Descartar).
 */
export function sameDayGroups(measurements, users, excludeUserIds = new Set()) {
  const names = new Map(users.map(u => [u.id, u.name]))
  const groups = new Map()
  for (const m of measurements) {
    if (m.discarded || excludeUserIds.has(m.userId)) continue
    const day = dayInZone.format(new Date(m.measuredAt))
    for (const [kind, value] of [['peso', m.weightKg], ['altura', m.heightCm]]) {
      if (value == null) continue
      const key = `${m.userId}|${kind}|${day}`
      groups.set(key, [...(groups.get(key) ?? []), { id: m.id, value, measuredAt: m.measuredAt }])
    }
  }
  return [...groups.entries()].filter(([, list]) => list.length > 1).map(([key, list]) => {
    const [userId, kind, day] = key.split('|')
    return { userId: Number(userId), name: names.get(Number(userId)) ?? null, kind, day, observations: list }
  })
}

function groupBy(list, key) {
  const map = new Map()
  for (const item of list) map.set(key(item), [...(map.get(key(item)) ?? []), item])
  return map
}

const pick = u => ({ id: u.id, name: u.name, email: u.email, active: u.active })
