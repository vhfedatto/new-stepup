#!/usr/bin/env node
/**
 * v0.1.2 — backup OPERACIONAL do StepUp (uso pessoal diário). Não é o export do aluno: este é o banco inteiro.
 *
 *   node scripts/backup.mjs backup                          pg_dump + verificação por restauração temporária
 *   node scripts/backup.mjs verify  <pasta>                 confere SHA-256 + restaura num banco temporário e compara
 *   node scripts/backup.mjs restore <pasta> --target stepup_restore_<nome>
 *                                                           restaura num banco NOVO e isolado + checagem pós-restauração
 *   node scripts/backup.mjs list                            lista os backups e o estado de cada um
 *
 * Regras de segurança (não há opção para desligá-las):
 *  - NUNCA restaura sobre o banco principal (stepup), o dos E2E, postgres ou templates; o destino precisa ser
 *    novo e começar com "stepup_restore_". Para voltar o app a um backup, veja o passo a passo em
 *    documentacao-steps/v1.2.0/v0.1.2_independent_training.md (é manual e deliberado).
 *  - Nada é apagado do banco principal. Os bancos temporários de verificação são criados e removidos por este
 *    script; o banco de restauração (--target) fica para você inspecionar.
 *  - Os backups contêm dados pessoais e hashes de senha: ficam em .stepup-backups/ (fora do Git e da imagem
 *    Docker) ou em STEPUP_BACKUP_DIR (ex.: um disco externo). Guarde uma cópia fora deste computador.
 *
 * Variáveis: STEPUP_PG_CONTAINER (padrão stepup-postgres), DB_USERNAME (stepup), STEPUP_DB (stepup),
 * STEPUP_BACKUP_DIR (padrão <repo>/.stepup-backups).
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { backupStamp, countDiff, isSafeDbName, manifestProblems, parseArgs, restoreTargetProblem } from './lib/backup-rules.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const CONTAINER = process.env.STEPUP_PG_CONTAINER || 'stepup-postgres'
const USER = process.env.DB_USERNAME || 'stepup'
const DB = process.env.STEPUP_DB || 'stepup'
const BACKUPS = process.env.STEPUP_BACKUP_DIR ? resolve(process.env.STEPUP_BACKUP_DIR) : join(root, '.stepup-backups')

const { positional, options } = parseArgs(process.argv.slice(2))
const [command = 'help', arg] = positional

function fail(message) {
  console.error(`\n✖ ${message}\n`)
  process.exit(1)
}

function docker(args, { input, binary = false } = {}) {
  const result = spawnSync('docker', args, { input, encoding: binary ? 'buffer' : 'utf8', maxBuffer: 1024 * 1024 * 1024 })
  if (result.error) fail(`docker indisponível: ${result.error.message}`)
  if (result.status !== 0) fail(`falhou: docker ${args.slice(0, 4).join(' ')}…\n${binary ? result.stderr.toString() : result.stderr}`)
  return result.stdout
}

function psql(database, sql) {
  if (!isSafeDbName(database)) fail(`nome de banco inválido: ${database}`)
  return docker(['exec', '-i', CONTAINER, 'psql', '-v', 'ON_ERROR_STOP=1', '-U', USER, '-d', database, '-tA', '-f', '-'], { input: sql })
}

const sha256 = file => createHash('sha256').update(readFileSync(file)).digest('hex')

function ensureServer() {
  const ready = spawnSync('docker', ['exec', CONTAINER, 'pg_isready', '-U', USER], { encoding: 'utf8' })
  if (ready.error || ready.status !== 0) fail(`PostgreSQL indisponível no container "${CONTAINER}". Suba com: docker compose up -d db`)
}

function databases() {
  return psql('postgres', 'SELECT datname FROM pg_database').trim().split(/\r?\n/).filter(Boolean)
}

/** Linhas por tabela do schema public (retrato comparável entre bancos). */
function counts(database) {
  const tables = psql(database, `SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`).trim().split(',').filter(Boolean)
  if (tables.length === 0) return {}
  return JSON.parse(psql(database, `SELECT json_build_object(${tables.map(t => `'${t}', (SELECT count(*) FROM "${t}")`).join(', ')})`))
}

function flywayOf(database) {
  const raw = psql(database, `SELECT json_build_object(
    'version', (SELECT max(version::int) FROM flyway_schema_history WHERE success AND version IS NOT NULL),
    'failed', (SELECT count(*) FROM flyway_schema_history WHERE NOT success))`).trim()
  return JSON.parse(raw)
}

/** Restaura o dump num banco novo. O banco é criado aqui; quem chama decide se remove. */
function restoreInto(file, target) {
  psql('postgres', `CREATE DATABASE ${target} OWNER ${USER}`)
  docker(['exec', '-i', CONTAINER, 'pg_restore', '-U', USER, '-d', target, '--no-owner', '--exit-on-error'], { input: readFileSync(file), binary: true })
}

/** Checagem pós-restauração: contagens = manifesto, Flyway igual e sem migração falha. */
function postRestoreCheck(target, manifest) {
  const restored = counts(target)
  const diff = countDiff(manifest.counts, restored)
  const flyway = flywayOf(target)
  const problems = []
  if (diff.length) problems.push(`contagens diferentes: ${diff.map(d => `${d.table} (${d.expected} → ${d.actual})`).join(', ')}`)
  if (flyway.version !== manifest.flyway) problems.push(`Flyway V${flyway.version} ≠ V${manifest.flyway} do manifesto`)
  if (flyway.failed > 0) problems.push(`${flyway.failed} migração(ões) com falha registradas`)
  return { problems, tables: Object.keys(restored).length, rows: Object.values(restored).reduce((a, b) => a + b, 0) }
}

function readBackup(dirArg) {
  if (!dirArg) fail('Informe a pasta do backup (veja: node scripts/backup.mjs list).')
  const dir = isAbsolute(dirArg) || existsSync(dirArg) ? resolve(dirArg) : join(BACKUPS, dirArg)
  const manifestFile = join(dir, 'manifest.json')
  if (!existsSync(manifestFile)) fail(`manifest.json não encontrado em ${dir}`)
  let manifest
  try { manifest = JSON.parse(readFileSync(manifestFile, 'utf8')) } catch { fail('manifest.json ilegível') }
  const file = join(dir, manifest.file ?? '')
  if (!manifest.file || !existsSync(file)) fail(`arquivo do dump ausente em ${dir}`)
  const problems = manifestProblems(manifest, sha256(file))
  if (problems.length) fail(`backup inválido (${dir}):\n  - ${problems.join('\n  - ')}`)
  return { dir, file, manifest }
}

// ---------------------------------------------------------------- comandos

function backup() {
  ensureServer()
  if (!databases().includes(DB)) fail(`Banco "${DB}" não existe no container "${CONTAINER}".`)
  const dir = join(BACKUPS, `backup-${DB}-${backupStamp()}`)
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `${DB}.dump`)
  const before = counts(DB)
  console.log(`Gerando backup de ${DB} (container ${CONTAINER}) ...`)
  writeFileSync(file, docker(['exec', CONTAINER, 'pg_dump', '-U', USER, '-Fc', DB], { binary: true }))
  const after = counts(DB)
  const flyway = flywayOf(DB)

  // Verificação real: restaura num banco temporário e compara. O manifesto registra o conteúdo do DUMP.
  const temp = `stepup_backup_check_${Date.now()}`
  let restored
  try {
    restoreInto(file, temp)
    restored = counts(temp)
  } finally {
    psql('postgres', `DROP DATABASE IF EXISTS ${temp}`)
  }
  const changedDuring = countDiff(before, after)
  if (changedDuring.length === 0) {
    const diff = countDiff(before, restored)
    if (diff.length) fail(`Backup NÃO confere após restauração (${diff.map(d => d.table).join(', ')}). O banco principal não foi alterado; descarte ${dir}.`)
  } else {
    console.warn(`! O app gravou durante o backup (${changedDuring.map(d => d.table).join(', ')}): o dump é um retrato consistente de um instante; o manifesto registra o conteúdo restaurado.`)
  }
  const manifest = {
    format: 'stepup-backup', version: 1, database: DB, container: CONTAINER, createdAt: new Date().toISOString(),
    flyway: flyway.version, file: `${DB}.dump`, sha256: sha256(file), bytes: statSync(file).size,
    counts: restored, verifiedRestore: true,
    notice: 'Contém dados pessoais e hashes de senha. Guarde fora do Git, de preferência criptografado e também fora deste computador.',
  }
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2))
  const rows = Object.values(restored).reduce((a, b) => a + b, 0)
  console.log(`✔ Backup verificado: restaurado num banco temporário (${Object.keys(restored).length} tabelas, ${rows} linhas, Flyway V${flyway.version}).`)
  console.log(`  ${dir}`)
  console.log(`  Conferir depois:  node scripts/backup.mjs verify "${dir}"`)
  console.log(`  Restaurar (isolado): node scripts/backup.mjs restore "${dir}" --target stepup_restore_${backupStamp().replace('-', '_')}`)
}

function verify() {
  const { dir, file, manifest } = readBackup(arg)
  ensureServer()
  const temp = `stepup_backup_check_${Date.now()}`
  let result
  try {
    restoreInto(file, temp)
    result = postRestoreCheck(temp, manifest)
  } finally {
    psql('postgres', `DROP DATABASE IF EXISTS ${temp}`)
  }
  if (result.problems.length) fail(`Backup NÃO confere (${dir}):\n  - ${result.problems.join('\n  - ')}`)
  console.log(`✔ ${dir}`)
  console.log(`  SHA-256 confere; restaurado num banco temporário (já removido): ${result.tables} tabelas, ${result.rows} linhas, Flyway V${manifest.flyway}.`)
}

function restore() {
  const { dir, file, manifest } = readBackup(arg)
  ensureServer()
  const target = typeof options.target === 'string' ? options.target : undefined
  const problem = restoreTargetProblem(target, { mainDb: DB, existing: databases() })
  if (problem) fail(problem)
  console.log(`Restaurando ${dir} no banco NOVO ${target} (o banco ${DB} não é tocado) ...`)
  restoreInto(file, target)
  const result = postRestoreCheck(target, manifest)
  if (result.problems.length) {
    fail(`Checagem pós-restauração FALHOU em ${target}:\n  - ${result.problems.join('\n  - ')}\n  O banco ${target} foi mantido para análise. Remova com:\n  docker exec ${CONTAINER} psql -U ${USER} -d postgres -c "DROP DATABASE ${target}"`)
  }
  console.log(`✔ Restaurado e conferido: ${target} (${result.tables} tabelas, ${result.rows} linhas, Flyway V${manifest.flyway}).`)
  console.log(`  Inspecionar: docker exec -it ${CONTAINER} psql -U ${USER} -d ${target}`)
  console.log(`  Remover quando não precisar: docker exec ${CONTAINER} psql -U ${USER} -d postgres -c "DROP DATABASE ${target}"`)
}

function list() {
  if (!existsSync(BACKUPS)) { console.log(`Nenhum backup em ${BACKUPS}.`); return }
  const dirs = readdirSync(BACKUPS).filter(name => existsSync(join(BACKUPS, name, 'manifest.json'))).sort().reverse()
  if (dirs.length === 0) { console.log(`Nenhum backup em ${BACKUPS}.`); return }
  for (const name of dirs) {
    let manifest = null
    try { manifest = JSON.parse(readFileSync(join(BACKUPS, name, 'manifest.json'), 'utf8')) } catch { /* ilegível */ }
    if (manifest && manifest.format !== 'stepup-backup') { console.log(`${name}  · outro formato (scripts/demo-data.mjs ou limpeza); não gerenciado aqui`); continue }
    const file = manifest?.file ? join(BACKUPS, name, manifest.file) : null
    const problems = file && existsSync(file) ? manifestProblems(manifest, sha256(file)) : ['arquivo ausente']
    const state = problems.length ? `✖ ${problems[0]}` : `✔ ${manifest.database} · V${manifest.flyway} · ${(manifest.bytes / 1024).toFixed(0)} KB`
    console.log(`${name}  ${state}`)
  }
}

const commands = { backup, verify, restore, list }
if (!commands[command]) {
  console.log('Uso: node scripts/backup.mjs <backup | verify <pasta> | restore <pasta> --target stepup_restore_<nome> | list>')
  process.exit(command === 'help' ? 0 : 1)
}
commands[command]()
