# STEP-24 — Execução dos Testes Funcionais

**Projeto:** StepUp  
**Sprint:** Sprint 03 — Qualidade  
**Responsável:** Victor Hugo Fedatto  
**Objetivo:** executar todos os casos **Must Have** e registrar `PASS`, `FAIL` ou `BLOCKED`, com evidências associadas.

## 1. Ambiente de teste

| Item | Valor |
|---|---|
| Data | _preencher_ |
| Front-end | _commit/branch_ |
| Back-end | _commit/branch_ |
| Banco | PostgreSQL |
| Navegador | _preencher_ |
| Sistema operacional | _preencher_ |
| Executor | Victor Hugo Fedatto / equipe |

## 2. Matriz de execução

### Autenticação

| ID | Teste | Caminho | Status | Evidência |
|---|---|---|---|---|
| TC-AUTH-001 | Login + credenciais válidas + acesso autorizado | Feliz | `PENDING` | — |
| TC-AUTH-002 | Login + senha inválida + acesso negado com feedback | Triste | `PENDING` | — |
| TC-AUTH-003 | Login + e-mail inexistente + acesso negado com feedback | Triste | `PENDING` | — |
| TC-AUTH-004 | Login + campos vazios + validação apresentada | Triste | `PENDING` | — |
| TC-AUTH-005 | Rota protegida + sem sessão + redirecionamento ao login | Triste | `PENDING` | — |

### Alunos

| ID | Teste | Caminho | Status | Evidência |
|---|---|---|---|---|
| TC-STU-001 | Cadastro de aluno + dados válidos + aluno aparece na lista | Feliz | `PENDING` | — |
| TC-STU-002 | Cadastro de aluno + campo obrigatório ausente + feedback de validação | Triste | `PENDING` | — |
| TC-STU-003 | Edição de aluno + dados válidos + alteração refletida na lista | Feliz | `PENDING` | — |
| TC-STU-004 | Exclusão/desativação de aluno + registro válido + lista atualizada | Feliz | `PENDING` | — |
| TC-STU-005 | Consulta/edição + id inexistente + erro tratado | Triste | `PENDING` | — |

### Exercícios

| ID | Teste | Caminho | Status | Evidência |
|---|---|---|---|---|
| TC-EXE-001 | Cadastro de exercício + dados válidos + exercício disponível | Feliz | `PENDING` | — |
| TC-EXE-002 | Cadastro de exercício + campo obrigatório ausente + operação rejeitada | Triste | `PENDING` | — |
| TC-EXE-003 | Edição de exercício + dados válidos + alteração persistida | Feliz | `PENDING` | — |
| TC-EXE-004 | Exclusão/desativação de exercício + registro válido + biblioteca atualizada | Feliz | `PENDING` | — |

### Treinos

| ID | Teste | Caminho | Status | Evidência |
|---|---|---|---|---|
| TC-WRK-001 | Criação de treino + aluno/exercícios válidos + treino persistido | Feliz | `PENDING` | — |
| TC-WRK-002 | Criação de treino + sem exercícios + operação rejeitada | Triste | `PENDING` | — |
| TC-WRK-003 | Criação de treino + referência inválida + erro tratado | Triste | `PENDING` | — |
| TC-WRK-004 | Atribuição de treino + aluno válido + treino disponível ao aluno correto | Feliz | `PENDING` | — |
| TC-WRK-005 | Visualização + aluno autenticado + somente seus próprios treinos são exibidos | Feliz | `PENDING` | — |

### Conclusão e acompanhamento

| ID | Teste | Caminho | Status | Evidência |
|---|---|---|---|---|
| TC-CMP-001 | Conclusão de treino + treino válido + conclusão registrada | Feliz | `PENDING` | — |
| TC-CMP-002 | Conclusão de treino + recarregar página + conclusão permanece | Feliz | `PENDING` | — |
| TC-CMP-003 | Conclusão repetida + mesma operação + ausência de duplicação acidental | Triste | `PENDING` | — |
| TC-CMP-004 | Acompanhamento + Personal correto + conclusão visível no aluno | Feliz | `PENDING` | — |

## 3. Fluxo de aceitação ponta a ponta

| ID | Teste | Status | Evidência |
|---|---|---|---|
| TC-E2E-001 | Personal login → aluno → exercício → treino → Student login → conclusão → Personal acompanhamento | `PENDING` | — |

## 4. Defeitos identificados durante a execução

| Bug | Caso de teste | Descrição | Severidade | Status |
|---|---|---|---|---|
| — | — | Nenhum registrado ainda | — | — |

## 5. Resumo da execução

| Métrica | Total |
|---|---:|
| Casos planejados | 23 |
| PASS | _preencher_ |
| FAIL | _preencher_ |
| BLOCKED | _preencher_ |
| Bugs críticos | _preencher_ |
| Bugs altos | _preencher_ |
| Bugs médios | _preencher_ |
| Bugs baixos | _preencher_ |

## 6. Critério para concluir o STEP-24

- [ ] Todos os casos Must Have executados.
- [ ] Todos possuem status final.
- [ ] Falhas relevantes possuem bug associado.
- [ ] Evidências mínimas foram registradas.
- [ ] Casos bloqueados possuem justificativa.
- [ ] Nenhum cenário crítico ficou sem execução.

**Resultado final do STEP-24:** _A executar_
