#!/usr/bin/env node
/**
 * v1.1.2 — dados da DEMONSTRAÇÃO local (banco `stepup` no container PostgreSQL do StepUp).
 *
 *   node scripts/demo-data.mjs status                 diagnóstico somente leitura (padrão)
 *   node scripts/demo-data.mjs backup                 pg_dump + RESTAURAÇÃO de verificação num banco temporário
 *   node scripts/demo-data.mjs reset --confirm stepup apaga os dados descartáveis (exige backup verificado < 2 h)
 *   node scripts/demo-data.mjs seed                   cria/completa a demonstração (idempotente)
 *   node scripts/demo-data.mjs verify                 confere: nenhum resíduo de teste, contagens da demo
 *
 * Travas (nada disso roda sozinho ao subir containers):
 *  - alvo FIXO: banco `stepup` no container STEPUP_PG_CONTAINER (padrão stepup-postgres). O banco dos E2E
 *    (`stepup_e2e`) e qualquer outro são recusados;
 *  - reset só se TODAS as contas forem dos domínios de dev/demo/teste do StepUp (@stepup.dev,
 *    @demo.stepup.dev, @test.dev) — um banco com qualquer outra conta é tratado como "não comprovadamente
 *    descartável" e nada é apagado;
 *  - reset exige `--confirm stepup` e um backup verificado recente; roda numa transação única.
 *
 * O reset PRESERVA: as contas do seed de desenvolvimento (personal@, outro@, aluno@, nutri@ stepup.dev) e a
 * biblioteca real de exercícios (catálogo). Remove todo o resto: alunos de teste e de demo, vínculos,
 * solicitações, treinos, conclusões, execuções, medidas, fichas e exercícios criados por testes.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const CONTAINER = process.env.STEPUP_PG_CONTAINER || 'stepup-postgres'
const USER = process.env.DB_USERNAME || 'stepup'
const DB = 'stepup'
const BACKUPS = join(root, '.stepup-backups')
const SEED_EMAILS = ['personal@stepup.dev', 'outro@stepup.dev', 'aluno@stepup.dev', 'nutri@stepup.dev']
const ALLOWED_DOMAINS = String.raw`@(stepup\.dev|demo\.stepup\.dev|test\.dev)$`
const TEST_STAMP = String.raw`[0-9]{13}`
const BACKUP_MAX_AGE_MS = 2 * 60 * 60 * 1000

const [command = 'status', ...rest] = process.argv.slice(2)
const option = name => { const i = rest.indexOf(name); return i >= 0 ? rest[i + 1] : undefined }

function fail(message) {
  console.error(`\n✖ ${message}\n`)
  process.exit(1)
}

function docker(args, { input, binary = false } = {}) {
  const result = spawnSync('docker', args, { input, encoding: binary ? 'buffer' : 'utf8', maxBuffer: 1024 * 1024 * 512 })
  if (result.error) fail(`docker indisponível: ${result.error.message}`)
  if (result.status !== 0) fail(`falhou: docker ${args.slice(0, 4).join(' ')}…\n${binary ? result.stderr.toString() : result.stderr}`)
  return result.stdout
}

/** psql no banco informado; SQL por stdin (ON_ERROR_STOP). */
function psql(database, sql, { quiet = true } = {}) {
  return docker(['exec', '-i', CONTAINER, 'psql', '-v', 'ON_ERROR_STOP=1', '-U', USER, '-d', database, ...(quiet ? ['-tA'] : []), '-f', '-'], { input: sql })
}

const literal = value => value === null || value === undefined ? 'NULL' : `'${String(value).replace(/'/g, "''")}'`
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)

// ---------------------------------------------------------------- identidade do alvo

function identify() {
  const ready = spawnSync('docker', ['exec', CONTAINER, 'pg_isready', '-U', USER], { encoding: 'utf8' })
  if (ready.error || ready.status !== 0) fail(`PostgreSQL indisponível no container "${CONTAINER}". Suba com: docker compose up -d db`)
  const exists = psql('postgres', `SELECT 1 FROM pg_database WHERE datname = '${DB}'`).trim() === '1'
  if (!exists) fail(`Banco "${DB}" não existe no container "${CONTAINER}".`)
  const info = JSON.parse(psql(DB, `SELECT json_build_object(
    'database', current_database(),
    'flyway', (SELECT max(version::int) FROM flyway_schema_history WHERE success AND version IS NOT NULL),
    'users', (SELECT count(*) FROM users),
    'foreign', (SELECT coalesce(json_agg(email ORDER BY id), '[]'::json) FROM users WHERE email !~ '${ALLOWED_DOMAINS}'),
    'testUsers', (SELECT count(*) FROM users WHERE email LIKE '%@test.dev'),
    'testWorkouts', (SELECT count(*) FROM workouts WHERE name ~ '${TEST_STAMP}'),
    'testExercises', (SELECT count(*) FROM exercises WHERE name ~ '${TEST_STAMP}'),
    'testStudentsByName', (SELECT count(*) FROM users WHERE role = 'STUDENT' AND name ~ '${TEST_STAMP}'),
    'seedAccounts', (SELECT coalesce(json_agg(email ORDER BY email), '[]'::json) FROM users WHERE email IN (${SEED_EMAILS.map(literal).join(',')}))
  )`))
  return info
}

function counts(database) {
  const tables = psql(database, `SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`).trim().split(',').filter(Boolean)
  const sql = `SELECT json_build_object(${tables.map(t => `'${t}', (SELECT count(*) FROM "${t}")`).join(', ')})`
  return JSON.parse(psql(database, sql))
}

function printStatus(info) {
  console.log(`Container: ${CONTAINER} · banco: ${info.database} · Flyway V${info.flyway}`)
  console.log(`Contas: ${info.users} · de teste (@test.dev): ${info.testUsers} · alunos com carimbo no nome: ${info.testStudentsByName}`)
  console.log(`Treinos com carimbo: ${info.testWorkouts} · exercícios com carimbo: ${info.testExercises}`)
  console.log(`Contas do seed presentes: ${info.seedAccounts.join(', ') || 'nenhuma'}`)
  console.log(`Contas fora dos domínios de dev/demo/teste: ${info.foreign.length ? info.foreign.join(', ') : 'nenhuma'}`)
}

// ---------------------------------------------------------------- backup verificado

function backup() {
  const info = identify()
  const dir = join(BACKUPS, `demo-${stamp()}`)
  mkdirSync(dir, { recursive: true })
  const file = join(dir, 'stepup.dump')
  console.log(`Gerando backup de ${DB} em ${file} ...`)
  writeFileSync(file, docker(['exec', CONTAINER, 'pg_dump', '-U', USER, '-Fc', DB], { binary: true }))
  const before = counts(DB)

  // Verificação real: restaura num banco temporário e compara as contagens de TODAS as tabelas.
  const temp = `stepup_restore_check_${Date.now()}`
  psql('postgres', `CREATE DATABASE ${temp} OWNER ${USER}`)
  try {
    docker(['exec', '-i', CONTAINER, 'pg_restore', '-U', USER, '-d', temp, '--no-owner', '--exit-on-error'], { input: readFileSync(file), binary: true })
    const restored = counts(temp)
    const diff = Object.keys(before).filter(t => before[t] !== restored[t])
    if (diff.length) fail(`Backup NÃO confere após restauração (tabelas: ${diff.join(', ')}). Nada foi alterado.`)
  } finally {
    psql('postgres', `DROP DATABASE IF EXISTS ${temp}`)
  }
  const manifest = {
    database: DB, container: CONTAINER, createdAt: new Date().toISOString(), flyway: info.flyway,
    file: 'stepup.dump', sha256: createHash('sha256').update(readFileSync(file)).digest('hex'),
    bytes: statSync(file).size, counts: before, verifiedRestore: true,
  }
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2))
  console.log(`✔ Backup verificado (restaurado num banco temporário, ${Object.keys(before).length} tabelas conferidas).`)
  console.log(`  ${dir}`)
  console.log(`  Restaurar: docker exec -i ${CONTAINER} pg_restore -U ${USER} -d ${DB} --clean --if-exists --no-owner < "${file}"`)
  return dir
}

function latestVerifiedBackup() {
  if (!existsSync(BACKUPS)) return null
  const dirs = readdirSync(BACKUPS).filter(name => name.startsWith('demo-')).sort().reverse()
  for (const name of dirs) {
    const manifestFile = join(BACKUPS, name, 'manifest.json')
    if (!existsSync(manifestFile)) continue
    const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'))
    const file = join(BACKUPS, name, manifest.file)
    if (manifest.database !== DB || !manifest.verifiedRestore || !existsSync(file)) continue
    if (createHash('sha256').update(readFileSync(file)).digest('hex') !== manifest.sha256) continue
    return { dir: join(BACKUPS, name), manifest }
  }
  return null
}

// ---------------------------------------------------------------- reset dos dados descartáveis

function reset() {
  if (option('--confirm') !== DB) fail(`Reset exige confirmação explícita do banco: --confirm ${DB}`)
  const info = identify()
  printStatus(info)
  if (info.foreign.length) fail(`O banco tem contas fora dos domínios de dev/demo/teste (${info.foreign.join(', ')}). Ele não é comprovadamente descartável: nada foi apagado.`)
  const last = latestVerifiedBackup()
  if (!last || Date.now() - Date.parse(last.manifest.createdAt) > BACKUP_MAX_AGE_MS) fail('Sem backup verificado nas últimas 2 horas. Rode antes: node scripts/demo-data.mjs backup')
  console.log(`Backup verificado em uso: ${last.dir}`)
  const before = counts(DB)

  const seedList = SEED_EMAILS.map(literal).join(',')
  const v12 = `to_regclass('public.anamneses') IS NOT NULL`
  psql(DB, `
BEGIN;
DO $reset$
BEGIN
  IF current_database() <> '${DB}' THEN RAISE EXCEPTION 'banco inesperado: %', current_database(); END IF;
  IF EXISTS (SELECT 1 FROM users WHERE email !~ '${ALLOWED_DOMAINS}') THEN
    RAISE EXCEPTION 'há contas fora dos domínios de dev/demo/teste: nada foi removido';
  END IF;
  -- execução, conclusões e treinos (todos: a demonstração é recriada pelo seed)
  DELETE FROM execution_exercises;
  DELETE FROM workout_executions;
  DELETE FROM workout_sessions;
  DELETE FROM workout_exercises;
  DELETE FROM workouts;
  -- medidas e fichas
  DELETE FROM body_measurement_revisions;
  DELETE FROM body_measurements;
  DELETE FROM student_profiles;
  -- tabelas da v1.2.0, quando o banco já tem a V12 (FK da revisão vigente é DEFERRABLE)
  IF ${v12} THEN
    EXECUTE 'DELETE FROM anamnesis_revisions';
    EXECUTE 'DELETE FROM anamneses';
    EXECUTE 'DELETE FROM anamnesis_erasures';
    EXECUTE 'DELETE FROM nutrition_links';
  END IF;
  -- vínculos e solicitações
  DELETE FROM link_requests;
  DELETE FROM students;
  -- exercícios criados por testes (carimbo de 13 dígitos); o catálogo real fica
  DELETE FROM exercises WHERE name ~ '${TEST_STAMP}';
  -- contas: só as do seed de desenvolvimento permanecem
  IF ${v12} THEN EXECUTE 'DELETE FROM nutritionist_profiles WHERE user_id IN (SELECT id FROM users WHERE email NOT IN (${seedList.replace(/'/g, "''")}))'; END IF;
  DELETE FROM users WHERE email NOT IN (${seedList});
END
$reset$;
COMMIT;`)
  const after = counts(DB)
  const removed = Object.fromEntries(Object.keys(before).filter(t => before[t] !== after[t]).map(t => [t, before[t] - after[t]]))
  const report = { executedAt: new Date().toISOString(), database: DB, backup: last.dir, before, after, removed }
  writeFileSync(join(last.dir, 'reset-report.json'), JSON.stringify(report, null, 2))
  console.log('✔ Reset concluído. Removidos por tabela:')
  for (const [table, n] of Object.entries(removed)) console.log(`  ${table.padEnd(28)} ${n}`)
  console.log(`Relatório: ${join(last.dir, 'reset-report.json')}`)
}

// ---------------------------------------------------------------- seed da demonstração (idempotente)

/** Alunos fictícios. E-mails @demo.stepup.dev identificam a demonstração. */
const STUDENTS = [
  { email: 'aluno@stepup.dev', name: 'Ana Beatriz Martins', birth: '1996-04-12', goal: 'HYPERTROPHY' },
  { email: 'lucas.oliveira@demo.stepup.dev', username: 'lucas.oliveira', name: 'Lucas Oliveira', birth: '1991-09-03', goal: 'STRENGTH' },
  { email: 'mariana.costa@demo.stepup.dev', username: 'mariana.costa', name: 'Mariana Costa', birth: '1999-01-27', goal: 'HYPERTROPHY' },
  { email: 'rafael.almeida@demo.stepup.dev', username: 'rafael.almeida', name: 'Rafael Almeida', birth: '1987-06-15', goal: 'CONDITIONING' },
  { email: 'camila.rodrigues@demo.stepup.dev', username: 'camila.rodrigues', name: 'Camila Rodrigues', birth: '1994-11-08', goal: 'ENDURANCE' },
  { email: 'gabriel.souza@demo.stepup.dev', username: 'gabriel.souza', name: 'Gabriel Souza', birth: '2001-03-21', goal: 'STRENGTH' },
  { email: 'beatriz.fernandes@demo.stepup.dev', username: 'beatriz.fernandes', name: 'Beatriz Fernandes', birth: '1990-07-30', goal: 'WELLBEING' },
  { email: 'pedro.lima@demo.stepup.dev', username: 'pedro.lima', name: 'Pedro Henrique Lima', birth: '1998-12-02', goal: 'MOBILITY' },
]

/** Exercícios do catálogo real, por nome (com aliases do catálogo para bancos antigos). [nome, séries, reps, descanso] */
const PLANS = {
  'Treino A — Inferiores': [['Agachamento livre', 4, 10, 90], ['Leg press 45°', 4, 12, 90], ['Cadeira extensora', 3, 12, 60], ['Mesa flexora', 3, 12, 60], ['Elevação de panturrilhas', 4, 15, 45]],
  'Treino B — Superiores': [['Supino reto com barra', 4, 10, 90], ['Puxada alta', 4, 10, 90], ['Desenvolvimento com halteres', 3, 12, 60], ['Remada baixa', 3, 12, 60], ['Rosca direta', 3, 12, 45], ['Tríceps na polia', 3, 12, 45]],
  'Peito e Tríceps': [['Supino reto com barra', 4, 8, 120], ['Supino inclinado com halteres', 3, 10, 90], ['Crucifixo com halteres', 3, 12, 60], ['Tríceps na polia', 3, 12, 60], ['Tríceps francês', 3, 10, 60]],
  'Costas e Bíceps': [['Puxada alta', 4, 10, 90], ['Remada curvada', 4, 8, 90], ['Remada unilateral com halter', 3, 10, 60], ['Rosca direta', 3, 10, 60], ['Rosca martelo', 3, 12, 45]],
  'Pernas e Glúteos': [['Agachamento sumô', 4, 12, 90], ['Elevação pélvica', 4, 12, 60], ['Stiff', 3, 10, 90], ['Afundo', 3, 12, 60], ['Cadeira abdutora', 3, 15, 45]],
  'Treino de Condicionamento': [['Polichinelo', 3, 30, 30], ['Burpee', 3, 10, 45], ['Subida no step', 3, 20, 45], ['Abdominal bicicleta', 3, 20, 30], ['Prancha abdominal', 3, 1, 30]],
  'Full Body': [['Agachamento livre', 3, 12, 90], ['Flexão de braços', 3, 12, 60], ['Remada baixa', 3, 12, 60], ['Desenvolvimento com halteres', 3, 10, 60], ['Prancha abdominal', 3, 1, 45]],
  'Ombros e Core': [['Desenvolvimento militar', 4, 8, 90], ['Elevação lateral', 3, 12, 45], ['Crucifixo inverso', 3, 12, 45], ['Prancha lateral', 3, 1, 30], ['Dead bug', 3, 12, 30]],
  'Treino de Segunda-feira': [['Leg press 45°', 4, 12, 90], ['Puxada alta', 3, 12, 60], ['Supino na máquina', 3, 12, 60], ['Abdominal tradicional', 3, 20, 30]],
  'Resistência Muscular': [['Afundo', 3, 15, 45], ['Flexão de braços', 3, 15, 45], ['Remada baixa', 3, 15, 45], ['Elevação lateral', 3, 15, 30], ['Abdominal bicicleta', 3, 20, 30]],
}

/** Treinos por aluno: [aluno, treino, ativo, criado há N dias, conclusões há N dias (com registro por exercício?)] */
const WORKOUTS = [
  { student: 'aluno@stepup.dev', name: 'Treino A — Inferiores', created: 60, done: [52, 45, 38, 31, 24, 17, 10, 3], detailed: true },
  { student: 'aluno@stepup.dev', name: 'Treino B — Superiores', created: 60, done: [50, 43, 36, 29, 22, 15, 8], detailed: true },
  { student: 'aluno@stepup.dev', name: 'Treino de Condicionamento', created: 120, archived: true, done: [110, 100, 90] },
  { student: 'lucas.oliveira@demo.stepup.dev', name: 'Peito e Tríceps', created: 35, done: [30, 23, 16, 9], detailed: true, inProgress: 2 },
  { student: 'lucas.oliveira@demo.stepup.dev', name: 'Costas e Bíceps', created: 35, done: [28, 21, 14] },
  { student: 'mariana.costa@demo.stepup.dev', name: 'Pernas e Glúteos', created: 40, done: [33, 26, 19, 12, 5], detailed: true },
  { student: 'mariana.costa@demo.stepup.dev', name: 'Ombros e Core', created: 6, done: [] },
  { student: 'rafael.almeida@demo.stepup.dev', name: 'Full Body', created: 50, done: [44, 30] },
  { student: 'camila.rodrigues@demo.stepup.dev', name: 'Treino de Segunda-feira', created: 4, done: [] },
  { student: 'camila.rodrigues@demo.stepup.dev', name: 'Resistência Muscular', created: 90, archived: true, done: [80, 73, 66] },
  { student: 'gabriel.souza@demo.stepup.dev', name: 'Treino A — Inferiores', created: 20, done: [12] },
  { student: 'gabriel.souza@demo.stepup.dev', name: 'Treino B — Superiores', created: 20, done: [] },
  { student: 'beatriz.fernandes@demo.stepup.dev', name: 'Full Body', created: 2, done: [] },
]

/** Medidas fictícias: [aluno, [[há N dias, peso, altura]]] */
const MEASUREMENTS = [
  ['aluno@stepup.dev', [[60, 64.8, 165.0], [45, 64.3, null], [30, 63.9, null], [15, 63.6, null], [2, 63.2, null]]],
  ['lucas.oliveira@demo.stepup.dev', [[35, 82.4, 178.0], [20, 81.7, null], [5, 81.1, null]]],
  ['mariana.costa@demo.stepup.dev', [[40, 58.2, 162.0], [10, 58.9, null]]],
  ['rafael.almeida@demo.stepup.dev', [[50, 91.0, 181.0], [20, 89.6, null]]],
  ['gabriel.souza@demo.stepup.dev', [[20, 70.5, 175.0]]],
]

const uuid = key => {
  const h = createHash('md5').update(`stepup-demo:${key}`).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`
}

function catalogNames() {
  const raw = JSON.parse(readFileSync(join(root, 'src/data/exercise-catalog.json'), 'utf8'))
  const items = Array.isArray(raw) ? raw : raw.exercises
  return new Map(items.map(item => [item.name, item]))
}

function seedSql() {
  const catalog = catalogNames()
  const needed = [...new Set(Object.values(PLANS).flat().map(([name]) => name))]
  for (const name of needed) if (!catalog.has(name)) fail(`Exercício fora do catálogo: ${name}`)
  const names = name => [catalog.get(name).name, ...(catalog.get(name).aliases ?? [])].map(n => literal(n.toLowerCase())).join(',')
  const exerciseId = name => `(SELECT e.id FROM exercises e WHERE e.personal_id = p.id AND e.active AND lower(e.name) IN (${names(name)}) ORDER BY e.id LIMIT 1)`
  const studentLink = email => `(SELECT s.id FROM students s JOIN users u ON u.id = s.user_id WHERE u.email = ${literal(email)} AND s.personal_id = p.id)`
  const sql = []
  sql.push(`BEGIN;`)
  sql.push(`DO $guard$ BEGIN
    IF current_database() <> '${DB}' THEN RAISE EXCEPTION 'banco inesperado: %', current_database(); END IF;
    IF NOT EXISTS (SELECT 1 FROM users WHERE email = 'personal@stepup.dev' AND role = 'PERSONAL') OR NOT EXISTS (SELECT 1 FROM users WHERE email = 'aluno@stepup.dev' AND role = 'STUDENT') THEN
      RAISE EXCEPTION 'contas do seed ausentes: suba o backend com o profile dev (docker compose up -d) e rode o seed de novo';
    END IF;
  END $guard$;`)
  sql.push(`CREATE TEMP TABLE p ON COMMIT DROP AS SELECT id FROM users WHERE email = 'personal@stepup.dev';`)

  // Catálogo: inclui só o que faltar (banco novo); nada existente é alterado.
  for (const name of needed) {
    const item = catalog.get(name)
    sql.push(`INSERT INTO exercises (personal_id, name, muscle_group, description)
      SELECT p.id, ${literal(item.name)}, ${literal(item.muscleGroup)}, ${literal(item.description ?? null)} FROM p
      WHERE NOT EXISTS (SELECT 1 FROM exercises e WHERE e.personal_id = p.id AND e.active AND lower(e.name) IN (${names(name)}));`)
  }

  // Alunos (senha = a mesma das contas do seed de desenvolvimento; nenhum segredo novo no código).
  sql.push(`UPDATE users SET name = 'Ana Beatriz Martins' WHERE email = 'aluno@stepup.dev' AND name = 'Aluno Demo';`)
  for (const s of STUDENTS.filter(s => s.username)) {
    sql.push(`INSERT INTO users (name, email, username, password_hash, role)
      SELECT ${literal(s.name)}, ${literal(s.email)},
             CASE WHEN EXISTS (SELECT 1 FROM users WHERE username = ${literal(s.username)}) THEN ${literal(s.username + '.demo')} ELSE ${literal(s.username)} END,
             (SELECT password_hash FROM users WHERE email = 'aluno@stepup.dev'), 'STUDENT'
      ON CONFLICT (email) DO NOTHING;`)
  }
  for (const s of STUDENTS) {
    sql.push(`INSERT INTO students (user_id, personal_id, origin, can_view_measurements, can_edit_measurements, notes, created_at, updated_at)
      SELECT u.id, p.id, 'CREATED', TRUE, TRUE, 'Dados fictícios de demonstração.', now() - interval '120 days', now() - interval '120 days'
      FROM users u, p WHERE u.email = ${literal(s.email)}
      ON CONFLICT (user_id, personal_id) DO NOTHING;`)
    sql.push(`INSERT INTO student_profiles (user_id, birth_date, goal, updated_by)
      SELECT u.id, DATE ${literal(s.birth)}, ${literal(s.goal)}, p.id FROM users u, p WHERE u.email = ${literal(s.email)}
      ON CONFLICT (user_id) DO NOTHING;`)
  }

  // Treinos, itens, conclusões e execuções.
  for (const w of WORKOUTS) {
    const link = studentLink(w.student)
    const workout = `(SELECT w.id FROM workouts w WHERE w.student_id = ${link} AND w.name = ${literal(w.name)} ORDER BY w.id LIMIT 1)`
    sql.push(`INSERT INTO workouts (personal_id, student_id, name, active, created_at)
      SELECT p.id, ${link}, ${literal(w.name)}, ${w.archived ? 'FALSE' : 'TRUE'}, date_trunc('day', now()) - interval '${w.created} days' + interval '10 hours'
      FROM p WHERE NOT EXISTS (SELECT 1 FROM workouts w WHERE w.student_id = ${link} AND w.name = ${literal(w.name)});`)
    PLANS[w.name].forEach(([exercise, sets, reps, rest], i) => {
      sql.push(`INSERT INTO workout_exercises (workout_id, exercise_id, position, sets, repetitions, rest_seconds, personal_id)
        SELECT ${workout}, ${exerciseId(exercise)}, ${i + 1}, ${sets}, ${reps}, ${rest}, p.id FROM p
        ON CONFLICT ON CONSTRAINT uk_workout_exercises_position DO NOTHING;`)
    })
    w.done.forEach((daysAgo, n) => {
      const key = uuid(`${w.student}:${w.name}:session:${n}`)
      const at = `date_trunc('day', now()) - interval '${daysAgo} days' + interval '${7 + (n % 3) * 5} hours'`
      sql.push(`INSERT INTO workout_sessions (workout_id, completed_at, request_id)
        SELECT ${workout}, ${at}, '${key}' FROM p
        ON CONFLICT ON CONSTRAINT uk_workout_sessions_request DO NOTHING;`)
      if (!w.detailed) return
      // Registro por exercício: progressão leve de repetições ao longo das semanas (dados fictícios).
      sql.push(`INSERT INTO workout_executions (workout_id, status, started_at, completed_at, session_id)
        SELECT ${workout}, 'COMPLETED', ${at} - interval '55 minutes', ${at},
               (SELECT id FROM workout_sessions WHERE request_id = '${key}')
        FROM p ON CONFLICT ON CONSTRAINT uk_workout_executions_session DO NOTHING;`)
      PLANS[w.name].forEach(([exercise, sets, reps, rest], i) => {
        const performed = Array.from({ length: sets }, (_, s) => Math.max(1, reps - (w.done.length - 1 - n > 2 ? 2 : 0) - (s === sets - 1 ? 1 : 0)))
        sql.push(`INSERT INTO execution_exercises (execution_id, position, exercise_id, exercise_name, muscle_group, prescribed_sets, prescribed_reps, prescribed_rest, performed_reps, completed_at)
          SELECT x.id, ${i + 1}, e.id, e.name, e.muscle_group, ${sets}, ${reps}, ${rest}, ARRAY[${performed.join(',')}], ${at} - interval '${50 - i * 8} minutes'
          FROM workout_executions x, p, exercises e
          WHERE x.session_id = (SELECT id FROM workout_sessions WHERE request_id = '${key}') AND e.id = ${exerciseId(exercise)}
          ON CONFLICT ON CONSTRAINT uk_execution_exercises_position DO NOTHING;`)
      })
    })
    if (w.inProgress) {
      // Um treino em andamento (aparece como "Treino em andamento" para o personal e o aluno).
      sql.push(`INSERT INTO workout_executions (workout_id, status, started_at)
        SELECT ${workout}, 'IN_PROGRESS', now() - interval '25 minutes' FROM p
        WHERE NOT EXISTS (SELECT 1 FROM workout_executions WHERE workout_id = ${workout} AND status = 'IN_PROGRESS');`)
      PLANS[w.name].forEach(([exercise, sets, reps, rest], i) => {
        const done = i < w.inProgress
        sql.push(`INSERT INTO execution_exercises (execution_id, position, exercise_id, exercise_name, muscle_group, prescribed_sets, prescribed_reps, prescribed_rest, performed_reps, completed_at)
          SELECT x.id, ${i + 1}, e.id, e.name, e.muscle_group, ${sets}, ${reps}, ${rest}, ${done ? `ARRAY[${Array(sets).fill(reps).join(',')}]` : 'NULL'}, ${done ? `now() - interval '${20 - i * 8} minutes'` : 'NULL'}
          FROM workout_executions x, p, exercises e
          WHERE x.workout_id = ${workout} AND x.status = 'IN_PROGRESS' AND e.id = ${exerciseId(exercise)}
          ON CONFLICT ON CONSTRAINT uk_execution_exercises_position DO NOTHING;`)
      })
    }
  }

  for (const [email, rows] of MEASUREMENTS) {
    rows.forEach(([daysAgo, weight, height], n) => {
      sql.push(`INSERT INTO body_measurements (user_id, measured_at, weight_kg, height_cm, recorded_by, source, request_id)
        SELECT u.id, date_trunc('day', now()) - interval '${daysAgo} days' + interval '8 hours', ${weight ?? 'NULL'}, ${height ?? 'NULL'}, p.id, 'PERSONAL', '${uuid(`${email}:measure:${n}`)}'
        FROM users u, p WHERE u.email = ${literal(email)}
        ON CONFLICT (user_id, request_id) DO NOTHING;`)
    })
  }
  sql.push(`COMMIT;`)
  return sql.join('\n')
}

function seed() {
  const info = identify()
  if (info.foreign.length) fail(`O banco tem contas fora dos domínios de dev/demo/teste (${info.foreign.join(', ')}). Seed recusado.`)
  const before = counts(DB)
  psql(DB, seedSql())
  const after = counts(DB)
  const added = Object.fromEntries(Object.keys(after).filter(t => after[t] !== before[t]).map(t => [t, after[t] - before[t]]))
  console.log(Object.keys(added).length ? '✔ Seed aplicado. Inseridos por tabela:' : '✔ Seed já aplicado: nada a inserir (idempotente).')
  for (const [table, n] of Object.entries(added)) console.log(`  ${table.padEnd(28)} ${n}`)
}

function verify() {
  const info = identify()
  printStatus(info)
  const demo = JSON.parse(psql(DB, `SELECT json_build_object(
    'students', (SELECT count(*) FROM users WHERE role = 'STUDENT' AND active),
    'studentNames', (SELECT json_agg(name ORDER BY name) FROM users WHERE role = 'STUDENT'),
    'workouts', (SELECT count(*) FROM workouts), 'archived', (SELECT count(*) FROM workouts WHERE NOT active),
    'withoutCompletion', (SELECT count(*) FROM workouts w WHERE active AND NOT EXISTS (SELECT 1 FROM workout_sessions s WHERE s.workout_id = w.id)),
    'sessions', (SELECT count(*) FROM workout_sessions), 'inProgress', (SELECT count(*) FROM workout_executions WHERE status = 'IN_PROGRESS'),
    'measurements', (SELECT count(*) FROM body_measurements), 'exercises', (SELECT count(*) FROM exercises WHERE active),
    'legacyNames', (SELECT count(*) FROM workouts WHERE name ~* '(E2E|Fluxo|Treino Demo|Treino UX|Vínculo|CRUD)') + (SELECT count(*) FROM users WHERE name ~* '(E2E|Fluxo|Aluno Demo|Aluna Demo|CRUD)')
  )`))
  console.log(`Demo: ${demo.students} alunos · ${demo.workouts} treinos (${demo.archived} arquivados, ${demo.withoutCompletion} ativos sem conclusão) · ${demo.sessions} conclusões · ${demo.inProgress} em andamento · ${demo.measurements} medidas · ${demo.exercises} exercícios`)
  console.log(`Alunos: ${(demo.studentNames ?? []).join(', ')}`)
  const residues = info.testUsers + info.testWorkouts + info.testExercises + info.testStudentsByName + demo.legacyNames
  if (residues > 0) fail(`Ainda há ${residues} registro(s) de teste/legado no banco ${DB}.`)
  console.log('✔ Nenhum registro de teste ou legado (E2E, Fluxo, Demo, UX, Vínculo, CRUD, carimbos, @test.dev).')
}

switch (command) {
  case 'status': printStatus(identify()); break
  case 'backup': backup(); break
  case 'reset': reset(); break
  case 'seed': seed(); break
  case 'verify': verify(); break
  default: fail(`Comando desconhecido: ${command}. Use status | backup | reset --confirm stepup | seed | verify`)
}
