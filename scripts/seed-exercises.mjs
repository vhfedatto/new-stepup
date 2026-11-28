#!/usr/bin/env node
/**
 * Importa o catálogo inicial de exercícios (src/data/exercise-catalog.json) para a biblioteca
 * de UM personal, usando apenas a API existente: POST /auth/login, GET /exercises, POST /exercises.
 *
 * Segurança:
 *  - padrão é SIMULAÇÃO (não grava nada); gravar exige --apply;
 *  - só aceita API em localhost/127.0.0.1, a menos que --allow-remote seja informado;
 *  - credenciais vêm de variáveis de ambiente (nunca do código);
 *  - idempotente: compara pelo nome normalizado e pelos aliases do catálogo; exercícios
 *    já existentes (mesmo cadastrados à mão) não são duplicados nem alterados.
 *
 * Uso (PowerShell):
 *   $env:STEPUP_SEED_EMAIL="personal@stepup.dev"; $env:STEPUP_SEED_PASSWORD="..."
 *   npm run seed:exercises -- --api http://localhost:8080            # simulação
 *   npm run seed:exercises -- --api http://localhost:8080 --apply    # grava
 */
import { readFile } from 'node:fs/promises'

const args = process.argv.slice(2)
const flag = name => args.includes(name)
const option = name => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}

const apiUrl = (option('--api') ?? process.env.STEPUP_API_URL ?? '').replace(/\/$/, '')
const apply = flag('--apply')
const allowRemote = flag('--allow-remote')
const email = process.env.STEPUP_SEED_EMAIL
const password = process.env.STEPUP_SEED_PASSWORD

function fail(message) {
  console.error(`✖ ${message}`)
  process.exit(1)
}

if (!apiUrl) fail('Informe a API: --api http://localhost:8080 (ou STEPUP_API_URL).')
let host
try { host = new URL(apiUrl).hostname } catch { fail(`URL inválida: ${apiUrl}`) }
if (!['localhost', '127.0.0.1', '::1'].includes(host) && !allowRemote) {
  fail(`Recusado: ${host} não é local. Para outro ambiente, confirme conscientemente com --allow-remote.`)
}
if (!email || !password) fail('Defina STEPUP_SEED_EMAIL e STEPUP_SEED_PASSWORD (conta PERSONAL dona da biblioteca).')

const slugify = text => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

async function request(path, { method = 'GET', body, token } = {}) {
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(`${method} ${path} → ${response.status} ${payload?.message ?? ''}`.trim())
  return payload
}

const catalog = JSON.parse(await readFile(new URL('../src/data/exercise-catalog.json', import.meta.url), 'utf8'))

console.log(`StepUp · importação de exercícios (${apply ? 'GRAVANDO' : 'simulação, use --apply para gravar'})`)
console.log(`API: ${apiUrl}`)

const session = await request('/auth/login', { method: 'POST', body: { email, password } })
if (session?.user?.role !== 'PERSONAL') fail('A conta informada precisa ser PERSONAL (a biblioteca pertence ao personal).')
const token = session.token

const existing = await request('/exercises', { token })
if (!Array.isArray(existing)) fail('Resposta inesperada de GET /exercises.')
const existingSlugs = new Set(existing.map(exercise => slugify(exercise.name)))

let created = 0
let skipped = 0
for (const entry of catalog.exercises) {
  const keys = [entry.slug, slugify(entry.name), ...entry.aliases.map(slugify)]
  const match = keys.find(key => existingSlugs.has(key))
  if (match) {
    skipped++
    console.log(`  = já existe   ${entry.name}${match !== slugify(entry.name) ? ` (como "${existing.find(e => slugify(e.name) === match)?.name}")` : ''}`)
    continue
  }
  // Somente os campos aceitos pelo contrato (ExerciseRequest): name, muscleGroup, description.
  const body = { name: entry.name, muscleGroup: entry.muscleGroup, description: entry.description }
  if (apply) {
    await request('/exercises', { method: 'POST', body, token })
    existingSlugs.add(slugify(entry.name))
  }
  created++
  console.log(`  + ${apply ? 'criado     ' : 'a criar    '} ${entry.name} · ${entry.muscleGroup}`)
}

console.log(`\nResumo: ${created} ${apply ? 'criados' : 'a criar'}, ${skipped} já existentes, ${catalog.exercises.length} no catálogo.`)
