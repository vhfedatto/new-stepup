# Relatório de QA — StepUp

**Responsável:** Leonardo Camilo
**Tasks:** STEP-09 e STEP-17
**Ambiente:** Local — IntelliJ, Spring Boot e PostgreSQL
**Data de execução:** 03/10/2026

## STEP-09 — Autenticação e alunos

| ID             | Teste                        | Esperado             | Obtido    | Status   |
| -------------- | ---------------------------- | -------------------- | --------- | -------- |
| AUTH-001       | Login válido                 | 200                  | 200       | APROVADO |
| AUTH-002       | Senha inválida               | 401                  | 401       | APROVADO |
| AUTH-003       | E-mail inexistente           | 401                  | 401       | APROVADO |
| AUTH-004       | Campos vazios                | Erro de autenticação | 401       | APROVADO |
| TC-STUDENT-001 | Criar aluno válido           | 201                  | 201       | APROVADO |
| TC-STUDENT-002 | Campos obrigatórios ausentes | 400                  | 400       | APROVADO |
| TC-STUDENT-003 | E-mail duplicado             | 409                  | 409       | APROVADO |
| TC-STUDENT-004 | Listar alunos                | 200                  | 200       | APROVADO |
| TC-STUDENT-005 | Consultar aluno existente    | 200                  | 200       | APROVADO |
| TC-STUDENT-006 | Consultar ID inexistente     | 404                  | 404       | APROVADO |
| TC-STUDENT-007 | Editar aluno                 | 200                  | 200       | APROVADO |
| TC-STUDENT-008 | Acesso por outro personal    | 404                  | 404       | APROVADO |
| TC-STUDENT-009 | Requisição sem token         | 401                  | 401       | APROVADO |
| TC-STUDENT-010 | Desativar aluno              | 204                  | 204 e 404 | APROVADO |

## STEP-17 — Exercícios e treinos

| ID     | Teste                       | Esperado | Obtido | Status   |
| ------ | --------------------------- | -------- | ------ | -------- |
| EX-001 | Criar exercício válido      | 201      | 201    | APROVADO |
| EX-002 | Nome ausente                | 400      | 400    | APROVADO |
| EX-003 | Nome acima do limite        | 400      | 400    | APROVADO |
| EX-004 | Campos opcionais ausentes   | 201      | 201    | APROVADO |
| EX-005 | Listar exercícios           | 200      | 200    | APROVADO |
| EX-006 | Consultar exercício         | 200      | 200    | APROVADO |
| EX-007 | ID de exercício inexistente | 404      | 404    | APROVADO |
| EX-008 | Editar exercício            | 200      | 200    | APROVADO |
| EX-009 | Desativar exercício         | 204      | 204    | APROVADO |
| WO-001 | Criar treino válido         | 201      | 201    | APROVADO |
| WO-002 | Nome ausente                | 400      | 400    | APROVADO |
| WO-003 | Séries inválidas            | 400      | 400    | APROVADO |
| WO-004 | Repetições inválidas        | 400      | 400    | APROVADO |
| WO-005 | Aluno inexistente           | 404      | 404    | APROVADO |
| WO-006 | Exercício inexistente       | 404      | 404    | APROVADO |
| WO-007 | Consultar treino            | 200      | 200    | APROVADO |
| WO-008 | Listar treinos              | 200      | 200    | APROVADO |
| WO-009 | Desativar treino            | 204      | 204    | APROVADO |

## Defeitos encontrados

Para cada falha, registrar:

* **Caso de teste:**
* **Passos para reproduzir:**
* **Resultado esperado:**
* **Resultado obtido:**
* **Evidência:** nome do print ou arquivo
* **Observações:**

## Conclusão

**Total executado:** Todos
**Aprovados:** Todos
**Falharam:** 0
**Bloqueados:** 0

**Resumo:** Todos os casos planejados para as duas tasks foram executados manualmente, e os resultados observados corresponderam aos resultados esperados. Não foram identificadas falhas funcionais nos cenários testados.
