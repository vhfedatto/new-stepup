#!/usr/bin/env node
/**
 * Dados da DEMONSTRAÇÃO local (banco `stepup`).
 *
 *   node scripts/demo-data.mjs status                 diagnóstico somente leitura (padrão)
 *   node scripts/demo-data.mjs backup                 pg_dump + RESTAURAÇÃO de verificação num banco temporário (Docker)
 *   node scripts/demo-data.mjs reset --confirm stepup apaga os dados descartáveis (Docker; exige backup verificado < 2 h)
 *   node scripts/demo-data.mjs seed                   cria/completa a demonstração (idempotente)
 *   node scripts/demo-data.mjs verify                 confere: nenhum resíduo de teste, contagens da demo
 *
 * Transporte:
 *  - padrão: psql dentro do container STEPUP_PG_CONTAINER (padrão stepup-postgres);
 *  - `--local` (ou STEPUP_DB_MODE=local): conexão TCP direta, SEM Docker e sem psql instalado (driver `pg`),
 *    com DB_URL / DB_USERNAME / DB_PASSWORD do ambiente ou de backend/.env — a mesma configuração do backend.
 *    Só aceita host local (localhost/127.0.0.1/::1) e o banco `stepup`. backup/reset não existem nesse modo.
 *
 * Travas (nada disso roda sozinho ao subir a aplicação):
 *  - alvo FIXO: banco `stepup`. O banco dos E2E (`stepup_e2e`) e qualquer outro são recusados;
 *  - seed/reset só se TODAS as contas forem dos domínios de dev/demo/teste do StepUp (@stepup.dev,
 *    @demo.stepup.dev, @test.dev) — um banco com qualquer outra conta é tratado como "não descartável";
 *  - seed exige as contas do seed de desenvolvimento (R__seed_dev_users.sql, só roda no profile dev);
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
import { ANAMNESES, MEASUREMENTS, NUTRITION, PLANS, STUDENTS, WORKOUTS } from './lib/demo-dataset.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const [command = 'status', ...rest] = process.argv.slice(2)
const option = name => { const i = rest.indexOf(name); return i >= 0 ? rest[i + 1] : undefined }
const LOCAL = rest.includes('--local') || process.env.STEPUP_DB_MODE === 'local'

/** Mesma precedência do backend (spring.config.import): variável de ambiente real > backend/.env. */
const fileEnv = (() => {
  const file = join(root, 'backend', '.env')
  if (!existsSync(file)) return {}
  return Object.fromEntries(readFileSync(file, 'utf8').split(/\r?\n/)
    .map(line => line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/)).filter(Boolean)
    .map(([, key, value]) => [key, value.replace(/^(['"])(.*)\1$/, '$2')]))
})()
const setting = key => process.env[key] ?? fileEnv[key]

const CONTAINER = process.env.STEPUP_PG_CONTAINER || 'stepup-postgres'
const USER = setting('DB_USERNAME') || 'stepup'
const DB = 'stepup'
const BACKUPS = join(root, '.stepup-backups')
const SEED_EMAILS = ['personal@stepup.dev', 'outro@stepup.dev', 'aluno@stepup.dev', 'nutri@stepup.dev']
const ALLOWED_DOMAINS = String.raw`@(stepup\.dev|demo\.stepup\.dev|test\.dev)$`
const TEST_STAMP = String.raw`[0-9]{13}`
const BACKUP_MAX_AGE_MS = 2 * 60 * 60 * 1000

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

// ---------------------------------------------------------------- conexão local (sem Docker)

function localTarget() {
  const raw = setting('DB_URL') || 'jdbc:postgresql://localhost:5432/stepup'
  let url
  try { url = new URL(raw.replace(/^jdbc:/, '')) } catch { fail(`DB_URL inválida: ${raw}`) }
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const database = decodeURIComponent(url.pathname.replace(/^\//, ''))
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) fail(`Recusado: ${host} não é local. A demonstração só é populada em localhost.`)
  if (database !== DB) fail(`Recusado: o banco da demonstração é "${DB}", e DB_URL aponta para "${database}".`)
  if (/\bprod/i.test(setting('SPRING_PROFILES_ACTIVE') ?? '')) fail('Recusado: SPRING_PROFILES_ACTIVE indica produção.')
  return { host, port: Number(url.port) || 5432, database, user: USER, password: setting('DB_PASSWORD') ?? '' }
}

/** Primeira coluna das linhas do último resultado, como `psql -tA` (json/objetos voltam serializados). */
async function localSql(sql) {
  let pg
  try { pg = (await import('pg')).default } catch { fail('Driver "pg" ausente. Rode antes: npm install') }
  const target = localTarget()
  const client = new pg.Client(target)
  try {
    await client.connect()
  } catch (error) {
    fail(`PostgreSQL indisponível em ${target.host}:${target.port}/${target.database} (${error.code ?? error.message}). Confira o PostgreSQL local e o backend/.env.`)
  }
  try {
    const result = await client.query(sql)
    const last = Array.isArray(result) ? result.at(-1) : result
    return (last?.rows ?? []).map(row => {
      const value = Object.values(row)[0]
      return value !== null && typeof value === 'object' ? JSON.stringify(value) : String(value ?? '')
    }).join('\n')
  } catch (error) {
    fail(`SQL falhou (nada foi gravado, a transação foi desfeita): ${error.message}`)
  } finally {
    await client.end().catch(() => {})
  }
}

/** psql no banco informado; SQL por stdin (ON_ERROR_STOP). No modo local, só o banco da demonstração. */
async function psql(database, sql, { quiet = true } = {}) {
  if (LOCAL) {
    if (database !== DB) fail(`Modo --local: operação em "${database}" não suportada.`)
    return localSql(sql)
  }
  return docker(['exec', '-i', CONTAINER, 'psql', '-v', 'ON_ERROR_STOP=1', '-U', USER, '-d', database, ...(quiet ? ['-tA'] : []), '-f', '-'], { input: sql })
}

const literal = value => value === null || value === undefined ? 'NULL' : `'${String(value).replace(/'/g, "''")}'`
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)

// ---------------------------------------------------------------- identidade do alvo

async function identify() {
  if (!LOCAL) {
    const ready = spawnSync('docker', ['exec', CONTAINER, 'pg_isready', '-U', USER], { encoding: 'utf8' })
    if (ready.error || ready.status !== 0) fail(`PostgreSQL indisponível no container "${CONTAINER}". Suba com: docker compose up -d db (ou use --local)`)
    const exists = (await psql('postgres', `SELECT 1 FROM pg_database WHERE datname = '${DB}'`)).trim() === '1'
    if (!exists) fail(`Banco "${DB}" não existe no container "${CONTAINER}".`)
  }
  const info = JSON.parse(await psql(DB, `SELECT json_build_object(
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
  if (info.database !== DB) fail(`banco inesperado: ${info.database}`)
  return info
}

async function counts(database) {
  const tables = (await psql(database, `SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`)).trim().split(',').filter(Boolean)
  const sql = `SELECT json_build_object(${tables.map(t => `'${t}', (SELECT count(*) FROM "${t}")`).join(', ')})`
  return JSON.parse(await psql(database, sql))
}

function printStatus(info) {
  console.log(`${LOCAL ? `Local (sem Docker): ${localTarget().host}:${localTarget().port}` : `Container: ${CONTAINER}`} · banco: ${info.database} · Flyway V${info.flyway}`)
  console.log(`Contas: ${info.users} · de teste (@test.dev): ${info.testUsers} · alunos com carimbo no nome: ${info.testStudentsByName}`)
  console.log(`Treinos com carimbo: ${info.testWorkouts} · exercícios com carimbo: ${info.testExercises}`)
  console.log(`Contas do seed presentes: ${info.seedAccounts.join(', ') || 'nenhuma'}`)
  console.log(`Contas fora dos domínios de dev/demo/teste: ${info.foreign.length ? info.foreign.join(', ') : 'nenhuma'}`)
}

// ---------------------------------------------------------------- backup verificado (Docker)

async function backup() {
  if (LOCAL) fail('backup usa pg_dump/pg_restore do container; não disponível com --local.')
  const info = await identify()
  const dir = join(BACKUPS, `demo-${stamp()}`)
  mkdirSync(dir, { recursive: true })
  const file = join(dir, 'stepup.dump')
  console.log(`Gerando backup de ${DB} em ${file} ...`)
  writeFileSync(file, docker(['exec', CONTAINER, 'pg_dump', '-U', USER, '-Fc', DB], { binary: true }))
  const before = await counts(DB)

  // Verificação real: restaura num banco temporário e compara as contagens de TODAS as tabelas.
  const temp = `stepup_restore_check_${Date.now()}`
  await psql('postgres', `CREATE DATABASE ${temp} OWNER ${USER}`)
  try {
    docker(['exec', '-i', CONTAINER, 'pg_restore', '-U', USER, '-d', temp, '--no-owner', '--exit-on-error'], { input: readFileSync(file), binary: true })
    const restored = await counts(temp)
    const diff = Object.keys(before).filter(t => before[t] !== restored[t])
    if (diff.length) fail(`Backup NÃO confere após restauração (tabelas: ${diff.join(', ')}). Nada foi alterado.`)
  } finally {
    await psql('postgres', `DROP DATABASE IF EXISTS ${temp}`)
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

// ---------------------------------------------------------------- reset dos dados descartáveis (Docker)

async function reset() {
  if (LOCAL) fail('reset exige backup verificado (pg_dump do container); não disponível com --local.')
  if (option('--confirm') !== DB) fail(`Reset exige confirmação explícita do banco: --confirm ${DB}`)
  const info = await identify()
  printStatus(info)
  if (info.foreign.length) fail(`O banco tem contas fora dos domínios de dev/demo/teste (${info.foreign.join(', ')}). Ele não é comprovadamente descartável: nada foi apagado.`)
  const last = latestVerifiedBackup()
  if (!last || Date.now() - Date.parse(last.manifest.createdAt) > BACKUP_MAX_AGE_MS) fail('Sem backup verificado nas últimas 2 horas. Rode antes: node scripts/demo-data.mjs backup')
  console.log(`Backup verificado em uso: ${last.dir}`)
  const before = await counts(DB)

  const seedList = SEED_EMAILS.map(literal).join(',')
  const v12 = `to_regclass('public.anamneses') IS NOT NULL`
  await psql(DB, `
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
  const after = await counts(DB)
  const removed = Object.fromEntries(Object.keys(before).filter(t => before[t] !== after[t]).map(t => [t, before[t] - after[t]]))
  const report = { executedAt: new Date().toISOString(), database: DB, backup: last.dir, before, after, removed }
  writeFileSync(join(last.dir, 'reset-report.json'), JSON.stringify(report, null, 2))
  console.log('✔ Reset concluído. Removidos por tabela:')
  for (const [table, n] of Object.entries(removed)) console.log(`  ${table.padEnd(28)} ${n}`)
  console.log(`Relatório: ${join(last.dir, 'reset-report.json')}`)
}

// ---------------------------------------------------------------- seed da demonstração (idempotente)

const uuid = key => {
  const h = createHash('md5').update(`stepup-demo:${key}`).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`
}

function catalogItems() {
  const raw = JSON.parse(readFileSync(join(root, 'src/data/exercise-catalog.json'), 'utf8'))
  return Array.isArray(raw) ? raw : raw.exercises
}

/** "há N dias" às H horas no fuso da demonstração (o banco guarda em UTC; o front mostra no horário local). */
const DEMO_TZ = literal(process.env.STEPUP_DEMO_TZ || 'America/Sao_Paulo')
const ago = (days, hours = 0) => `((date_trunc('day', now() AT TIME ZONE ${DEMO_TZ}) - interval '${days} days' + interval '${hours} hours') AT TIME ZONE ${DEMO_TZ})`
const bool = value => (value ? 'TRUE' : 'FALSE')
const userId = email => `(SELECT id FROM users WHERE email = ${literal(email)})`

function seedSql() {
  const items = catalogItems()
  const catalog = new Map(items.map(item => [item.name, item]))
  const needed = [...new Set(Object.values(PLANS).flat().map(([name]) => name))]
  for (const name of needed) if (!catalog.has(name)) fail(`Exercício fora do catálogo: ${name}`)
  for (const w of WORKOUTS) if (!PLANS[w.name]) fail(`Treino sem plano: ${w.name}`)
  const names = name => [catalog.get(name).name, ...(catalog.get(name).aliases ?? [])].map(n => literal(n.toLowerCase())).join(',')
  const exerciseId = name => `(SELECT e.id FROM exercises e WHERE e.personal_id = p.id AND e.active AND lower(e.name) IN (${names(name)}) ORDER BY e.id LIMIT 1)`
  const studentLink = email => `(SELECT s.id FROM students s JOIN users u ON u.id = s.user_id WHERE u.email = ${literal(email)} AND s.personal_id = p.id)`
  const sql = []
  sql.push(`BEGIN;`)
  sql.push(`DO $guard$ BEGIN
    IF current_database() <> '${DB}' THEN RAISE EXCEPTION 'banco inesperado: %', current_database(); END IF;
    IF NOT EXISTS (SELECT 1 FROM users WHERE email = 'personal@stepup.dev' AND role = 'PERSONAL') OR NOT EXISTS (SELECT 1 FROM users WHERE email = 'aluno@stepup.dev' AND role = 'STUDENT') THEN
      RAISE EXCEPTION 'contas do seed ausentes: suba o backend uma vez com SPRING_PROFILES_ACTIVE=dev e rode o seed de novo';
    END IF;
  END $guard$;`)
  sql.push(`CREATE TEMP TABLE p ON COMMIT DROP AS SELECT id FROM users WHERE email = 'personal@stepup.dev' AND role = 'PERSONAL';`)
  sql.push(`CREATE TEMP TABLE nutri ON COMMIT DROP AS SELECT id FROM users WHERE email = 'nutri@stepup.dev' AND role = 'NUTRITIONIST' AND active;`)

  // Biblioteca: o catálogo COMPLETO no Personal Demo (dono da biblioteca). Mesmo contrato da API
  // (nome, grupo, descrição); equipamento, passos e ilustração o front resolve pelo nome do catálogo.
  // Existente (nome ou alias, ativo) não é duplicado nem alterado.
  for (const item of items) {
    sql.push(`INSERT INTO exercises (personal_id, name, muscle_group, description)
      SELECT p.id, ${literal(item.name)}, ${literal(item.muscleGroup)}, ${literal(item.description ?? null)} FROM p
      WHERE NOT EXISTS (SELECT 1 FROM exercises e WHERE e.personal_id = p.id AND e.active AND lower(e.name) IN (${names(item.name)}));`)
  }

  // Alunos (senha = a mesma das contas do seed de desenvolvimento; nenhum segredo novo no código).
  sql.push(`UPDATE users SET name = 'Ana Beatriz Martins' WHERE email = 'aluno@stepup.dev' AND name = 'Aluno Demo';`)
  for (const s of STUDENTS.filter(s => s.username)) {
    sql.push(`INSERT INTO users (name, email, username, password_hash, role, created_at)
      SELECT ${literal(s.name)}, ${literal(s.email)},
             CASE WHEN EXISTS (SELECT 1 FROM users WHERE username = ${literal(s.username)}) THEN ${literal(s.username + '.demo')} ELSE ${literal(s.username)} END,
             (SELECT password_hash FROM users WHERE email = 'aluno@stepup.dev'), 'STUDENT', ${ago(62)}
      ON CONFLICT (email) DO NOTHING;`)
  }
  for (const s of STUDENTS) {
    const perms = s.perms ?? {}
    const view = s.measurements !== false
    const granted = s.linked || Object.keys(perms).length > 0
    if (s.linked) {
      // Vínculo pelo fluxo de convite: solicitação do personal aceita pelo aluno.
      sql.push(`INSERT INTO link_requests (kind, personal_id, student_user_id, status, created_at, responded_at)
        SELECT 'TRAINING', p.id, u.id, 'ACCEPTED', ${ago(30, 9)}, ${ago(29, 19)} FROM p, users u
        WHERE u.email = ${literal(s.email)} AND NOT EXISTS (SELECT 1 FROM link_requests r WHERE r.kind = 'TRAINING' AND r.personal_id = p.id AND r.student_user_id = u.id);`)
    }
    sql.push(`INSERT INTO students (user_id, personal_id, origin, can_view_measurements, can_edit_measurements,
        can_view_anamnesis_activity, can_view_anamnesis_health, can_view_anamnesis_nutrition,
        permissions_updated_at, permissions_updated_by, notes, created_at, updated_at)
      SELECT u.id, p.id, ${literal(s.linked ? 'LINKED' : 'CREATED')}, ${bool(view)}, ${bool(view && s.editMeasurements !== false)},
        ${bool(perms.activity)}, ${bool(perms.health)}, ${bool(perms.nutrition)},
        ${granted ? ago(s.linked ? 29 : 50, 20) : 'NULL'}, ${granted ? 'u.id' : 'NULL'}, ${literal(s.notes)}, ${ago(s.linked ? 29 : 60)}, ${ago(s.linked ? 29 : 60)}
      FROM users u, p WHERE u.email = ${literal(s.email)}
      ON CONFLICT (user_id, personal_id) DO NOTHING;`)
    // Ficha: preenche só se estiver vazia (nunca sobrescreve o que o aluno ou o personal já informou).
    sql.push(`INSERT INTO student_profiles (user_id, birth_date, goal, updated_by)
      SELECT u.id, DATE ${literal(s.birth)}, ${literal(s.goal)}, p.id FROM users u, p WHERE u.email = ${literal(s.email)}
      ON CONFLICT (user_id) DO UPDATE SET birth_date = EXCLUDED.birth_date, goal = EXCLUDED.goal, updated_by = EXCLUDED.updated_by, updated_at = now()
      WHERE student_profiles.birth_date IS NULL AND student_profiles.goal IS NULL;`)
  }

  // Treinos, itens, conclusões e execuções.
  for (const w of WORKOUTS) {
    const link = studentLink(w.student)
    const workout = `(SELECT w.id FROM workouts w WHERE w.student_id = ${link} AND w.name = ${literal(w.name)} ORDER BY w.id LIMIT 1)`
    sql.push(`INSERT INTO workouts (personal_id, student_id, name, active, created_at)
      SELECT p.id, ${link}, ${literal(w.name)}, ${w.archived ? 'FALSE' : 'TRUE'}, ${ago(w.created, 10)}
      FROM p WHERE ${link} IS NOT NULL AND NOT EXISTS (SELECT 1 FROM workouts w WHERE w.student_id = ${link} AND w.name = ${literal(w.name)});`)
    PLANS[w.name].forEach(([exercise, sets, reps, rest], i) => {
      sql.push(`INSERT INTO workout_exercises (workout_id, exercise_id, position, sets, repetitions, rest_seconds, personal_id)
        SELECT ${workout}, ${exerciseId(exercise)}, ${i + 1}, ${sets}, ${reps}, ${rest}, p.id FROM p WHERE ${workout} IS NOT NULL
        ON CONFLICT ON CONSTRAINT uk_workout_exercises_position DO NOTHING;`)
    })
    w.done.forEach((daysAgo, n) => {
      const key = uuid(`${w.student}:${w.name}:session:${n}`)
      const at = ago(daysAgo, 7 + (n % 3) * 5)
      sql.push(`INSERT INTO workout_sessions (workout_id, completed_at, request_id)
        SELECT ${workout}, ${at}, '${key}' FROM p WHERE ${workout} IS NOT NULL
        ON CONFLICT ON CONSTRAINT uk_workout_sessions_request DO NOTHING;`)
      if (!w.detailed) return
      // Registro por exercício: progressão de repetições ao longo das semanas (dados fictícios).
      const deficit = w.done.length > 1 ? Math.round(2 * (1 - n / (w.done.length - 1))) : 0
      sql.push(`INSERT INTO workout_executions (workout_id, status, started_at, completed_at, session_id)
        SELECT ${workout}, 'COMPLETED', ${at} - interval '55 minutes', ${at},
               (SELECT id FROM workout_sessions WHERE request_id = '${key}')
        FROM p ON CONFLICT ON CONSTRAINT uk_workout_executions_session DO NOTHING;`)
      PLANS[w.name].forEach(([exercise, sets, reps, rest], i) => {
        const performed = Array.from({ length: sets }, (_, s) => Math.min(500, Math.max(1, reps - deficit - (s === sets - 1 && (n + i) % 2 ? 1 : 0))))
        sql.push(`INSERT INTO execution_exercises (execution_id, position, exercise_id, exercise_name, muscle_group, prescribed_sets, prescribed_reps, prescribed_rest, performed_reps, completed_at)
          SELECT x.id, ${i + 1}, e.id, e.name, e.muscle_group, ${sets}, ${reps}, ${rest}, ARRAY[${performed.join(',')}], ${at} - interval '${50 - i * 7} minutes'
          FROM workout_executions x, p, exercises e
          WHERE x.session_id = (SELECT id FROM workout_sessions WHERE request_id = '${key}') AND e.id = ${exerciseId(exercise)}
          ON CONFLICT ON CONSTRAINT uk_execution_exercises_position DO NOTHING;`)
      })
    })
    if (w.inProgress) {
      // Execução PARCIAL em andamento (aparece como "Treino em andamento" para o personal e o aluno).
      sql.push(`INSERT INTO workout_executions (workout_id, status, started_at)
        SELECT ${workout}, 'IN_PROGRESS', now() - interval '25 minutes' FROM p
        WHERE ${workout} IS NOT NULL AND NOT EXISTS (SELECT 1 FROM workout_executions WHERE workout_id = ${workout} AND status = 'IN_PROGRESS');`)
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

  // Evolução física (peso e altura): registradas pelo personal ou pelo próprio aluno.
  for (const [email, rows] of MEASUREMENTS) {
    rows.forEach(({ daysAgo, weight, height, source }, n) => {
      sql.push(`INSERT INTO body_measurements (user_id, measured_at, weight_kg, height_cm, recorded_by, source, request_id, created_at)
        SELECT u.id, ${ago(daysAgo, 8)}, ${weight ?? 'NULL'}, ${height ?? 'NULL'}, ${source === 'STUDENT' ? 'u.id' : 'p.id'}, ${literal(source)}, '${uuid(`${email}:measure:${n}`)}', ${ago(daysAgo, 8)}
        FROM users u, p WHERE u.email = ${literal(email)}
        ON CONFLICT (user_id, request_id) DO NOTHING;`)
    })
  }

  // Anamneses (esquema v1). Só cria para quem ainda não tem anamnese; revisões são somente inclusão.
  for (const an of ANAMNESES) {
    const revisions = an.revisions ?? []
    const body = an.status === 'IN_PROGRESS'
      ? `INSERT INTO anamneses (user_id, status, schema_version, draft, draft_step, draft_updated_at, draft_updated_by, created_at, updated_at)
           VALUES (uid, 'IN_PROGRESS', 1, ${literal(JSON.stringify(an.draft))}::jsonb, ${literal(an.step)}, ${ago(an.draftDaysAgo, 21)}, uid, ${ago(an.draftDaysAgo, 20)}, ${ago(an.draftDaysAgo, 21)});`
      : `INSERT INTO anamneses (user_id, status, schema_version, created_at, updated_at)
           VALUES (uid, 'IN_PROGRESS', 1, ${ago(revisions[0][0], 19)}, ${ago(revisions[0][0], 19)}) RETURNING id INTO aid;
         ${revisions.map(([days, answers], i) => `INSERT INTO anamnesis_revisions (anamnesis_id, revision_number, schema_version, answers, submitted_by, submitted_at)
           VALUES (aid, ${i + 1}, 1, ${literal(JSON.stringify(answers))}::jsonb, uid, ${ago(days, 20)}) RETURNING id INTO rid;`).join('\n')}
         UPDATE anamneses SET status = ${literal(an.status)}, current_revision_id = rid, revision_count = ${revisions.length},
           first_completed_at = ${ago(revisions[0][0], 20)}, updated_at = ${ago(revisions.at(-1)[0], 20)}, version = ${revisions.length} WHERE id = aid;`
    sql.push(`DO $anamnesis$ DECLARE uid BIGINT; aid BIGINT; rid BIGINT; BEGIN
      SELECT id INTO uid FROM users WHERE email = ${literal(an.student)} AND role = 'STUDENT';
      IF uid IS NULL OR EXISTS (SELECT 1 FROM anamneses WHERE user_id = uid) THEN RETURN; END IF;
      ${body}
    END $anamnesis$;`)
  }

  // Nutrição: vínculos com o Nutricionista Demo, criados como no fluxo real (convite aceito pelo aluno).
  // Qualquer solicitação já existente para o par (inclusive respondida na apresentação) impede recriar.
  for (const n of NUTRITION) {
    const noRequest = `NOT EXISTS (SELECT 1 FROM link_requests r WHERE r.kind = 'NUTRITION' AND r.personal_id = nutri.id AND r.student_user_id = u.id)`
    const from = `FROM nutri, users u WHERE u.email = ${literal(n.student)} AND u.role = 'STUDENT'`
    if (n.pending || n.declined) {
      sql.push(`INSERT INTO link_requests (kind, personal_id, student_user_id, status, created_at, responded_at)
        SELECT 'NUTRITION', nutri.id, u.id, ${n.pending ? `'PENDING', ${ago(n.requestedDaysAgo, 15)}, NULL` : `'DECLINED', ${ago(n.requestedDaysAgo, 15)}, ${ago(n.requestedDaysAgo - 1, 9)}`}
        ${from} AND ${noRequest} AND NOT EXISTS (SELECT 1 FROM nutrition_links l WHERE l.nutritionist_id = nutri.id AND l.student_user_id = u.id);`)
      continue
    }
    const perms = n.perms ?? {}
    const any = Object.values(perms).some(Boolean)
    const linked = ago(n.linkedDaysAgo, 18)
    const ended = n.endedDaysAgo ? ago(n.endedDaysAgo, 12) : null
    sql.push(`INSERT INTO nutrition_links (student_user_id, nutritionist_id, active, can_view_measurements, can_view_anamnesis_activity,
        can_view_anamnesis_health, can_view_anamnesis_nutrition, permissions_updated_at, permissions_updated_by, linked_at, created_at, updated_at, ended_at, ended_by)
      SELECT u.id, nutri.id, ${bool(!ended)}, ${bool(perms.measurements)}, ${bool(perms.activity)}, ${bool(perms.health)}, ${bool(perms.nutrition)},
        ${any ? `${linked} + interval '1 hour'` : 'NULL'}, ${any ? 'u.id' : 'NULL'}, ${linked}, ${linked}, ${ended ?? linked}, ${ended ?? 'NULL'}, ${ended ? 'u.id' : 'NULL'}
      ${from} AND ${noRequest}
      ON CONFLICT (student_user_id, nutritionist_id) DO NOTHING;`)
    sql.push(`INSERT INTO link_requests (kind, personal_id, student_user_id, status, created_at, responded_at)
      SELECT 'NUTRITION', nutri.id, u.id, 'ACCEPTED', ${ago(n.linkedDaysAgo + 1, 10)}, ${linked}
      ${from} AND ${noRequest};`)
  }
  sql.push(`COMMIT;`)
  return sql.join('\n')
}

async function seed() {
  const info = await identify()
  if (info.foreign.length) fail(`O banco tem contas fora dos domínios de dev/demo/teste (${info.foreign.join(', ')}). Seed recusado.`)
  const before = await counts(DB)
  await psql(DB, seedSql())
  const after = await counts(DB)
  const added = Object.fromEntries(Object.keys(after).filter(t => after[t] !== before[t]).map(t => [t, after[t] - before[t]]))
  console.log(Object.keys(added).length ? '✔ Seed aplicado. Inseridos por tabela:' : '✔ Seed já aplicado: nada a inserir (idempotente).')
  for (const [table, n] of Object.entries(added)) console.log(`  ${table.padEnd(28)} ${n}`)
}

async function verify() {
  const info = await identify()
  printStatus(info)
  const demo = JSON.parse(await psql(DB, `SELECT json_build_object(
    'students', (SELECT count(*) FROM users WHERE role = 'STUDENT' AND active),
    'studentNames', (SELECT json_agg(name ORDER BY name) FROM users WHERE role = 'STUDENT'),
    'workouts', (SELECT count(*) FROM workouts), 'archived', (SELECT count(*) FROM workouts WHERE NOT active),
    'withoutCompletion', (SELECT count(*) FROM workouts w WHERE active AND NOT EXISTS (SELECT 1 FROM workout_sessions s WHERE s.workout_id = w.id)),
    'sessions', (SELECT count(*) FROM workout_sessions), 'executions', (SELECT count(*) FROM workout_executions WHERE status = 'COMPLETED'),
    'inProgress', (SELECT count(*) FROM workout_executions WHERE status = 'IN_PROGRESS'),
    'measurements', (SELECT count(*) FROM body_measurements),
    'exercises', (SELECT count(*) FROM exercises e JOIN users u ON u.id = e.personal_id WHERE e.active AND u.email = 'personal@stepup.dev'),
    'anamneses', (SELECT json_object_agg(status, n) FROM (SELECT status, count(*) n FROM anamneses GROUP BY status) x),
    'nutritionLinks', (SELECT count(*) FROM nutrition_links WHERE active), 'nutritionEnded', (SELECT count(*) FROM nutrition_links WHERE NOT active),
    'nutritionPending', (SELECT count(*) FROM link_requests WHERE kind = 'NUTRITION' AND status = 'PENDING'),
    'legacyNames', (SELECT count(*) FROM workouts WHERE name ~* '(E2E|Fluxo|Treino Demo|Treino UX|Vínculo|CRUD)') + (SELECT count(*) FROM users WHERE name ~* '(E2E|Fluxo|Aluno Demo|Aluna Demo|CRUD)')
  )`))
  console.log(`Demo: ${demo.students} alunos · ${demo.exercises} exercícios ativos na biblioteca do Personal Demo`)
  console.log(`Treinos: ${demo.workouts} (${demo.archived} arquivados, ${demo.withoutCompletion} ativos sem conclusão) · ${demo.sessions} conclusões · ${demo.executions} execuções detalhadas · ${demo.inProgress} em andamento`)
  console.log(`Medidas: ${demo.measurements} · anamneses: ${JSON.stringify(demo.anamneses ?? {})} · nutrição: ${demo.nutritionLinks} vínculos ativos, ${demo.nutritionEnded} encerrados, ${demo.nutritionPending} convites pendentes`)
  console.log(`Alunos: ${(demo.studentNames ?? []).join(', ')}`)
  const residues = info.testUsers + info.testWorkouts + info.testExercises + info.testStudentsByName + demo.legacyNames
  if (residues > 0) fail(`Ainda há ${residues} registro(s) de teste/legado no banco ${DB}.`)
  console.log('✔ Nenhum registro de teste ou legado (E2E, Fluxo, Demo, UX, Vínculo, CRUD, carimbos, @test.dev).')
}

switch (command) {
  case 'status': printStatus(await identify()); break
  case 'backup': await backup(); break
  case 'reset': await reset(); break
  case 'seed': await seed(); break
  case 'verify': await verify(); break
  default: fail(`Comando desconhecido: ${command}. Use status | backup | reset --confirm stepup | seed | verify  [--local]`)
}
