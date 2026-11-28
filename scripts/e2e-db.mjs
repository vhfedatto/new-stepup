#!/usr/bin/env node
/**
 * Manutenção MANUAL do banco E2E isolado (v0.1.8). Nunca roda sozinho (nem pelo Playwright).
 *
 *   node scripts/e2e-db.mjs status                       mostra se o banco E2E existe e se tem a marca
 *   node scripts/e2e-db.mjs reset --confirm stepup_e2e   apaga e recria SÓ o banco E2E (pare o backend E2E antes)
 *
 * Proteções (cumulativas, não só pelo nome):
 *  1. o nome do banco é uma constante do script (não aceita outro por argumento);
 *  2. exige --confirm com o nome exato;
 *  3. só apaga se o banco tiver a marca gravada quando o script E2E o criou (COMMENT ON DATABASE);
 *  4. recusa se houver conexões abertas (backend E2E ainda rodando).
 * O banco de desenvolvimento/demonstração (`stepup`) nunca é tocado.
 */
import { E2E_DB, E2E_MARKER, assertMarked, dbUser, psql } from './e2e-db-lib.mjs'

const [command, ...rest] = process.argv.slice(2)
const exists = () => psql('postgres', `SELECT 1 FROM pg_database WHERE datname = '${E2E_DB}'`).trim() === '1'

if (command === 'status') {
  if (!exists()) { console.log(`${E2E_DB}: não existe (é criado na primeira execução dos E2E).`); process.exit(0) }
  assertMarked()
  const users = psql(E2E_DB, 'SELECT count(*) FROM users').trim()
  console.log(`${E2E_DB}: existe, marcado como banco E2E, ${users} usuários.`)
} else if (command === 'reset') {
  const confirm = rest[rest.indexOf('--confirm') + 1]
  if (!rest.includes('--confirm') || confirm !== E2E_DB) {
    console.error(`Para recriar o banco E2E, rode: node scripts/e2e-db.mjs reset --confirm ${E2E_DB}`)
    process.exit(1)
  }
  if (!exists()) { console.log(`${E2E_DB} não existe; nada a fazer.`); process.exit(0) }
  assertMarked()
  const connections = Number(psql('postgres', `SELECT count(*) FROM pg_stat_activity WHERE datname = '${E2E_DB}'`).trim())
  if (connections > 0) {
    console.error(`${E2E_DB} tem ${connections} conexão(ões) abertas. Pare o backend E2E (porta 8081) e tente de novo.`)
    process.exit(1)
  }
  psql('postgres', `DROP DATABASE ${E2E_DB}`)
  psql('postgres', `CREATE DATABASE ${E2E_DB} OWNER ${dbUser}`)
  psql('postgres', `COMMENT ON DATABASE ${E2E_DB} IS '${E2E_MARKER}'`)
  console.log(`${E2E_DB} recriado vazio. As migrations e o seed rodam na próxima subida do backend E2E.`)
} else {
  console.log('Uso: node scripts/e2e-db.mjs status | reset --confirm ' + E2E_DB)
  process.exit(command ? 1 : 0)
}
