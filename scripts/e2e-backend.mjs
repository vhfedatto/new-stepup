#!/usr/bin/env node
/**
 * Backend ISOLADO para os testes E2E (v0.1.8). Usado pelo playwright.config.ts (webServer), mas pode
 * ser rodado à mão: `node scripts/e2e-backend.mjs`.
 *
 *  - Banco próprio: `stepup_e2e`, no MESMO container PostgreSQL de desenvolvimento, mas separado do banco
 *    de demonstração (`stepup`). Os E2E nunca escrevem no banco da demo.
 *  - Porta própria: 8081 (a API de desenvolvimento continua em 8080).
 *  - Profile `dev`: aplica migrations + seed das contas de teste (personal@stepup.dev etc.) no banco E2E.
 *  - Cria o banco se não existir e o MARCA (COMMENT ON DATABASE). Só um banco com essa marca é aceito
 *    aqui e pelo reset (scripts/e2e-db.mjs); o nome sozinho não basta.
 *
 * Variáveis (PowerShell: $env:NOME="valor"):
 *   DB_PASSWORD (obrigatória)    senha do usuário do PostgreSQL local (a mesma do backend de desenvolvimento).
 *   DB_USERNAME (padrão stepup)  usuário do PostgreSQL.
 *   STEPUP_PG_CONTAINER (padrão stepup-postgres)  container Docker do PostgreSQL.
 *   JWT_SECRET (opcional)        se ausente, um segredo aleatório é gerado para esta execução.
 *
 * Sem Docker/PostgreSQL disponível o script termina com erro explicando o bloqueio (não finge sucesso).
 */
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { E2E_DB, E2E_MARKER, E2E_PORT, assertMarked, container, dbUser, psql } from './e2e-db-lib.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

function fail(message) {
  console.error(`\n[e2e-backend] BLOQUEIO: ${message}\n`)
  process.exit(1)
}

if (!process.env.DB_PASSWORD) fail('defina DB_PASSWORD (senha do PostgreSQL local) antes de rodar os E2E.')

const ready = spawnSync('docker', ['exec', container, 'pg_isready', '-U', dbUser], { encoding: 'utf8' })
if (ready.error || ready.status !== 0) {
  fail(`PostgreSQL indisponível no container "${container}". Suba com (na raiz): docker compose up -d db`)
}

const exists = psql('postgres', `SELECT 1 FROM pg_database WHERE datname = '${E2E_DB}'`).trim() === '1'
if (!exists) {
  console.log(`[e2e-backend] criando o banco isolado ${E2E_DB}...`)
  psql('postgres', `CREATE DATABASE ${E2E_DB} OWNER ${dbUser}`)
  psql('postgres', `COMMENT ON DATABASE ${E2E_DB} IS '${E2E_MARKER}'`)
}
assertMarked()

const env = {
  ...process.env,
  SERVER_PORT: String(E2E_PORT),
  DB_URL: `jdbc:postgresql://localhost:5432/${E2E_DB}`,
  DB_USERNAME: dbUser,
  SPRING_PROFILES_ACTIVE: 'dev',
  CORS_ALLOWED_ORIGINS: 'http://127.0.0.1:4173,http://localhost:4173,http://127.0.0.1:5174', // v1.1.1: 5174 = alvo dev dos E2E
  JWT_SECRET: process.env.JWT_SECRET || randomBytes(48).toString('base64'),
}

console.log(`[e2e-backend] API E2E em http://127.0.0.1:${E2E_PORT} (banco ${E2E_DB})`)
const windows = process.platform === 'win32'
// Caminho absoluto (entre aspas: a pasta pode ter espaços); o cmd nem sempre procura .cmd na pasta atual.
const wrapper = join(root, 'backend', windows ? 'mvnw.cmd' : 'mvnw')
const child = spawn(windows ? `"${wrapper}"` : wrapper, ['-q', 'spring-boot:run'], {
  cwd: join(root, 'backend'), env, stdio: 'inherit', shell: windows,
})
const stop = () => { if (!child.killed) child.kill() }
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
child.on('exit', code => process.exit(code ?? 0))
