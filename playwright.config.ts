import { existsSync } from 'node:fs'
import { defineConfig, devices } from '@playwright/test'
import { e2eApiUrl } from './e2e/support/env'

const installedChrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH ?? (existsSync(installedChrome) ? installedChrome : undefined)

/**
 * Dois alvos, SEMPRE contra a API ISOLADA dos E2E (8081, banco `stepup_e2e`, scripts/e2e-backend.mjs):
 *  - preview (padrão, `npm run test:e2e`): build de produção (dist-e2e) servido por `vite preview` em 4173.
 *  - dev (`npm run test:e2e:dev` ou E2E_TARGET=dev): servidor de desenvolvimento com HMR em 5174, no modo
 *    `e2e` (VITE_API_URL do .env.e2e = 8081).
 * v1.1.1: o alvo dev usava a API 8080 (banco da DEMONSTRAÇÃO) e reaproveitava o Vite do desenvolvedor em 5173
 * (que também fala com a 8080). Era assim que "Aluno E2E <carimbo>" aparecia na apresentação. Agora a porta do
 * front é própria (5174, --strictPort) e apontar a API para a 8080 é recusado (e2e/support/env.ts).
 * Servidores já rodando NAS PORTAS DOS E2E são reaproveitados.
 */
const target = process.env.E2E_TARGET ?? (process.env.npm_lifecycle_event === 'test:e2e:dev' ? 'dev' : 'preview')
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? (target === 'dev' ? 'http://127.0.0.1:5174' : 'http://127.0.0.1:4173')
// v1.1.2: 3000 = frontend do Docker (proxy para a API e o banco da demonstração). Também recusado.
if (['5173', '3000'].includes(new URL(baseURL).port)) {
  throw new Error('E2E recusado: 5173 (Vite de desenvolvimento) e 3000 (Docker) usam o banco da demonstração. Use os alvos preview (4173) ou dev (5174).')
}
const apiUrl = e2eApiUrl()

const isolatedBackend = {
  // Tempo de SUBIDA do servidor (Maven + Flyway), não dos testes.
  command: 'node scripts/e2e-backend.mjs',
  url: `${apiUrl}/actuator/health`,
  reuseExistingServer: true,
  timeout: 240_000,
  stdout: 'ignore' as const,
  stderr: 'pipe' as const,
}

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  // v0.1.9: um worker. Todos os testes usam a MESMA API/banco local; com 3 arquivos, 3 navegadores frios em
  // paralelo saturavam a máquina e estouravam esperas na primeira tela (a API aquecida responde em ~20 ms).
  // Serializar é mais estável que aumentar timeouts.
  workers: 1,
  reporter: 'list',
  use: {
    baseURL,
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: target === 'dev'
    ? [
        isolatedBackend,
        {
          command: 'npm.cmd run dev -- --mode e2e --host 127.0.0.1 --port 5174 --strictPort',
          url: 'http://127.0.0.1:5174',
          reuseExistingServer: true,
          timeout: 120_000,
        },
      ]
    : [
        isolatedBackend,
        {
          command: 'node scripts/e2e-preview.mjs',
          url: 'http://127.0.0.1:4173',
          reuseExistingServer: true,
          timeout: 60_000,
        },
      ],
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
