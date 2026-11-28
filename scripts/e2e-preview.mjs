#!/usr/bin/env node
/**
 * Serve o build de produção dos E2E (dist-e2e) com `vite preview` em 127.0.0.1:4173.
 * Não gera o build: `npm run test:e2e` roda `npm run build:e2e` antes do Playwright. Sem build, falha
 * explicando (em vez de servir uma versão velha ou o servidor de desenvolvimento).
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
if (!existsSync(join(root, 'dist-e2e', 'index.html'))) {
  console.error('\n[e2e-preview] build E2E ausente. Rode `npm run build:e2e` (ou `npm run test:e2e`, que já faz o build).\n')
  process.exit(1)
}

const windows = process.platform === 'win32'
const child = spawn(windows ? 'npx.cmd' : 'npx', ['vite', 'preview', '--mode', 'e2e', '--outDir', 'dist-e2e', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], {
  cwd: root, stdio: 'inherit', shell: windows,
})
const stop = () => { if (!child.killed) child.kill() }
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
child.on('exit', code => process.exit(code ?? 0))
