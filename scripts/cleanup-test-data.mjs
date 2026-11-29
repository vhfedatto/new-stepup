#!/usr/bin/env node
/**
 * v1.1.1 — limpeza MANUAL e auditável de dados de teste no banco de desenvolvimento/demonstração.
 * Nunca roda sozinho (nem ao subir o app, nem pelo Playwright). Regras em scripts/lib/test-data-rules.mjs.
 *
 *   node scripts/cleanup-test-data.mjs report   --database stepup
 *       DRY-RUN: lê o banco, classifica e grava o relatório. Não altera nada.
 *   node scripts/cleanup-test-data.mjs backup   --database stepup
 *       Backup verificável: pg_dump completo (conferido com pg_restore --list) + CSV das linhas afetadas
 *       + plano + relatório + manifest.json com SHA-256 de cada arquivo. Não altera o banco.
 *   node scripts/cleanup-test-data.mjs rehearse --database stepup --backup <pasta>
 *       Ensaio: restaura o backup num banco DESCARTÁVEL (stepup_cleanup_rehearsal), executa a exclusão lá,
 *       confere integridade, preservação dos dados legítimos e idempotência, e apaga o banco de ensaio.
 *   node scripts/cleanup-test-data.mjs apply    --database stepup --confirm stepup --backup <pasta> --plan <id>
 *       EXCLUSÃO REAL. Só com autorização explícita. Exige: o mesmo plano do backup (id), backup íntegro,
 *       ambiente de desenvolvimento. Tudo numa transação; cada DELETE confere a contagem esperada e qualquer
 *       diferença desfaz tudo. Rodar de novo depois não remove nada (idempotente).
 *
 * Opções: --include-orphan-test-workouts (remove também treinos de teste SEM histórico em alunos legítimos).
 * Variáveis: STEPUP_PG_CONTAINER (padrão stepup-postgres), DB_USERNAME (padrão stepup).
 *
 * Proteções: só PostgreSQL local via Docker; o banco precisa ter o seed de desenvolvimento aplicado
 * (flyway "seed dev users") e as contas de teste do seed; recusa o banco dos E2E; nome do banco sempre explícito.
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { E2E_MARKER } from './e2e-db-lib.mjs'
import { classify, isEmptyPlan, sameDayGroups, SEED_TEST_PERSONALS } from './lib/test-data-rules.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const container = process.env.STEPUP_PG_CONTAINER || 'stepup-postgres'
const dbUser = process.env.DB_USERNAME || 'stepup'
const REHEARSAL_DB = 'stepup_cleanup_rehearsal'
const REHEARSAL_MARKER = 'stepup-cleanup-rehearsal: cópia descartável criada por scripts/cleanup-test-data.mjs'
const BACKUP_ROOT = join(root, '.stepup-backups')

const [command, ...rest] = process.argv.slice(2)
const flag = name => rest.includes(name)
const option = name => { const i = rest.indexOf(name); return i >= 0 ? rest[i + 1] : undefined }
const options = { includeOrphanTestWorkouts: flag('--include-orphan-test-workouts') }

function fail(message) {
  console.error(`\n✖ ${message}\n`)
  process.exit(1)
}

// ---------------------------------------------------------------- acesso ao PostgreSQL (docker exec)

function psql(database, sql) {
  const result = spawnSync('docker', ['exec', '-i', container, 'psql', '-v', 'ON_ERROR_STOP=1', '-X', '-q', '-U', dbUser, '-d', database, '-tA', '-f', '-'],
    { input: sql, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  if (result.error || result.status !== 0) throw new Error(`psql (${database}): ${(result.stderr || result.error?.message || '').trim()}`)
  return result.stdout
}

function docker(args, input) {
  const result = spawnSync('docker', ['exec', ...(input ? ['-i'] : []), container, ...args], { input, maxBuffer: 2 * 1024 * 1024 * 1024 })
  if (result.error || result.status !== 0) throw new Error(`${args[0]}: ${(result.stderr?.toString() || result.error?.message || '').trim()}`)
  return result.stdout
}

const literal = text => `'${String(text).replace(/'/g, "''")}'`
const ids = list => `ARRAY[${list.map(item => Number(item.id ?? item)).join(',')}]::bigint[]`

// ---------------------------------------------------------------- retrato do banco

function hasColumn(database, table, column) {
  return psql(database, `SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ${literal(table)} AND column_name = ${literal(column)};`).trim() === '1'
}

function snapshot(database) {
  const v11 = hasColumn(database, 'body_measurements', 'discarded_at')
  const ms = col => `(extract(epoch from ${col}) * 1000)::bigint`
  const agg = (select, from) => `(SELECT coalesce(json_agg(${select}), '[]'::json) FROM ${from})`
  const sql = `SELECT json_build_object(
    'database', current_database(),
    'dbComment', (SELECT shobj_description(oid, 'pg_database') FROM pg_database WHERE datname = current_database()),
    'flyway', ${agg(`json_build_object('version', version, 'description', description, 'success', success)`, 'flyway_schema_history')},
    'v11', ${v11},
    'users', ${agg(`json_build_object('id', id, 'name', name, 'email', email, 'role', role, 'active', active, 'createdAtMs', ${ms('created_at')}) ORDER BY id`, 'users')},
    'links', ${agg(`json_build_object('id', id, 'userId', user_id, 'personalId', personal_id, 'active', active, 'permissionsUpdatedBy', permissions_updated_by) ORDER BY id`, 'students')},
    'workouts', ${agg(`json_build_object('id', w.id, 'name', w.name, 'personalId', w.personal_id, 'studentId', w.student_id, 'active', w.active, 'createdAtMs', ${ms('w.created_at')},
        'sessions', (SELECT count(*) FROM workout_sessions s WHERE s.workout_id = w.id), 'executions', (SELECT count(*) FROM workout_executions e WHERE e.workout_id = w.id)) ORDER BY w.id`, 'workouts w')},
    'exercises', ${agg(`json_build_object('id', id, 'name', name, 'personalId', personal_id, 'active', active, 'createdAtMs', ${ms('created_at')}) ORDER BY id`, 'exercises')},
    'workoutItems', ${agg(`json_build_object('workoutId', workout_id, 'exerciseId', exercise_id)`, 'workout_exercises')},
    'executionItems', ${agg(`json_build_object('workoutId', we.workout_id, 'exerciseId', x.exercise_id)`, 'execution_exercises x JOIN workout_executions we ON we.id = x.execution_id')},
    'measurements', ${agg(`json_build_object('id', id, 'userId', user_id, 'recordedBy', recorded_by, 'measuredAt', measured_at, 'weightKg', weight_kg, 'heightCm', height_cm,
        'revisedBy', ${v11 ? 'revised_by' : 'NULL'}, 'discardedBy', ${v11 ? 'discarded_by' : 'NULL'}, 'discarded', ${v11 ? 'discarded_at IS NOT NULL' : 'false'}) ORDER BY id`, 'body_measurements')},
    'revisions', ${v11 ? agg(`json_build_object('id', id, 'measurementId', measurement_id, 'revisedBy', revised_by)`, 'body_measurement_revisions') : `'[]'::json`},
    'profiles', ${agg(`json_build_object('userId', user_id, 'updatedBy', updated_by)`, 'student_profiles')},
    'linkRequests', ${agg(`json_build_object('id', id, 'personalId', personal_id, 'studentUserId', student_user_id)`, 'link_requests')}
  );`
  return JSON.parse(psql(database, sql))
}

/** Ambiente autorizado = banco de desenvolvimento/demonstração com o seed de dev e as contas de teste. */
function assertDevEnvironment(snap, expected) {
  if (snap.database !== expected) fail(`Conectado a "${snap.database}", esperado "${expected}". Nada foi alterado.`)
  if (snap.dbComment === E2E_MARKER) fail(`"${snap.database}" é o banco dos testes E2E; esta rotina é para o banco de desenvolvimento/demonstração.`)
  if (!snap.flyway.some(row => row.description === 'seed dev users' && row.success)) fail(`"${snap.database}" não tem o seed de desenvolvimento (profile dev). Recusado: pode não ser um banco de desenvolvimento.`)
  const emails = new Set(snap.users.filter(u => u.role === 'PERSONAL').map(u => u.email))
  if (!SEED_TEST_PERSONALS.some(email => emails.has(email))) fail('As contas de teste do seed (personal@stepup.dev) não existem neste banco. Recusado.')
}

// ---------------------------------------------------------------- relatório

function render(snap, plan, inconsistencies) {
  const c = plan.removed.counts
  const lines = []
  const table = (head, rows) => { lines.push(`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map(r => `| ${r.join(' | ')} |`), '') }
  const workoutsByLink = new Map()
  for (const w of plan.removed.workouts) workoutsByLink.set(w.studentId, [...(workoutsByLink.get(w.studentId) ?? []), w])
  lines.push(`# Relatório de limpeza de dados de teste (DRY-RUN)`, '',
    `- Banco: \`${snap.database}\` (container \`${container}\`), migrations: ${snap.flyway.filter(f => f.version).map(f => f.version).at(-1)}${snap.v11 ? '' : ' (sem V11: a auditoria de medidas ainda não existe neste banco)'}`,
    `- Gerado em: ${new Date().toISOString()}`, `- Plano: \`${plan.planId}\`${options.includeOrphanTestWorkouts ? ' (com --include-orphan-test-workouts)' : ''}`, '',
    '## Critérios', '',
    '- Aluno: papel STUDENT, e-mail `@test.dev`, mesmo carimbo de 13 dígitos (Date.now()) no e-mail e no nome, criação no instante do carimbo (−1 min a +10 min), vínculos só com as contas de teste do seed, e nenhuma autoria sobre dados de outras pessoas.',
    '- Treino/exercício: carimbo no nome que corresponde ao `created_at`, dono = conta de teste do seed; exercício só sai se nada que permanece o usa.',
    '- Nome parecido sozinho nunca é critério de exclusão.', '',
    '## Resumo do que seria removido', '')
  table(['Tabela', 'Linhas'], Object.entries(c).map(([k, v]) => [`\`${k}\``, String(v)]))
  lines.push('## Alunos de teste comprovados', '')
  table(['user id', 'Nome', 'E-mail', 'Conta ativa', 'Vínculos', 'Treinos'], plan.removed.users.map(u => {
    const links = plan.removed.links.filter(l => l.userId === u.id)
    const workouts = links.flatMap(l => workoutsByLink.get(l.id) ?? [])
    return [u.id, u.name, u.email, u.active ? 'sim' : 'não', links.map(l => `${l.id}${l.active ? '' : ' (encerrado)'}`).join(', '), workouts.map(w => w.id).join(', ') || '—']
  }))
  lines.push('## Treinos a remover', '')
  table(['id', 'Nome', 'Ativo', 'Conclusões', 'Execuções', 'Motivo'], plan.removed.workouts.map(w => [w.id, w.name, w.active ? 'sim' : 'arquivado', w.sessions, w.executions, w.why]))
  lines.push('## Exercícios a remover', '')
  table(['id', 'Nome', 'Ativo'], plan.removed.exercises.map(e => [e.id, e.name, e.active ? 'sim' : 'desativado']))
  lines.push('## Sinalizados — NÃO removidos', '')
  if (!plan.flagged.students.length && !plan.flagged.workouts.length && !plan.flagged.exercises.length) lines.push('Nenhum.', '')
  if (plan.flagged.students.length) table(['Aluno', 'E-mail', 'Motivo'], plan.flagged.students.map(s => [s.name, s.email, s.reasons.join('; ')]))
  if (plan.flagged.workouts.length) table(['Treino', 'Aluno', 'Conclusões', 'Execuções', 'Motivo'], plan.flagged.workouts.map(w => [`${w.id} · ${w.name}`, w.student, w.sessions, w.executions, w.reason]))
  if (plan.flagged.exercises.length) table(['Exercício', 'Motivo'], plan.flagged.exercises.map(e => [`${e.id} · ${e.name}`, e.reason]))
  lines.push('## Semelhantes a teste, PRESERVADOS (sem prova de origem)', '')
  if (!plan.preservedSimilar.length) lines.push('Nenhum.', '')
  else table(['Nome', 'E-mail', 'Por que fica'], plan.preservedSimilar.map(s => [s.name, s.email, s.reasons.join('; ')]))
  lines.push('## Medidas: possíveis inconsistências preexistentes (não corrigidas)', '')
  if (!inconsistencies.length) lines.push('Nenhuma.', '')
  else table(['Usuário', 'Tipo', 'Dia', 'Observações'], inconsistencies.map(g => [`${g.userId} · ${g.name}`, g.kind, g.day, g.observations.map(o => `#${o.id}: ${o.value} (${o.measuredAt})`).join('; ')]))
  lines.push('Revisão pelo titular em Meu perfil › Medidas (Corrigir ou Descartar). Duas pesagens no mesmo dia podem ser legítimas.', '')
  return lines.join('\n')
}

function stampNow() {
  const d = new Date()
  const p = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

function analyze(database) {
  const snap = snapshot(database)
  assertDevEnvironment(snap, database)
  const plan = classify(snap, options)
  const inconsistencies = sameDayGroups(snap.measurements, snap.users, new Set(plan.removed.users.map(u => u.id)))
  return { snap, plan, inconsistencies }
}

function summary(plan) {
  const c = plan.removed.counts
  console.log(`  alunos: ${c.users} (vínculos ${c.students}) · treinos: ${c.workouts} (conclusões ${c.workout_sessions}, execuções ${c.workout_executions}) · exercícios: ${c.exercises} · medidas: ${c.body_measurements}`)
  console.log(`  sinalizados (não removidos): ${plan.flagged.students.length} aluno(s), ${plan.flagged.workouts.length} treino(s), ${plan.flagged.exercises.length} exercício(s)`)
  console.log(`  semelhantes preservados: ${plan.preservedSimilar.length}`)
  console.log(`  plano: ${plan.planId}`)
}

// ---------------------------------------------------------------- exclusão (transação com contagens conferidas)

function deleteSql(plan, database, v11) {
  const c = plan.removed.counts
  const W = ids(plan.removed.workouts), E = ids(plan.removed.exercises), U = ids(plan.removed.users), L = ids(plan.removed.links)
  const step = (label, statement, expected) => `
  ${statement};
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> ${expected} THEN RAISE EXCEPTION '${label}: esperado ${expected}, obtido %% — nada foi removido', n; END IF;
  RAISE NOTICE '${label}: %', n;`.replace('%%', '%')
  return `BEGIN;
DO $cleanup$
DECLARE n bigint;
BEGIN
  IF current_database() <> ${literal(database)} THEN RAISE EXCEPTION 'banco inesperado: %', current_database(); END IF;
  -- v1.2.0 / v0.1.1: anamnese e Nutrição não fazem parte deste plano. Se algum aluno do plano tiver dados
  -- nessas tabelas, aborta antes de qualquer DELETE (dado sensível nunca é apagado sem um plano que o liste).
  IF to_regclass('public.anamneses') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM anamneses WHERE user_id = ANY(${U})) OR EXISTS (SELECT 1 FROM anamnesis_erasures WHERE user_id = ANY(${U}))
       OR EXISTS (SELECT 1 FROM nutrition_links WHERE student_user_id = ANY(${U})) THEN
      RAISE EXCEPTION 'alunos do plano têm anamnese ou vínculo de nutrição (v1.2.0): gere um novo plano — nada foi removido';
    END IF;
  END IF;
  ${step('execution_exercises', `DELETE FROM execution_exercises WHERE execution_id IN (SELECT id FROM workout_executions WHERE workout_id = ANY(${W}))`, c.execution_exercises)}
  ${step('workout_executions', `DELETE FROM workout_executions WHERE workout_id = ANY(${W})`, c.workout_executions)}
  ${step('workout_sessions', `DELETE FROM workout_sessions WHERE workout_id = ANY(${W})`, c.workout_sessions)}
  ${step('workout_exercises', `DELETE FROM workout_exercises WHERE workout_id = ANY(${W})`, c.workout_exercises)}
  ${step('workouts', `DELETE FROM workouts WHERE id = ANY(${W})`, c.workouts)}
  ${step('exercises', `DELETE FROM exercises WHERE id = ANY(${E})`, c.exercises)}
  ${step('link_requests', `DELETE FROM link_requests WHERE student_user_id = ANY(${U})`, c.link_requests)}
  ${v11 ? step('body_measurement_revisions', `DELETE FROM body_measurement_revisions WHERE measurement_id IN (SELECT id FROM body_measurements WHERE user_id = ANY(${U}))`, c.body_measurement_revisions) : ''}
  ${step('body_measurements', `DELETE FROM body_measurements WHERE user_id = ANY(${U})`, c.body_measurements)}
  ${step('student_profiles', `DELETE FROM student_profiles WHERE user_id = ANY(${U})`, c.student_profiles)}
  ${step('students', `DELETE FROM students WHERE id = ANY(${L}) AND user_id = ANY(${U})`, c.students)}
  ${step('users', `DELETE FROM users WHERE id = ANY(${U}) AND role = 'STUDENT' AND email LIKE '%@test.dev'`, c.users)}
END
$cleanup$;
COMMIT;
`
}

// ---------------------------------------------------------------- backup verificável

const sha256 = buffer => createHash('sha256').update(buffer).digest('hex')

function rowsSql(plan, v11) {
  const W = ids(plan.removed.workouts), E = ids(plan.removed.exercises), U = ids(plan.removed.users), L = ids(plan.removed.links)
  return {
    users: `SELECT * FROM users WHERE id = ANY(${U}) ORDER BY id`,
    students: `SELECT * FROM students WHERE id = ANY(${L}) ORDER BY id`,
    workouts: `SELECT * FROM workouts WHERE id = ANY(${W}) ORDER BY id`,
    workout_exercises: `SELECT * FROM workout_exercises WHERE workout_id = ANY(${W}) ORDER BY id`,
    workout_sessions: `SELECT * FROM workout_sessions WHERE workout_id = ANY(${W}) ORDER BY id`,
    workout_executions: `SELECT * FROM workout_executions WHERE workout_id = ANY(${W}) ORDER BY id`,
    execution_exercises: `SELECT x.* FROM execution_exercises x JOIN workout_executions e ON e.id = x.execution_id WHERE e.workout_id = ANY(${W}) ORDER BY x.id`,
    exercises: `SELECT * FROM exercises WHERE id = ANY(${E}) ORDER BY id`,
    body_measurements: `SELECT * FROM body_measurements WHERE user_id = ANY(${U}) ORDER BY id`,
    ...(v11 ? { body_measurement_revisions: `SELECT r.* FROM body_measurement_revisions r JOIN body_measurements m ON m.id = r.measurement_id WHERE m.user_id = ANY(${U}) ORDER BY r.id` } : {}),
    student_profiles: `SELECT * FROM student_profiles WHERE user_id = ANY(${U}) ORDER BY user_id`,
    link_requests: `SELECT * FROM link_requests WHERE student_user_id = ANY(${U}) ORDER BY id`,
  }
}

function verifyDump(file) {
  const list = docker(['pg_restore', '-l'], readFileSync(file)).toString()
  const tables = ['users', 'students', 'workouts', 'workout_sessions', 'exercises', 'body_measurements']
  const missing = tables.filter(t => !new RegExp(`TABLE DATA public ${t} `).test(list))
  if (missing.length) throw new Error(`dump sem dados de: ${missing.join(', ')}`)
  return list.split('\n').filter(line => line.includes('TABLE DATA')).length
}

function verifyBackup(dir, plan, database) {
  const manifestFile = join(dir, 'manifest.json')
  if (!existsSync(manifestFile)) fail(`Backup sem manifest.json: ${dir}`)
  const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'))
  if (manifest.database !== database) fail(`O backup é do banco "${manifest.database}", não de "${database}".`)
  for (const [name, info] of Object.entries(manifest.files)) {
    const file = join(dir, name)
    if (!existsSync(file) || sha256(readFileSync(file)) !== info.sha256) fail(`Backup alterado ou incompleto: ${name} não confere com o SHA-256 do manifest.`)
  }
  if (plan && manifest.planId !== plan.planId) fail(`Os dados mudaram desde o backup (plano do backup ${manifest.planId}, plano atual ${plan.planId}). Gere relatório e backup novos.`)
  verifyDump(join(dir, 'full.dump'))
  return manifest
}

function backup(database) {
  const { snap, plan, inconsistencies } = analyze(database)
  const dir = join(BACKUP_ROOT, `cleanup-${database}-${stampNow()}`)
  mkdirSync(join(dir, 'rows'), { recursive: true })
  const files = {}
  const save = (name, content, rows) => { writeFileSync(join(dir, name), content); files[name] = { sha256: sha256(Buffer.from(content)), bytes: Buffer.byteLength(content), ...(rows !== undefined ? { rows } : {}) } }

  const dump = docker(['pg_dump', '-U', dbUser, '-Fc', database])
  save('full.dump', dump)
  const tableData = verifyDump(join(dir, 'full.dump'))

  for (const [table, sql] of Object.entries(rowsSql(plan, snap.v11))) {
    const csv = psql(database, `COPY (${sql}) TO STDOUT WITH (FORMAT csv, HEADER true);`)
    const rows = Number(psql(database, `SELECT count(*) FROM (${sql}) t;`).trim())
    const expected = table === 'students' ? plan.removed.counts.students : plan.removed.counts[table]
    if (expected !== undefined && rows !== expected) fail(`Backup: ${table} tem ${rows} linha(s), o plano espera ${expected}.`)
    save(`rows/${table}.csv`, csv, rows)
  }
  save('plan.json', JSON.stringify(plan, null, 2))
  save('report.md', render(snap, plan, inconsistencies))
  const manifest = { database, container, createdAt: new Date().toISOString(), planId: plan.planId, options, migrations: snap.flyway.filter(f => f.version).map(f => f.version), dumpTableData: tableData, files }
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2))
  verifyBackup(dir, plan, database)
  console.log(`Backup verificado em ${dir}`)
  console.log(`  full.dump: ${(dump.length / 1024).toFixed(0)} KiB, ${tableData} tabelas com dados (pg_restore --list OK) · SHA-256 no manifest.json`)
  summary(plan)
  return dir
}

// ---------------------------------------------------------------- ensaio numa cópia descartável

function dropRehearsal() {
  const exists = psql('postgres', `SELECT 1 FROM pg_database WHERE datname = ${literal(REHEARSAL_DB)};`).trim() === '1'
  if (!exists) return
  const comment = psql('postgres', `SELECT shobj_description(oid, 'pg_database') FROM pg_database WHERE datname = ${literal(REHEARSAL_DB)};`).trim()
  if (comment !== REHEARSAL_MARKER) fail(`${REHEARSAL_DB} existe sem a marca de banco de ensaio. Não foi tocado.`)
  psql('postgres', `DROP DATABASE ${REHEARSAL_DB};`)
}

function rehearse(database, dir) {
  const manifest = verifyBackup(dir, null, database)
  dropRehearsal()
  psql('postgres', `CREATE DATABASE ${REHEARSAL_DB} OWNER ${dbUser};`)
  psql('postgres', `COMMENT ON DATABASE ${REHEARSAL_DB} IS ${literal(REHEARSAL_MARKER)};`)
  try {
    docker(['pg_restore', '-U', dbUser, '-d', REHEARSAL_DB, '--no-owner', '--exit-on-error'], readFileSync(join(dir, 'full.dump')))
    const before = snapshot(REHEARSAL_DB)
    const plan = classify(before, manifest.options ?? options)
    if (plan.planId !== manifest.planId) fail(`Cópia restaurada gera outro plano (${plan.planId} ≠ ${manifest.planId}).`)
    psql(REHEARSAL_DB, deleteSql(plan, REHEARSAL_DB, before.v11))
    const after = snapshot(REHEARSAL_DB)
    const problems = []

    const keep = (list, removed) => { const gone = new Set(removed.map(x => x.id)); return list.filter(x => !gone.has(x.id)) }
    const byId = list => new Map(list.map(x => [x.id, x]))
    const checks = [
      ['users', keep(before.users, plan.removed.users), after.users],
      ['students', keep(before.links, plan.removed.links), after.links],
      ['workouts', keep(before.workouts, plan.removed.workouts), after.workouts],
      ['exercises', keep(before.exercises, plan.removed.exercises), after.exercises],
      ['body_measurements', before.measurements.filter(m => !plan.removed.users.some(u => u.id === m.userId)), after.measurements],
    ]
    for (const [name, expected, actual] of checks) {
      const now = byId(actual)
      const missing = expected.filter(x => !now.has(x.id))
      const changed = expected.filter(x => now.has(x.id) && JSON.stringify(x) !== JSON.stringify(now.get(x.id)))
      if (missing.length) problems.push(`${name}: ${missing.length} registro(s) legítimo(s) sumiram`)
      if (changed.length) problems.push(`${name}: ${changed.length} registro(s) legítimo(s) mudaram`)
      if (actual.length !== expected.length) problems.push(`${name}: esperado ${expected.length}, ficou ${actual.length}`)
    }
    const again = classify(after, manifest.options ?? options)
    if (!isEmptyPlan(again)) problems.push(`segunda execução ainda encontraria registros (${JSON.stringify(again.removed.counts)})`)
    psql(REHEARSAL_DB, deleteSql(again, REHEARSAL_DB, after.v11)) // idempotência: plano vazio não remove nada

    console.log(`Ensaio em ${REHEARSAL_DB} (cópia do backup ${dir})`)
    summary(plan)
    console.log(`  legítimos preservados: ${after.users.length} usuários, ${after.links.length} vínculos, ${after.workouts.length} treinos, ${after.exercises.length} exercícios, ${after.measurements.length} medidas`)
    if (problems.length) { console.error(`  ✖ problemas:\n   - ${problems.join('\n   - ')}`); process.exitCode = 1 }
    else console.log('  ✔ integridade referencial, preservação dos dados legítimos e idempotência conferidas')
  } finally {
    dropRehearsal()
  }
}

// ---------------------------------------------------------------- comandos

const database = option('--database')
if (!['report', 'backup', 'rehearse', 'apply'].includes(command)) {
  console.log('Uso: node scripts/cleanup-test-data.mjs report|backup|rehearse|apply --database <banco> [opções]  (detalhes no topo do arquivo)')
  process.exit(command ? 1 : 0)
}
if (!database) fail('Informe o banco explicitamente: --database stepup')
if (database === REHEARSAL_DB) fail('Use --database com o banco de origem; o banco de ensaio é gerenciado pelo próprio script.')

try {
  if (command === 'report') {
    const { snap, plan, inconsistencies } = analyze(database)
    mkdirSync(join(BACKUP_ROOT, 'reports'), { recursive: true })
    const file = join(BACKUP_ROOT, 'reports', `cleanup-report-${database}-${stampNow()}.md`)
    writeFileSync(file, render(snap, plan, inconsistencies))
    console.log(`DRY-RUN em ${database}: nada foi alterado. Relatório: ${file}`)
    summary(plan)
    if (option('--json')) writeFileSync(resolve(option('--json')), JSON.stringify({ plan, inconsistencies }, null, 2))
  } else if (command === 'backup') {
    backup(database)
  } else if (command === 'rehearse') {
    const dir = option('--backup')
    if (!dir) fail('Informe --backup <pasta> (gerada pelo comando backup).')
    rehearse(database, resolve(dir))
  } else if (command === 'apply') {
    if (option('--confirm') !== database) fail(`Exclusão real exige --confirm ${database}.`)
    const dir = option('--backup')
    if (!dir) fail('Exclusão real exige --backup <pasta> verificada do MESMO plano.')
    const { snap, plan } = analyze(database)
    if (isEmptyPlan(plan)) { console.log(`Nada a remover em ${database} (rotina idempotente).`); process.exit(0) }
    if (option('--plan') !== plan.planId) fail(`Informe --plan ${plan.planId} (o id do plano mostrado no relatório que você aprovou).`)
    verifyBackup(resolve(dir), plan, database)
    console.log(`Removendo dados de teste de ${database} (plano ${plan.planId})...`)
    psql(database, deleteSql(plan, database, snap.v11))
    const after = classify(snapshot(database), options)
    summary(plan)
    console.log(isEmptyPlan(after) ? '✔ concluído; uma nova execução não encontra mais nada.' : `⚠ ainda restam candidatos: ${JSON.stringify(after.removed.counts)}`)
  }
} catch (error) {
  fail(error.message)
}
