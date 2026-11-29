#!/usr/bin/env node
/**
 * v1.1.2 — StepUp no Docker, sem decorar comandos (Windows, macOS e Linux; só precisa de Node e Docker).
 *
 *   node scripts/docker.mjs up       (npm run docker:up)      sobe/ATUALIZA: recompila o que mudou, recria os
 *                                                            containers necessários, espera os healthchecks e testa
 *   node scripts/docker.mjs status   (npm run docker:status)  serviços, saúde e versão do banco (Flyway)
 *   node scripts/docker.mjs down     (npm run docker:down)    para tudo; o VOLUME DO BANCO É PRESERVADO
 *
 * O banco nunca é apagado por aqui: não existe opção de "down -v" nem reset. Migrations pendentes são aplicadas
 * pelo backend (Flyway) quando ele sobe com a versão nova.
 */
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const webPort = process.env.STEPUP_WEB_PORT || '3000'
const command = process.argv[2] ?? 'status'

function run(args, { capture = false } = {}) {
  const result = spawnSync('docker', args, { cwd: root, stdio: capture ? 'pipe' : 'inherit', encoding: 'utf8' })
  if (result.error) fail(`Docker indisponível (${result.error.message}). Abra o Docker Desktop e tente de novo.`)
  return result
}

function fail(message) {
  console.error(`\n✖ ${message}\n`)
  process.exit(1)
}

function flyway() {
  const r = run(['exec', 'stepup-postgres', 'psql', '-U', process.env.DB_USERNAME || 'stepup', '-d', 'stepup', '-tAc',
    'SELECT max(version::int) FROM flyway_schema_history WHERE version IS NOT NULL'], { capture: true })
  return r.status === 0 ? `V${r.stdout.trim()}` : 'indisponível'
}

async function check(path, expect) {
  try {
    const response = await fetch(`http://localhost:${webPort}${path}`)
    const body = await response.text()
    const ok = response.ok && (!expect || body.includes(expect))
    console.log(`  ${ok ? '✔' : '✖'} ${path} → ${response.status}`)
    return ok
  } catch (error) {
    console.log(`  ✖ ${path} → ${error.message}`)
    return false
  }
}

async function smoke() {
  console.log('\nVerificando pelo frontend (Nginx):')
  const results = [
    await check('/healthz', 'ok'),
    await check('/api/actuator/health', '"UP"'),
    await check('/login', '<div id="root">'),
    await check('/students/1', '<div id="root">'), // refresh de rota interna → index.html
  ]
  console.log(`  Banco: ${flyway()}`)
  if (results.includes(false)) fail('Algum serviço não respondeu como esperado. Veja: docker compose logs -f')
  console.log(`\n✔ StepUp pronto em http://localhost:${webPort}\n`)
}

if (!existsSync(join(root, 'backend', '.env'))) {
  fail('Falta backend/.env (segredos do banco e do JWT). Copie backend/.env.example para backend/.env e ajuste as senhas.')
}

switch (command) {
  case 'up':
  case 'update': {
    console.log('Recompilando o que mudou e recriando os containers necessários (o banco é preservado)...')
    const r = run(['compose', 'up', '-d', '--build', '--wait', '--wait-timeout', '300'])
    if (r.status !== 0) fail('docker compose up falhou. Veja: docker compose logs -f')
    await smoke()
    break
  }
  case 'status':
    run(['compose', 'ps'])
    await smoke()
    break
  case 'down': {
    const r = run(['compose', 'down'])
    if (r.status === 0) console.log('\n✔ Serviços parados. O volume do banco (backend_stepup-pgdata) continua intacto.\n')
    break
  }
  default:
    fail(`Comando desconhecido: ${command}. Use up | status | down`)
}
