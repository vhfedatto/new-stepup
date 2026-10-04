# STEP-18 — Teste de integração do fluxo principal

**Projeto:** StepUp  
**Objetivo:** validar o fluxo real **Front → API → Banco**.

## 1. Estrutura encontrada

- O front possui login, alunos, exercícios, criação de treinos, visão do Student, conclusão e acompanhamento do Personal.
- O backend Spring Boot possui os endpoints correspondentes, migrations Flyway V1–V7 e seed dev para Personal/Student.
- `@playwright/test` já estava declarado em `package.json` e `package-lock.json`, mas a instalação local estava incompleta. A dependência foi restaurada; nenhuma dependência nova foi adicionada.
- Já existiam testes de integração backend em `backend/src/test`; o teste E2E não duplicou esses cenários.

## 2. Implementação do Step

Arquivos adicionados/alterados:

- `playwright.config.ts`: configuração mínima, um projeto Chromium, servidor Vite automático e suporte opcional ao Chrome local via `PLAYWRIGHT_EXECUTABLE_PATH`.
- `e2e/main-flow.spec.ts`: um spec com três casos, usando dados únicos por execução.
- `package.json`: script `test:e2e`.

Credenciais seed usadas:

- Personal: `personal@stepup.dev` / `stepup123`
- Student seed para isolamento: `aluno@stepup.dev` / `stepup123`

Pré-condições: API em `http://127.0.0.1:8080`, front em `http://127.0.0.1:5173` e banco PostgreSQL com profile `dev`/seed ativo.

## 3. Casos executados

### TC-INT-001 — Happy path Front → API → Banco

**Status:** `PASS`

1. Personal faz login.
2. Personal cadastra um aluno com credenciais únicas.
3. Personal cadastra um exercício.
4. Personal cria um treino e seleciona explicitamente o exercício criado.
5. Treino é atribuído ao aluno.
6. Student faz login e visualiza o treino.
7. Student conclui o treino.
8. Personal consulta o detalhe e confirma uma conclusão persistida.

### TC-INT-002 — Login inválido

**Status:** `PASS` — permanece em `/login` e exibe alerta.

### TC-INT-003 — Rota privada sem sessão

**Status:** `PASS` — acesso a `/students` redireciona para `/login`.

### TC-INT-004 — Student acessa treino de outro aluno

**Status:** `PASS` — Student seed recebe a tela de registro não encontrado ao abrir o treino atribuído a outro aluno. Foi executado em contexto de navegador separado.

## 4. Comandos e resultados reais

| Comando | Resultado |
|---|---|
| `cmd.exe /d /c node_modules\\.bin\\playwright.cmd test` | **PASS — 3 testes, 0 falhas** |
| `cmd.exe /d /c npm run build` | **PASS — TypeScript e Vite concluídos** |
| `backend\\mvnw.cmd test` | **PASS — 62 testes, 0 falhas, 0 erros** |

O Chromium gerenciado pelo Playwright não estava instalado e o download expirou. A execução foi feita com o Chrome instalado localmente, detectado pela configuração. O backend foi executado contra PostgreSQL temporário isolado em outra porta; o banco existente na porta 5432 não foi alterado.

## 5. Bloqueios

Nenhum bloqueador crítico/alto para o fluxo validado. Para repetir em outra máquina, é necessário disponibilizar o backend, PostgreSQL/seed dev e um navegador compatível com Playwright ou definir `PLAYWRIGHT_EXECUTABLE_PATH`.

**Resultado final do STEP-18:** `CONCLUÍDO — fluxo principal e cenários críticos executados com sucesso`.
