#!/usr/bin/env node
/**
 * v0.1.2 — smoke test do Docker numa instância ISOLADA (projeto stepup-smoke), sem tocar na instalação principal.
 *
 *   node scripts/docker-smoke.mjs          sobe, testa, reinicia, testa backup/restauração e remove a instância
 *   node scripts/docker-smoke.mjs --keep   idem, mas deixa a instância de pé para inspeção (portas 3100/8180/5442)
 *
 * Isolamento: projeto, container, volume, imagens e portas próprios (STEPUP_* abaixo). O volume principal
 * (backend_stepup-pgdata) e o container stepup-postgres nunca são usados nem removidos: há trava explícita.
 * Perfil prod (modo de uso pessoal): sem contas de demonstração; o catálogo global vem da migration V13.
 * Não usa "down -v": o volume do smoke é removido pelo NOME, depois de conferido.
 */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const keep = process.argv.includes('--keep')
const PROJECT = 'stepup-smoke'
const SMOKE = {
  STEPUP_DB_CONTAINER: 'stepup-smoke-postgres',
  STEPUP_DB_VOLUME: 'stepup-smoke-pgdata',
  STEPUP_IMAGE_PREFIX: 'stepup-smoke',
  STEPUP_WEB_PORT: '3100',
  STEPUP_API_PORT: '8180',
  STEPUP_DB_PORT: '5442',
  STEPUP_PROFILE: 'prod',
  STEPUP_BIND: '127.0.0.1',
}
const MAIN_VOLUME = 'backend_stepup-pgdata'
const MAIN_CONTAINER = 'stepup-postgres'
if (SMOKE.STEPUP_DB_VOLUME === MAIN_VOLUME || SMOKE.STEPUP_DB_CONTAINER === MAIN_CONTAINER) throw new Error('smoke apontando para a instalação principal')

const WEB = `http://127.0.0.1:${SMOKE.STEPUP_WEB_PORT}`
const API = `${WEB}/api`
const env = { ...process.env, ...SMOKE }
const results = []

function step(name, ok, detail = '') {
  results.push({ name, ok })
  console.log(`${ok ? '✔' : '✖'} ${name}${detail ? ` — ${detail}` : ''}`)
  if (!ok) finish(1)
}

function compose(args, { capture = false } = {}) {
  const r = spawnSync('docker', ['compose', '-p', PROJECT, ...args], { cwd: root, env, stdio: capture ? 'pipe' : 'inherit', encoding: 'utf8' })
  if (r.error) throw r.error
  return r
}

function node(args, extraEnv = {}) {
  return spawnSync(process.execPath, args, { cwd: root, env: { ...process.env, ...extraEnv }, encoding: 'utf8' })
}

async function http(method, path, { token, body, headers = {} } = {}) {
  const response = await fetch(`${API}${path}`, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { /* não JSON */ }
  return { status: response.status, json, text }
}

async function waitHealthy(label) {
  for (let i = 0; i < 90; i++) {
    try {
      const web = await fetch(`${WEB}/healthz`)
      const api = await fetch(`${API}/actuator/health`)
      if (web.ok && api.ok && (await api.text()).includes('"UP"')) return true
    } catch { /* subindo */ }
    await new Promise(r => setTimeout(r, 2_000))
  }
  step(`${label}: frontend e API saudáveis`, false)
  return false
}

function cleanup() {
  if (keep) { console.log(`\nInstância mantida: ${WEB} (pare com: docker compose -p ${PROJECT} down)`); return }
  compose(['down', '--remove-orphans'])
  const volume = SMOKE.STEPUP_DB_VOLUME
  if (volume !== MAIN_VOLUME && volume.startsWith('stepup-smoke')) spawnSync('docker', ['volume', 'rm', volume], { stdio: 'inherit' })
}

function finish(code) {
  try { cleanup() } finally {
    console.log(`\n${results.filter(r => r.ok).length}/${results.length} verificações ok`)
    process.exit(code)
  }
}

// ---------------------------------------------------------------- roteiro

const exists = spawnSync('docker', ['volume', 'inspect', SMOKE.STEPUP_DB_VOLUME], { stdio: 'ignore' }).status === 0
if (exists) { console.error(`O volume ${SMOKE.STEPUP_DB_VOLUME} já existe (smoke anterior com --keep?). Remova antes: docker compose -p ${PROJECT} down && docker volume rm ${SMOKE.STEPUP_DB_VOLUME}`); process.exit(1) }

console.log(`Subindo instância isolada "${PROJECT}" (perfil prod, portas ${SMOKE.STEPUP_WEB_PORT}/${SMOKE.STEPUP_API_PORT}/${SMOKE.STEPUP_DB_PORT})...`)
const up = compose(['up', '-d', '--build', '--wait'])
step('docker compose up -d --build (instância isolada)', up.status === 0)
await waitHealthy('primeira subida')
step('frontend (Nginx) e API saudáveis', true)

const ports = compose(['ps', '--format', 'json'], { capture: true }).stdout
step('portas publicadas só em 127.0.0.1', !/"URL":"0\.0\.0\.0"/.test(ports) && !/0\.0\.0\.0:/.test(ports))

// Instalação limpa em perfil prod: sem contas de demonstração.
const demo = await http('POST', '/auth/login', { body: { email: 'personal@stepup.dev', password: 'stepup123' } })
step('perfil prod sem contas de demonstração', demo.status === 401 || demo.status === 400, `login demo → ${demo.status}`)

const suffix = Date.now()
const email = `smoke-${suffix}@test.dev`
const reg = await http('POST', '/auth/register', { body: { name: 'Aluno Smoke', email, username: `smoke${suffix}`.slice(0, 30), password: 'smoke12345', passwordConfirmation: 'smoke12345', accountType: 'STUDENT' } })
step('cadastro de aluno independente', reg.status === 201, `${reg.status}`)
let token = reg.json?.token

const empty = await http('GET', '/me/workouts', { token })
step('começa sem nenhum treino (nada criado automaticamente)', empty.status === 200 && empty.json.length === 0)
const catalog = await http('GET', '/me/exercises', { token })
const catalogCount = (catalog.json ?? []).filter(e => e.source === 'CATALOG').length
step('catálogo global disponível sem o profile dev', catalogCount >= 60, `${catalogCount} exercícios`)

const supino = catalog.json.find(e => e.name === 'Supino reto com barra')
const created = await http('POST', '/me/workouts', { token, body: { name: 'Treino Smoke', exercises: [{ exerciseId: supino.id, sets: 2, repetitions: 10, restSeconds: 90, load: 40, loadUnit: 'KG' }] } })
step('criar treino próprio', created.status === 201)
const wid = created.json.id
await http('POST', `/me/workouts/${wid}/execution`, { token })
const set1 = await http('PUT', `/me/workouts/${wid}/execution/exercises/1/sets/1`, { token, body: { reps: 10, load: 42.5, unit: 'kg' } })
const set2 = await http('PUT', `/me/workouts/${wid}/execution/exercises/1/sets/2`, { token, body: { reps: 8, load: 40, unit: 'kg' } })
await http('POST', `/me/workouts/${wid}/execution/exercises/1/complete`, { token, body: {} })
const fin = await http('POST', `/me/workouts/${wid}/execution/finish`, { token, headers: { 'Idempotency-Key': randomUUID() } })
step('executar por série e finalizar', set1.status === 200 && set2.status === 200 && fin.status === 201)

async function checkPersisted(label) {
  const login = await http('POST', '/auth/login', { body: { email, password: 'smoke12345' } })
  token = login.json?.token
  const history = await http('GET', '/me/history', { token })
  const item = history.json?.items?.[0]
  const detail = item ? await http('GET', `/me/executions/${item.executionId}`, { token }) : null
  const sets = detail?.json?.execution?.exercises?.[0]?.sets ?? []
  step(`${label}: login, histórico e cargas preservados`, login.status === 200 && history.json?.totalItems === 1
    && sets.length === 2 && sets[0].load === 42.5 && detail.json.totals.volumeKg === 745, `volume ${detail?.json?.totals?.volumeKg} kg`)
}
await checkPersisted('antes de reiniciar')

compose(['restart'])
await waitHealthy('após restart')
await checkPersisted('após docker compose restart')

compose(['down'])
const again = compose(['up', '-d', '--wait'])
step('down (sem -v) e up de novo', again.status === 0)
await waitHealthy('após down/up')
await checkPersisted('após down + up (volume preservado)')

// Backup operacional dentro da instância isolada.
const dir = mkdtempSync(join(tmpdir(), 'stepup-smoke-backup-'))
const scriptEnv = { STEPUP_PG_CONTAINER: SMOKE.STEPUP_DB_CONTAINER, STEPUP_BACKUP_DIR: dir }
const b = node(['scripts/backup.mjs', 'backup'], scriptEnv)
step('backup verificado', b.status === 0, b.status === 0 ? '' : b.stderr)
const folder = (b.stdout.match(/^\s+(\S.*backup-stepup-\d{8}-\d{6})$/m) ?? [])[1]
const v = node(['scripts/backup.mjs', 'verify', folder], scriptEnv)
step('backup: verify', v.status === 0, v.status === 0 ? '' : v.stderr)
const refused = node(['scripts/backup.mjs', 'restore', folder, '--target', 'stepup'], scriptEnv)
step('backup: restaurar sobre o banco principal é recusado', refused.status !== 0 && /protegido/.test(refused.stderr))
const r = node(['scripts/backup.mjs', 'restore', folder, '--target', 'stepup_restore_smoke'], scriptEnv)
step('backup: restauração isolada + checagem pós-restauração', r.status === 0, r.status === 0 ? '' : r.stderr)
const restoredSets = spawnSync('docker', ['exec', SMOKE.STEPUP_DB_CONTAINER, 'psql', '-U', 'stepup', '-d', 'stepup_restore_smoke', '-tAc',
  'SELECT count(*) FROM execution_sets WHERE load_value IS NOT NULL'], { encoding: 'utf8' })
step('backup: séries com carga presentes no banco restaurado', restoredSets.stdout.trim() === '2', restoredSets.stdout.trim())
rmSync(dir, { recursive: true, force: true })

finish(0)
