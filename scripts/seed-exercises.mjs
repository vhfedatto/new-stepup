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
import { planImport } from './lib/exercise-import.mjs'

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
// v1.1.1: a biblioteca da demonstração fica na API 8080; a 8081 é a API isolada dos E2E (banco stepup_e2e).
if (new URL(apiUrl).port === '8081' && !flag('--allow-e2e')) fail('Recusado: a porta 8081 é a API isolada dos E2E (banco stepup_e2e). Use --allow-e2e se for intencional.')
if (!email || !password) fail('Defina STEPUP_SEED_EMAIL e STEPUP_SEED_PASSWORD (conta PERSONAL dona da biblioteca).')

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
// Plano idempotente (scripts/lib/exercise-import.mjs): nome normalizado + aliases; nada existente é alterado.
const plan = planImport(catalog.exercises, existing)
for (const { entry, as } of plan.existing) {
  console.log(`  = já existe   ${entry.name}${as !== entry.name ? ` (como "${as}")` : ''}`)
}
let created = 0
for (const body of plan.create) {
  // Somente os campos aceitos pelo contrato (ExerciseRequest): name, muscleGroup, description.
  if (apply) await request('/exercises', { method: 'POST', body, token })
  created++
  console.log(`  + ${apply ? 'criado     ' : 'a criar    '} ${body.name} · ${body.muscleGroup}`)
}
const skipped = plan.existing.length

console.log(`\nResumo: ${created} ${apply ? 'criados' : 'a criar'}, ${skipped} já existentes, ${catalog.exercises.length} no catálogo.`)
