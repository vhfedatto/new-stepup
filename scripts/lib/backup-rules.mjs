// v0.1.2 — regras puras do backup operacional (sem banco, sem Docker). Testadas em scripts/test/backup-rules.test.mjs.

/** Bancos que NUNCA recebem restauração por este script. */
export const PROTECTED_DATABASES = ['stepup', 'stepup_e2e', 'postgres', 'template0', 'template1']
/** Restauração só em banco novo e isolado, com este prefixo. */
export const RESTORE_PREFIX = 'stepup_restore_'

/** Nome de banco seguro para usar em SQL sem aspas: minúsculas, dígitos e _, começando por letra. */
export function isSafeDbName(name) {
  return typeof name === 'string' && /^[a-z][a-z0-9_]{0,62}$/.test(name)
}

/**
 * Valida o banco de destino de uma restauração. Devolve a mensagem de recusa ou null se puder.
 * O banco principal informado (mainDb) também é recusado, mesmo que tenha outro nome.
 */
export function restoreTargetProblem(target, { mainDb = 'stepup', existing = [] } = {}) {
  if (!target) return 'Informe o banco de destino com --target stepup_restore_<nome>.'
  if (!isSafeDbName(target)) return `Nome de banco inválido: "${target}". Use minúsculas, dígitos e _.`
  if (PROTECTED_DATABASES.includes(target) || target === mainDb) return `Recusado: "${target}" é um banco protegido. A restauração nunca sobrescreve o banco principal.`
  if (!target.startsWith(RESTORE_PREFIX)) return `Recusado: o destino precisa começar com "${RESTORE_PREFIX}" (banco isolado de verificação).`
  if (target.length <= RESTORE_PREFIX.length) return `Complete o nome: ${RESTORE_PREFIX}<nome>.`
  if (existing.includes(target)) return `Recusado: o banco "${target}" já existe. Escolha outro nome (a restauração só cria banco novo).`
  return null
}

/** Diferenças de contagem por tabela entre dois retratos { tabela: linhas }. */
export function countDiff(expected, actual) {
  const tables = [...new Set([...Object.keys(expected ?? {}), ...Object.keys(actual ?? {})])].sort()
  return tables
    .filter(table => (expected?.[table] ?? null) !== (actual?.[table] ?? null))
    .map(table => ({ table, expected: expected?.[table] ?? null, actual: actual?.[table] ?? null }))
}

/** Carimbo de pasta: 20261207-153012 (UTC). */
export function backupStamp(date = new Date()) {
  return date.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)
}

/**
 * Confere o manifesto de um backup antes de usá-lo. Devolve a lista de problemas (vazia = ok).
 * `actualSha` é o SHA-256 do arquivo no disco, calculado por quem chama.
 */
export function manifestProblems(manifest, actualSha) {
  const problems = []
  if (!manifest || typeof manifest !== 'object') return ['manifest.json ausente ou ilegível']
  if (manifest.format !== 'stepup-backup') problems.push('manifesto não é de um backup StepUp')
  if (!manifest.file) problems.push('manifesto sem nome de arquivo')
  if (!/^[0-9a-f]{64}$/.test(manifest.sha256 ?? '')) problems.push('manifesto sem SHA-256 válido')
  else if (actualSha && actualSha !== manifest.sha256) problems.push('SHA-256 não confere: o arquivo foi alterado ou corrompido')
  if (!manifest.counts || typeof manifest.counts !== 'object' || Object.keys(manifest.counts).length === 0) problems.push('manifesto sem contagens por tabela')
  if (!Number.isInteger(manifest.flyway)) problems.push('manifesto sem versão do Flyway')
  return problems
}

/** Argumentos "--chave valor" e flags "--flag". */
export function parseArgs(argv) {
  const positional = []
  const options = {}
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg.startsWith('--')) {
      const key = arg.slice(2)
      const next = argv[i + 1]
      if (next !== undefined && !next.startsWith('--')) { options[key] = next; i++ } else options[key] = true
    } else positional.push(arg)
  }
  return { positional, options }
}
