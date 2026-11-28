import { existsSync } from 'node:fs'
import { defineConfig, devices } from '@playwright/test'

const installedChrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH ?? (existsSync(installedChrome) ? installedChrome : undefined)

/**
 * Dois alvos (v0.1.8):
 *  - preview (padrão, `npm run test:e2e`): build de produção (dist-e2e, gerado pelo script antes do
 *    Playwright) servido por `vite preview` em 4173, contra a API ISOLADA em 8081 com o banco `stepup_e2e`
 *    (scripts/e2e-backend.mjs). Nada é gravado no banco da demonstração.
 *  - dev (`npm run test:e2e:dev` ou E2E_TARGET=dev): servidor de desenvolvimento em 5173 contra a API de
 *    desenvolvimento em 8080 (comportamento anterior, para depurar com HMR).
 * Servidores já rodando nas mesmas portas são reaproveitados.
 */
const target = process.env.E2E_TARGET ?? (process.env.npm_lifecycle_event === 'test:e2e:dev' ? 'dev' : 'preview')
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? (target === 'dev' ? 'http://127.0.0.1:5173' : 'http://127.0.0.1:4173')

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
    ? {
        command: 'npm.cmd run dev -- --host 127.0.0.1',
        url: 'http://127.0.0.1:5173',
        reuseExistingServer: true,
        timeout: 120_000,
      }
    : [
        {
          // Tempo de SUBIDA do servidor (Maven + Flyway), não dos testes.
          command: 'node scripts/e2e-backend.mjs',
          url: 'http://127.0.0.1:8081/actuator/health',
          reuseExistingServer: true,
          timeout: 240_000,
          stdout: 'ignore',
          stderr: 'pipe',
        },
        {
          command: 'node scripts/e2e-preview.mjs',
          url: 'http://127.0.0.1:4173',
          reuseExistingServer: true,
          timeout: 60_000,
        },
      ],
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
