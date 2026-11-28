import { spawnSync } from 'node:child_process'

/** Configuração FIXA do banco E2E (não vem de argumento: não dá para apontar o reset para outro banco). */
export const E2E_DB = 'stepup_e2e'
export const E2E_PORT = 8081
/** Marca gravada no próprio banco quando o script o cria. Reset e backend E2E só aceitam banco com ela. */
export const E2E_MARKER = 'stepup-e2e-isolated: criado por scripts/e2e-backend.mjs; pode ser recriado pelos testes'

export const container = process.env.STEPUP_PG_CONTAINER || 'stepup-postgres'
export const dbUser = process.env.DB_USERNAME || 'stepup'

export function psql(database, sql) {
  const result = spawnSync('docker', ['exec', container, 'psql', '-v', 'ON_ERROR_STOP=1', '-U', dbUser, '-d', database, '-tAc', sql], { encoding: 'utf8' })
  if (result.error || result.status !== 0) {
    throw new Error(`psql falhou (${database}): ${result.stderr || result.error?.message}`)
  }
  return result.stdout
}

/** Recusa seguir se o banco E2E não tiver a marca (ex.: alguém criou um banco com o mesmo nome à mão). */
export function assertMarked() {
  const comment = psql('postgres', `SELECT shobj_description(oid, 'pg_database') FROM pg_database WHERE datname = '${E2E_DB}'`).trim()
  if (comment !== E2E_MARKER) {
    console.error(`\n[e2e] BLOQUEIO: o banco ${E2E_DB} existe mas não tem a marca de banco E2E. Nada foi alterado.\n`)
    process.exit(1)
  }
}
