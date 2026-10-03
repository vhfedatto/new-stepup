# STEP-18 — Teste de integração do fluxo principal

**Projeto:** StepUp  
**Sprint:** Sprint 02 — Core  
**Objetivo:** validar o fluxo completo **Front → API → Banco** antes do fechamento do MVP.

## 1. Resultado da análise da estrutura atual

O repositório não possui Playwright, Cypress ou outro framework E2E instalado/configurado. Também não há script E2E no `package.json`.

O fluxo do Step 18 não está disponível de ponta a ponta na implementação atual:

- Front: login de Personal mockado em `src/services/auth.ts`, proteção de rotas por `localStorage` e CRUD de alunos.
- API: Spring Boot com migrations/seed de usuários e CRUD de alunos; em `dev`, a API identifica o Personal pelo header `X-Personal-Id`.
- Banco: H2 em memória no profile `dev`, com tabelas `users` e `students`.
- Ausentes no front e no backend: login real de Personal/Student, exercícios, treinos, atribuição, visualização de treino pelo Student, conclusão e acompanhamento da conclusão.

Não foi criado framework E2E, fixture ou feature de domínio, pois isso excederia o escopo deste Step e alteraria a lógica existente.

## 2. Pré-condições para execução futura

- Implementar os domínios e rotas de exercício, treino, atribuição e conclusão.
- Disponibilizar autenticação real para os perfis `PERSONAL` e `STUDENT`.
- Definir seed/credenciais de teste para os dois perfis.
- Adicionar Playwright ou outro runner E2E ao projeto, quando o fluxo estiver disponível.
- Executar front e API com banco persistente ou banco de teste controlado.

## 3. Caso principal — caminho feliz

### TC-INT-001 — Fluxo completo + persistência

**Status:** `BLOCKED` — não executado; o fluxo ainda não existe integralmente no produto.

Passos planejados:

1. Personal realiza login.
2. Personal cadastra ou seleciona um aluno.
3. Personal cadastra um exercício.
4. Personal cria um treino.
5. Personal atribui o treino ao aluno.
6. Student realiza login.
7. Student visualiza o treino atribuído.
8. Student conclui o treino.
9. Personal consulta a conclusão.

**Resultado esperado:** os dados atravessam Front → API → Banco, permanecem vinculados ao aluno correto e a conclusão é recuperada pelo Personal.

## 4. Cenários críticos planejados

| ID | Cenário | Status | Motivo |
|---|---|---|---|
| TC-INT-002 | Login inválido | `BLOCKED` | Não existe autenticação real nem teste E2E configurado. |
| TC-INT-003 | Rota privada sem sessão | `NÃO EXECUTADO` | A proteção atual existe no front, mas não há runner E2E instalado. |
| TC-INT-004 | Student tenta acessar dados de outro aluno | `BLOCKED` | Não existem Student login, treinos ou regra/endpoint de isolamento. |

Os cenários de validação de cadastro de aluno e referências inválidas pertencem aos testes de domínio já existentes ou aos Steps de funcionalidade; não foram duplicados aqui.

## 5. Validações executadas nesta finalização

| Comando | Resultado real |
|---|---|
| `npm.cmd run build` | **PASS** — Vite build concluído; 4.600 módulos transformados. |
| `mvn test` em `backend/` | **PASS** — 14 testes, 0 falhas, 0 erros, 0 skips. |
| Teste E2E do fluxo principal | **NÃO EXECUTADO** — não há framework/dependência E2E e o fluxo está incompleto. |

O primeiro `npm run build` via PowerShell foi bloqueado pela política de execução de `npm.ps1`; a mesma validação foi executada com `npm.cmd` e passou. O primeiro `mvn test` foi bloqueado pela rede do sandbox; a repetição com acesso necessário às dependências passou.

## 6. Bloqueios e conclusão

**Bloqueio principal:** o Step 18 não pode ser concluído como integração Front → API → Banco sem implementar funcionalidades ausentes, o que não foi feito por restrição explícita de escopo.

**Resultado final do STEP-18:** `BLOCKED`

O build do front e os testes unitários/controller existentes do backend estão verdes. O happy path e os cenários E2E não devem ser marcados como `PASS` até que as pré-condições acima sejam atendidas e o teste seja efetivamente executado.
