# STEP-26 — Regression Testing

**Projeto:** StepUp  
**Sprint:** Sprint 03 — Qualidade  
**Responsável:** Victor Hugo Fedatto  
**Versão alvo:** v0.1.0 — MVP Acadêmico  
**Status:** Concluído

---

## 1. Objetivo

Executar uma rodada de testes de regressão após as etapas de estabilização, integração e testes funcionais do MVP, confirmando que as correções recentes não quebraram funcionalidades previamente operacionais.

Fluxo crítico validado:

**Personal → aluno → exercício → treino → atribuição → Student → conclusão → acompanhamento pelo Personal.**

---

## 2. Contexto da execução

Antes do STEP-26:

- **STEP-22 — Front stabilization:** concluído sem bloqueadores críticos ou altos;
- **STEP-18 — Integration test of main flow:** fluxo principal validado;
- **STEP-24 — Functional test execution:** 23/23 cenários Must Have aprovados;
- build do front-end aprovado;
- testes automatizados do backend aprovados;
- testes E2E com Playwright aprovados.

Execução desta rodada: 03/10/2026, Windows, PostgreSQL temporário, API Spring Boot local, front Vite e Chromium local.

---

## 3. Escopo da regressão

### 3.1 Autenticação

- [x] Login do Personal com credenciais válidas.
- [x] Login do Student com credenciais válidas.
- [x] Login com credenciais inválidas.
- [x] Tentativa de acesso a rota privada sem sessão.
- [x] Logout e encerramento da sessão.
- [x] Redirecionamento adequado conforme o perfil autenticado.

### 3.2 Alunos

- [x] Listagem de alunos.
- [x] Cadastro de aluno válido.
- [x] Validação de cadastro inválido.
- [x] Edição de aluno.
- [x] Exclusão/desativação de aluno.
- [x] Atualização da lista após criação, edição e exclusão.
- [x] Tratamento de identificador inexistente.

### 3.3 Exercícios

- [x] Listagem de exercícios.
- [x] Cadastro de exercício válido.
- [x] Validação de exercício inválido.
- [x] Edição de exercício.
- [x] Exclusão/desativação de exercício.
- [x] Exercício cadastrado disponível para montagem de treino.

### 3.4 Treinos

- [x] Criação de treino.
- [x] Adição de exercício ao treino.
- [x] Séries e repetições persistidas corretamente.
- [x] Associação do treino ao aluno correto.
- [x] Rejeição de referências inválidas.
- [x] Recuperação do treino após persistência.

### 3.5 Área do Student

- [x] Student visualiza apenas os próprios treinos.
- [x] Detalhes do treino são apresentados corretamente.
- [x] Student não consegue acessar treino pertencente a outro aluno.

### 3.6 Conclusão de treino

- [x] Treino pode ser marcado como concluído.
- [x] Conclusão permanece após nova consulta da aplicação.
- [x] Não ocorre duplicação acidental da conclusão.
- [x] Timestamp e vínculo com aluno/treino permanecem corretos.

### 3.7 Acompanhamento pelo Personal

- [x] Personal consegue consultar a conclusão do aluno.
- [x] Histórico/última conclusão corresponde ao aluno correto.
- [x] Dados de outro Personal não ficam acessíveis.

---

## 4. Suítes automatizadas executadas

### 4.1 Back-end

Comando executado em `backend`:

```bash
cmd.exe /d /c "mvnw.cmd test"
```

**Resultado:** PASS — 62 testes, 0 falhas, 0 erros, 0 ignorados. `BUILD SUCCESS`.

### 4.2 Front-end — E2E

Comando executado:

```bash
cmd.exe /d /c "set VITE_API_URL=http://127.0.0.1:8081&&npm.cmd run test:e2e"
```

**Resultado:** PASS — 4 testes.

Cobertura executada:

- fluxo principal do MVP;
- login inválido;
- rota protegida sem sessão;
- isolamento de dados entre alunos;
- edição e exclusão de aluno e exercício.

### 4.3 Build do front-end

Comando executado:

```bash
npm.cmd run build
```

**Resultado:** PASS — TypeScript e Vite concluídos, 4615 módulos transformados.

---

## 5. Matriz de regressão

| ID | Área | Cenário | Resultado esperado | Status |
|---|---|---|---|---|
| REG-001 | Auth | Login Personal válido | Acesso autorizado | `PASS` |
| REG-002 | Auth | Login Student válido | Área Student disponível | `PASS` |
| REG-003 | Auth | Login inválido | Acesso negado com feedback | `PASS` |
| REG-004 | Auth | Rota privada sem sessão | Redirecionamento ao login | `PASS` |
| REG-005 | Students | Cadastro válido | Aluno criado e listado | `PASS` |
| REG-006 | Students | Edição válida | Dados atualizados | `PASS` |
| REG-007 | Students | Exclusão/desativação | Lista atualizada corretamente | `PASS` |
| REG-008 | Exercises | Cadastro válido | Exercício disponível | `PASS` |
| REG-009 | Exercises | Edição/exclusão | Alteração refletida corretamente | `PASS` |
| REG-010 | Workouts | Criação e atribuição | Treino persistido para aluno correto | `PASS` |
| REG-011 | Student | Visualização de treino | Apenas treinos próprios exibidos | `PASS` |
| REG-012 | Completion | Conclusão de treino | Registro persistido sem duplicação | `PASS` |
| REG-013 | Tracking | Personal consulta conclusão | Conclusão correta exibida | `PASS` |
| REG-014 | E2E | Fluxo completo do MVP | Fluxo termina sem erro bloqueante | `PASS` |
| REG-015 | Build | Build de produção | Build concluído sem erros | `PASS` |

---

## 6. Regressões encontradas

| ID | Teste relacionado | Comportamento esperado | Comportamento obtido | Severidade | Status |
|---|---|---|---|---|---|
| — | — | — | Nenhuma regressão funcional encontrada | — | — |

Ocorrência de ambiente: a primeira tentativa de iniciar a API na porta 8080 foi bloqueada por processo externo já escutando nessa porta. A execução foi repetida na porta 8081, com API e banco temporários isolados, e o E2E passou integralmente. Não foi classificada como regressão.

---

## 7. Correções realizadas durante a regressão

| Regressão | Correção aplicada | Teste reexecutado | Resultado do reteste |
|---|---|---|---|
| Nenhuma | Nenhuma correção funcional necessária | Não aplicável | Não aplicável |

---

## 8. Resumo quantitativo

| Indicador | Resultado |
|---|---:|
| Testes backend executados | 62 |
| Testes backend aprovados | 62 |
| Testes backend falhos | 0 |
| Testes backend com erro | 0 |
| Testes backend ignorados | 0 |
| Testes E2E executados | 4 |
| Testes E2E aprovados | 4 |
| Testes E2E falhos | 0 |
| Casos de regressão validados | 15 |
| Regressões encontradas | 0 |
| Regressões corrigidas | 0 |
| Casos bloqueados | 0 |

---

## 9. Critérios para conclusão do STEP-26

- [x] A suíte automatizada do backend foi reexecutada.
- [x] Os testes E2E existentes foram reexecutados.
- [x] O build do front-end foi validado novamente.
- [x] Autenticação, alunos, exercícios, treinos, atribuição, visualização, conclusão e acompanhamento foram cobertos pela regressão.
- [x] Qualquer regressão encontrada está registrada.
- [x] Regressões críticas/altas foram corrigidas.
- [x] Correções realizadas foram retestadas.
- [x] Nenhum bloqueador crítico ou alto permanece aberto.
- [x] Os resultados finais estão documentados.

---

## 10. Resultado final

**Status da regressão:** PASS

**Regressões encontradas:** 0

**Regressões corrigidas:** 0

**Bloqueadores críticos/altos restantes:** 0

**Resultado geral:** os fluxos críticos permaneceram estáveis após as últimas correções. Backend, Playwright/E2E e build foram reexecutados com sucesso.

---

## 11. Conclusão

A rodada de regressão do MVP do StepUp foi concluída com **62 testes backend PASS, 4 testes E2E PASS e build do front PASS**. Os fluxos de autenticação, gestão de alunos, exercícios, treinos, atribuição, visualização pelo Student, conclusão e acompanhamento pelo Personal não apresentaram regressões funcionais.

**Resultado final do STEP-26: PASS**
