# StepUp — Contrato da API para o frontend

Escrito para a equipe de frontend (STEPs 05, 11, 14, 15, 16, 20). Os payloads abaixo são os
praticados hoje pela API; exemplos reais com status HTTP estão em
[evidencias/2026-09-28-verificacao-manual-api.md](evidencias/2026-09-28-verificacao-manual-api.md).

## Base

- URL base: `VITE_API_URL` no front (dev: `http://localhost:8080`). CORS liberado para
  `CORS_ALLOWED_ORIGINS` (dev: `http://localhost:5173`).
- JSON em tudo (`Content-Type: application/json`). Outro content-type → **415**.
- Datas em ISO-8601 UTC (`2026-09-28T16:40:31.242031Z`); `birthDate` é `YYYY-MM-DD`.
- Contas de demonstração (profile `dev`, senha `stepup123`): `personal@stepup.dev`,
  `outro@stepup.dev` (PERSONAL) e `aluno@stepup.dev` (STUDENT, aluno do primeiro).
  **Ids variam por banco**: obtenha-os pela API, nunca fixe `1` no código.

## Autenticação

```http
POST /auth/login
{ "email": "personal@stepup.dev", "password": "stepup123" }
```
```json
200 { "token": "eyJ...", "tokenType": "Bearer", "expiresAt": "2026-09-29T00:40:30Z",
      "user": { "id": 1, "name": "Personal Demo", "email": "personal@stepup.dev", "role": "PERSONAL" } }
```
- Guarde `token` e envie em **todas** as outras chamadas: `Authorization: Bearer <token>`.
- `user.role` (`PERSONAL` | `STUDENT`) decide qual área mostrar.
- Credencial errada, e-mail inexistente ou conta desativada → **401** `"E-mail ou senha inválidos"`
  (mesma mensagem, de propósito). Campos vazios → **400** com `fieldErrors`.
- `GET /auth/me` → o mesmo objeto `user` (útil ao recarregar a página).
- Token ausente, inválido, expirado ou de usuário desativado → **401** em qualquer rota: volte ao login.
- Papel errado para a rota → **403** (ex.: aluno chamando `/students`).

### Cadastro público (v1.1.2)

```http
POST /auth/register
{ "name": "Ana Lima", "email": "ana@exemplo.com", "username": "ana.lima",
  "password": "senhaForte1", "passwordConfirmation": "senhaForte1", "accountType": "STUDENT" }
```
- **201** com o mesmo corpo do login (token + user); a conta já pode usar todas as rotas do seu papel.
- `accountType`: só `STUDENT` ou `PERSONAL`. Qualquer outro valor → **400**; um campo `role` no corpo é ignorado.
- Senha: 8–72 caracteres, com letras e números, guardada com BCrypt. Confirmação diferente → **400** `fieldErrors.passwordConfirmation`.
- E-mail ou username já usados → **409** com `fieldErrors.email` / `fieldErrors.username`. Username segue as regras do @ (formato, reservados).

## Formato de erro (todas as rotas)

```json
{ "timestamp": "...", "status": 400, "error": "Bad Request", "message": "Dados inválidos",
  "path": "/exercises", "fieldErrors": { "name": "Nome é obrigatório" } }
```
Mostre `fieldErrors[campo]` embaixo do campo; se vazio, mostre `message`.

| Status | Quando |
|---|---|
| 400 | validação (`fieldErrors`), JSON malformado, id não numérico, header obrigatório ausente |
| 401 | sem token / token inválido ou expirado / login inválido |
| 403 | papel errado para a rota |
| 404 | id inexistente **ou de outro dono** (a API não revela que existe) |
| 409 | e-mail já usado por outro usuário |
| 415 | `Content-Type` diferente de JSON |

## Personal (`role = PERSONAL`)

### Alunos (STEP-06; vínculos desde a v0.1.8)
`GET /students`, `GET /students/{id}`, `POST /students`, `PUT /students/{id}`, `DELETE /students/{id}` (desativa).
`POST` exige `name`, `email`, `password` (8–72, senha inicial do aluno); opcionais `phone`, `birthDate`, `notes`.

v0.1.8: cada item de `/students` é um **vínculo** personal ↔ conta de aluno (o `id` é o do vínculo).
- Resposta ganha `username`, `origin` (`CREATED` = conta criada por este personal; `LINKED` = conta existente,
  vinculada por convite), `canViewMeasurements`, `canEditMeasurements`.
- `POST` aceita opcionais `username` (3–30, `a-z 0-9 . _`, normalizado: sem `@`, minúsculo, sem acento; reservado → 400;
  em uso → 409; ausente → gerado a partir do nome), `goal`, `weightKg` (20–400), `heightCm` (50–260).
  As medidas viram o primeiro registro do histórico (autor: o personal). Vínculo `CREATED` nasce com ver/editar a ficha.
- `PUT` em vínculo `LINKED` → **403**: a conta é do aluno; o personal não altera nome, e-mail nem senha.
- `DELETE`: encerra o vínculo. O login só é desativado se a conta for `CREATED` por este personal e não houver outro vínculo ativo.
- **v0.1.10:** um vínculo encerrado que volta por convite aceito (`POST /me/link-requests/{id}/accept`) reativa o
  mesmo `id` e passa a ser `LINKED`, mesmo que tenha nascido `CREATED`: o personal não recupera a edição de nome,
  e-mail e senha (`PUT` → 403), e encerrar de novo não desativa o login. Permissões na ficha voltam desligadas.

### Vinculação por @username (v0.1.8)
| Método | Rota | Corpo | Sucesso |
|---|---|---|---|
| POST | `/link-requests` | `{ "username": "@ana.martins" }` | **201** convite `PENDING` (`{id, student:{name,username}, status, createdAt, respondedAt}`) |
| GET | `/link-requests` | — | 200, convites enviados (recentes) |
| POST | `/link-requests/{id}/cancel` | — | 200, `CANCELLED` (só `PENDING` do próprio personal; senão 409/404) |

Erros: username inexistente, de personal ou desativado → **404** com a mesma mensagem (não revela quais contas existem;
e-mail nunca é pesquisável). Já vinculado ou convite pendente para o mesmo aluno → **409**.

### Ficha e medidas do aluno (v0.1.8, pelo vínculo)
| Método | Rota | Permissão | Resposta |
|---|---|---|---|
| GET | `/students/{id}/profile` | vínculo ativo | `{canViewMeasurements, canEditMeasurements, profile}`; `profile = null` sem permissão de ver |
| PUT | `/students/{id}/profile` | editar | `{birthDate, goal}` (null limpa) → mesmo formato |
| GET | `/students/{id}/measurements` | ver (senão **403**) | histórico, mais recente primeiro, com autor |
| POST | `/students/{id}/measurements` | editar (senão **403**) | `{weightKg?, heightCm?, measuredAt?}` + header `Idempotency-Key` (UUID, obrigatório) → 201; repetição → 200 + `Idempotent-Replayed: true` |
| GET | `/students/{id}/evolution?range=30d\|90d\|all&tz=America/Sao_Paulo` | vínculo ativo | dashboard; `measurements = null` e `measurementsAccess = NONE` sem permissão de ver |
| GET | `/workouts/{id}/executions` | dono do treino | conclusões com detalhe por exercício (mais recentes primeiro) |

### Exercícios (STEP-10)
| Método | Rota | Corpo | Sucesso |
|---|---|---|---|
| GET | `/exercises` | — | 200 lista (ativos, por nome) |
| GET | `/exercises/{id}` | — | 200 |
| POST | `/exercises` | `{ "name": "Supino reto", "muscleGroup": "Peito", "description": "..." }` | 201 + `Location` |
| PUT | `/exercises/{id}` | igual ao POST | 200 |
| DELETE | `/exercises/{id}` | — | 204 (desativa) |

`name` obrigatório (≤ 120); `muscleGroup` ≤ 60 e `description` ≤ 1000, opcionais (vazio vira `null`).
Resposta: `{ "id", "name", "muscleGroup", "description", "createdAt" }`.
Exercício desativado some da biblioteca e não pode ir para treino novo, mas continua aparecendo nos treinos antigos.

### Treinos e atribuição (STEPs 13 e 15)
```http
POST /workouts
{ "studentId": 7, "name": "Treino A - Inferiores",
  "exercises": [ { "exerciseId": 3, "sets": 4, "repetitions": 10, "restSeconds": 90 },
                 { "exerciseId": 5, "sets": 3, "repetitions": 12 } ] }
```
- A **ordem do array é a ordem de execução** (`position` 1, 2, ...). `restSeconds` é opcional.
- `sets` 1–50, `repetitions` 1–500, `restSeconds` 0–3600, 1–50 exercícios, `name` obrigatório.
- `studentId` e cada `exerciseId` precisam ser **do personal logado e estar ativos**; senão, **404**
  e **nada é salvo** (treino e itens na mesma transação).
- 201 → detalhe:
```json
{ "id": 1, "name": "Treino A - Inferiores", "active": true, "studentId": 7, "studentName": "Aluno Demo",
  "createdAt": "...", "exercises": [
    { "position": 1, "exerciseId": 3, "name": "Agachamento livre", "muscleGroup": "Pernas",
      "sets": 4, "repetitions": 10, "restSeconds": 90 },
    { "position": 2, "exerciseId": 5, "name": "Supino reto", "muscleGroup": "Peito",
      "sets": 3, "repetitions": 12, "restSeconds": null } ] }
```

| Método | Rota | Resposta |
|---|---|---|
| GET | `/workouts/{id}` | detalhe (inclui arquivados, com `active: false`) |
| GET | `/students/{id}/workouts` | resumos dos treinos ativos do aluno; aluno de outro personal ou inexistente → 404 |
| GET | `/workouts` (opcional `?studentId=`, `?status=active` padrão \| `archived`) | resumos dos treinos ativos (padrão) ou arquivados do personal; outro `status` → 400 |
| PUT | `/workouts/{id}` | **v0.1.7** — edita; ver "Edição" abaixo. 200 → detalhe |
| POST | `/workouts/{id}/archive` | **v0.1.7** — 204; arquiva (idempotente) |
| POST | `/workouts/{id}/restore` | **v0.1.7** — 200 → detalhe; aluno desativado → 409 |
| DELETE | `/workouts/{id}/permanent` | **v0.1.7** — 204; exclusão física **só sem conclusões** (senão 409) |
| DELETE | `/workouts/{id}` | 204; **mesmo que `/archive`** (contrato original mantido por compatibilidade) |
| GET | `/workouts/{id}/sessions` | conclusões do treino, mais recentes primeiro: `[{ "id", "workoutId", "completedAt" }]` |

Todas as rotas acima: treino de outro personal → 404; token de aluno → 403; sem token → 401.

Resumo: `{ "id", "name", "active", "studentId", "studentName", "createdAt", "completionCount", "lastCompletedAt" }`
(sem exercícios; use o detalhe). `completionCount` = quantas vezes o aluno concluiu; `lastCompletedAt` = última
conclusão ou `null`. Serve para o acompanhamento do personal (STEP-21: "último treino concluído") e também
aparece em `GET /me/workouts` para o aluno.

**v0.1.9 (aditivo):** o resumo ganhou `inProgress`: `{ "startedAt", "doneCount", "total" }` quando há uma execução
iniciada e não finalizada do treino, ou `null`. Vale para `GET /workouts`, `GET /students/{id}/workouts` e
`GET /me/workouts` (mesmas regras de acesso). Calculado em lote (uma consulta para a lista). Clientes antigos podem
ignorar o campo. `GET /me/evolution` e `GET /students/{id}/evolution` passaram a devolver até 30 exercícios em
`exercises` (antes 8).

**v0.1.10 (correção):** a lista de treinos **ativos** do personal (`GET /workouts`, `GET /workouts?studentId=`) só
traz treinos de alunos com vínculo ativo. Antes, os treinos de um aluno removido continuavam na lista e nas contagens
do painel, embora o aluno já não os visse. Nada muda no banco: `GET /workouts/{id}` e `GET /workouts/{id}/sessions`
continuam respondendo (histórico), `GET /workouts?status=archived` continua listando os arquivados de qualquer
aluno (restaurar o de aluno removido → 409, como antes), e um revínculo traz os treinos de volta.
### Ciclo de vida do treino (v0.1.7)

- **Ativo** (`active: true`): o aluno vê e conclui.
- **Arquivado** (`active: false`): o aluno deixa de ver e de concluir (`/me/workouts` → some; detalhe → 404;
  conclusão → 404). O personal consulta o detalhe, as conclusões e lista em `GET /workouts?status=archived`.
  Reversível com `POST /workouts/{id}/restore` (exige aluno ativo). Não há migration: é o mesmo `active` de antes.
- **Excluído**: `DELETE /workouts/{id}/permanent` remove treino e itens **apenas se não houver nenhuma conclusão**.
  Com conclusões → **409** e nada muda (arquive). `workout_sessions` tem `ON DELETE RESTRICT` como segunda barreira.

### Edição (`PUT /workouts/{id}`, v0.1.7)
```http
PUT /workouts/12
{ "name": "Treino A - Inferiores",
  "exercises": [ { "exerciseId": 5, "sets": 4, "repetitions": 8, "restSeconds": 90 },
                 { "exerciseId": 3, "sets": 3, "repetitions": 12 } ] }
```
- Mesmas validações do POST (400 com `fieldErrors`). **Sem `studentId`**: o aluno do treino não muda.
- `exercises` substitui a lista inteira; a ordem do array é a nova ordem.
- Exercício novo precisa estar ativo e ser do personal (senão 404). Exercício que **já estava** no treino pode
  continuar mesmo desativado na biblioteca.
- **Treino com conclusão registrada:** só o `name` pode mudar; se os itens vierem diferentes dos atuais
  (exercício, ordem, séries, repetições ou descanso) → **409** e nada muda. Motivo: `workout_sessions` referencia
  o treino sem guardar a estrutura; mudar a estrutura mudaria o significado do histórico. Para outra estrutura,
  crie um treino novo (o front oferece "Criar cópia").
- Funciona em treino ativo ou arquivado.

## Aluno (`role = STUDENT`)

| Método | Rota | Resposta |
|---|---|---|
| GET | `/me/workouts` | resumos dos treinos ativos do aluno logado |
| GET | `/me/workouts/{id}` | detalhe (mesmo formato do personal). Treino de outro aluno/desativado → 404 |
| POST | `/me/workouts/{id}/sessions` | registra conclusão — ver contrato abaixo (mantido para compatibilidade; a tela usa a execução) |

O aluno nunca envia o próprio id: ele vem do token. Desde a v0.1.8 o aluno vê os treinos de **todos** os seus vínculos ativos.

### Execução por exercício (v0.1.8)
| Método | Rota | Corpo | Resposta |
|---|---|---|---|
| GET | `/me/workouts/{id}/execution` | — | 200 execução em andamento; **204** se não houver |
| POST | `/me/workouts/{id}/execution` | — | **201** inicia (fotografa a prescrição); **200** se já havia uma em andamento (retoma) |
| PUT | `/me/workouts/{id}/execution/exercises/{position}` | `{ "reps": [10, 10, 8], "note"?: "..." }` (1–50 séries, 1–500 reps, nota ≤ 300) | 200 execução atualizada |
| DELETE | `/me/workouts/{id}/execution/exercises/{position}` | — | 200, volta o exercício a pendente |
| POST | `/me/workouts/{id}/execution/finish` | header `Idempotency-Key` (obrigatório) | **201** conclusão (cria `workout_sessions`); 200 + `Idempotent-Replayed` na repetição; **409** se faltar exercício ou não houver execução |

Formato: `{id, workoutId, status: IN_PROGRESS|COMPLETED, startedAt, completedAt, sessionId, doneCount, total,
exercises: [{position, exerciseId, name, muscleGroup, prescribedSets, prescribedReps, prescribedRest, done, performedReps, note, completedAt}]}`.
Treino arquivado/de outro aluno → 404. Toda escrita trava a linha do treino (mesma trava da edição do personal).

### Ficha, vínculos e evolução do aluno (v0.1.8)
| Método | Rota | Resposta |
|---|---|---|
| GET/PUT | `/me/profile` | ficha (`{userId, name, username, birthDate, goal, updatedAt, updatedByName, current:{weightKg, weightMeasuredAt, heightCm, heightMeasuredAt}}`); PUT `{birthDate, goal}` |
| GET/POST | `/me/measurements` | histórico; POST com `Idempotency-Key` (igual ao do personal) |
| GET | `/me/link-requests` | convites pendentes recebidos (`{id, personal:{name,username}, createdAt}`) |
| POST | `/me/link-requests/{id}/accept` | 200, vínculo `LINKED` **sem** permissões na ficha |
| POST | `/me/link-requests/{id}/decline` | 204 |
| GET | `/me/links` | vínculos ativos com permissões e quem/quando alterou |
| PUT | `/me/links/{id}/permissions` | `{canViewMeasurements, canEditMeasurements}` (editar exige ver) |
| GET | `/me/evolution?range=&tz=` | dashboard do próprio aluno (todos os vínculos) |

### Conta e correção de medidas (v1.1.1)
| Método | Rota | Quem | Resposta |
|---|---|---|---|
| GET | `/account` | qualquer papel | `{id, name, email, username, role, createdAt, summary}`; `summary = {activeStudents, activeWorkouts}` só para PERSONAL (null para aluno) |
| PUT | `/account` | qualquer papel | `{name, username}` da PRÓPRIA conta (id vem do token). 400 username inválido/reservado, 409 em uso. E-mail e papel não mudam por aqui |
| POST | `/me/measurements` · `/students/{id}/measurements` | — | campos novos opcionais: `allowSameDay` (bool) e `timeZone` (IANA, padrão America/Sao_Paulo). Sem `allowSameDay`, se já houver observação VÁLIDA do mesmo tipo no mesmo dia: **409** `{..., code: "SAME_DAY_MEASUREMENT", existing: [medidas]}`. Reenvio com a mesma `Idempotency-Key` continua devolvendo a original (200) |
| PUT | `/me/measurements/{mid}` · `/students/{id}/measurements/{mid}` | titular · personal com permissão de edição | `{weightKg, heightCm}` substitui os valores (mesmo id e `measuredAt`); valor anterior em `revisions`. Mesmos valores = nada muda. 409 se descartada; 403 sem permissão; 404 medida de outro titular |
| POST | `/me/measurements/{mid}/discard` · `/students/{id}/measurements/{mid}/discard` | idem | marca como descartada (fica no histórico, sai do valor atual, dos gráficos e da regra de mesmo dia). Idempotente |

`MeasurementResponse` ganhou (compatível): `revisedAt, revisedByName, revisionCount, discarded, discardedAt, discardedByName, revisions[{action, previousWeightKg, previousHeightCm, newWeightKg, newHeightCm, source, revisedById, revisedByName, revisedAt}]`. Valor atual (`/me/profile`, `/students/{id}/profile`) e `measurements` da evolução usam só observações válidas.

## Contrato de conclusão sem duplicação (STEP-20 deve seguir)

```http
POST /me/workouts/{id}/sessions
Authorization: Bearer <token do aluno>
Idempotency-Key: 6f1c2b9e-8a41-4a8e-9d3c-0b6f5e2a7c11      ← obrigatório, UUID
```
Sem corpo. A hora da conclusão é a do servidor.

| Resposta | Significado | O que a tela faz |
|---|---|---|
| **201** + `{ "id", "workoutId", "completedAt" }` | conclusão registrada | confirmação de sucesso |
| **200** + header `Idempotent-Replayed: true` + **a conclusão original** | essa chave já foi usada neste treino | tratar como sucesso (mesma confirmação) |
| **400** | header ausente ou não é UUID | erro de programação: corrigir o front |
| **404** | treino inexistente, desativado ou de outro aluno | "Treino indisponível" |

Regras para o front:
1. Gere **um** UUID (`crypto.randomUUID()`) quando o aluno inicia a ação "Concluir treino".
2. **Reutilize o mesmo UUID** em qualquer repetição dessa ação: duplo clique, retry depois de timeout
   ou erro de rede, reenvio depois de recarregar a página. Guarde a chave pendente em
   `sessionStorage` (por treino) até receber 200/201.
3. Depois de 200/201, **descarte** a chave. Outra conclusão (outro dia/sessão) usa **UUID novo**.
   Reusar sempre o mesmo UUID faria todas as conclusões seguintes serem ignoradas.
4. Desabilite o botão enquanto a requisição estiver pendente (UX). A garantia de não duplicar, porém,
   é a chave: o banco tem `UNIQUE (workout_id, request_id)` e requisições simultâneas com a mesma
   chave resultam numa única conclusão.
5. O header `Idempotent-Replayed` é exposto via CORS e pode ser lido com `response.headers.get(...)`.

## Diferenças em relação aos "endpoints de referência" do plano

| Plano | API | Motivo |
|---|---|---|
| `POST /workouts/{id}/complete` | `POST /me/workouts/{id}/sessions` + `Idempotency-Key` | rota do aluno (identidade vem do token) e proteção contra duplicação (V7). Contrato mantido |
| `GET /students/{id}/workouts` | implementado como no plano | — |
| Acompanhamento do personal (S3-F02: "último treino concluído ou histórico mínimo") | `completionCount`/`lastCompletedAt` nos resumos (`GET /students/{id}/workouts`, `GET /workouts`) + histórico em `GET /workouts/{id}/sessions` | parte de API do STEP-21 pronta; a tela é do front |

## v1.2.0 / v0.1.1 — Anamnese e Nutrição

Novo papel `NUTRITIONIST` (mesmo `POST /auth/login`; `user.role` passa a ter três valores). Conta demo
(profile `dev`): `nutri@stepup.dev` / `stepup123`. Detalhes e regras em
`documentacao-steps/v1.2.0/v0.1.1_anamnesis_nutrition_foundation.md`.

### Aluno (`/me/**`, STUDENT)

| Método e rota | Uso |
|---|---|
| `GET /me/anamnesis` | Estado: `status` (`NOT_STARTED`·`IN_PROGRESS`·`COMPLETED`·`UPDATED`), `version` (null se não iniciada), `draft`, `current`, `revisionCount` |
| `POST /me/anamnesis` | Inicia (201) ou devolve a existente (200) |
| `PUT /me/anamnesis/draft` | `{ expectedVersion, step, answers }` substitui o rascunho |
| `DELETE /me/anamnesis/draft?expectedVersion=` | Descarta edições não concluídas |
| `POST /me/anamnesis/submit` | `{ expectedVersion, answers, acknowledged: true }` grava uma nova revisão |
| `GET /me/anamnesis/revisions` · `GET /me/anamnesis/revisions/{n}` | Histórico (mais recente primeiro) e uma revisão |
| `DELETE /me/anamnesis` | Exclusão a pedido do titular (204, idempotente) |
| `GET /me/nutrition/link-requests` · `POST …/{id}/accept` · `POST …/{id}/decline` | Convites de nutricionistas |
| `GET /me/nutrition/links` · `PUT /me/nutrition/links/{id}/permissions` · `POST /me/nutrition/links/{id}/revoke` | Vínculos, permissões e encerramento |

- `expectedVersion` diferente da versão atual → **409** com `code: "ANAMNESIS_VERSION_CONFLICT"`. O cliente recarrega e não sobrescreve.
- Para concluir, falta de `activity.level` ou `nutrition.mealsPerDay` → **400** com `fieldErrors` nessas chaves.
- `PUT /me/links/{id}/permissions` (vínculo de treino) aceita o bloco opcional `anamnesis: { activity, health, nutrition }`. Sem ele, os escopos da anamnese não mudam. `LinkView` ganha `anamnesis`.
- `GET /me/link-requests` continua só com convites de **treino**.

### Personal

- `GET /students/{id}/anamnesis` → `SharedAnamnesis`: revisão vigente filtrada pelos escopos do vínculo.

### Nutricionista (`/nutrition/**`, NUTRITIONIST)

| Método e rota | Uso |
|---|---|
| `GET/PUT /nutrition/profile` | `{ councilRegistration, about }`. `registrationVerified` é sempre `false` |
| `POST/GET /nutrition/link-requests` · `POST /nutrition/link-requests/{id}/cancel` | Mesmo contrato de `/link-requests` |
| `GET /nutrition/clients` · `GET /nutrition/clients/{id}` | Alunos vinculados. `profile` vem só com a permissão de medidas |
| `GET /nutrition/clients/{id}/anamnesis` | `SharedAnamnesis` |
| `POST /nutrition/clients/{id}/end` | Encerra o acompanhamento (204) |

O nutricionista recebe **403** em `/students/**`, `/workouts/**`, `/exercises/**`, `/link-requests/**` e `/me/**`. Um id de vínculo de outra pessoa → **404**.

## v1.2.0 / v0.1.2 — Treino independente

O aluno é o **titular** dos próprios treinos e do histórico; funciona sem nenhum vínculo. Regras, migration e
testes em `documentacao-steps/v1.2.0/v0.1.2_independent_training.md`. Tudo abaixo é compatível com os clientes
anteriores (campos novos opcionais; rotas antigas mantidas).

### Treinos e exercícios do aluno (`/me/**`, STUDENT)

| Método e rota | Uso |
|---|---|
| `GET /me/workouts?status=` | `active` (padrão: próprios + prescritos de vínculos ativos), `archived` (próprios arquivados), `former` (prescritos de vínculos encerrados) |
| `POST /me/workouts` | 201. `{name, description?, exercises:[{exerciseId, sets, repetitions, restSeconds?, load?, loadUnit?: "KG"\|"LB", notes?}]}`. Exercício precisa ser do catálogo ou do próprio aluno (senão **404**) |
| `PUT /me/workouts/{id}` | mesmo corpo; só treino independente do titular (prescrito → 403). Não altera execuções já feitas |
| `POST /me/workouts/{id}/duplicate` | 201, `{name?}`. Qualquer treino visível (inclusive de vínculo encerrado) vira treino **independente** |
| `POST /me/workouts/{id}/archive` · `/restore` | 200, idempotentes; só próprios |
| `DELETE /me/workouts/{id}` | 204 só sem nenhuma execução/conclusão; senão **409** (arquive) |
| `GET /me/exercises` | catálogo global (`source: "CATALOG"`) + próprios ativos (`"CUSTOM"`), com `equipment` |
| `POST /me/exercises` · `PUT /me/exercises/{id}` · `DELETE /me/exercises/{id}` | criar (201), renomear/editar, arquivar (204). O id nunca muda |

`WorkoutSummary`/`WorkoutDetail` ganharam: `origin` (`INDEPENDENT`\|`PRESCRIBED`), `authorName`,
`description`, `copiedFromWorkoutId`, `updatedAt` e, no detalhe do aluno, `access: {editable, executable, linkActive}`
(o resumo traz `linkActive`); itens ganharam `load`, `loadUnit`, `notes`, `equipment`, `source`, `exerciseActive`. `studentId`/`studentName` são `null` em treino independente.

### Execução por série

| Método e rota | Uso |
|---|---|
| `PUT /me/workouts/{id}/execution/exercises/{p}/sets/{n}` | salva/substitui a série `n` (1..50, sem buracos): `{reps, loadType?: "WEIGHT"\|"NONE", load?, unit?: "kg"\|"lb", rpe?, rir?}`. Com `load` sem `loadType` = `WEIGHT`; sem nada = carga **não informada** |
| `DELETE …/exercises/{p}/sets/{n}` | remove a última série salva (as anteriores não se renumeram) |
| `POST …/exercises/{p}/complete` | `{note?}` conclui o exercício com as séries salvas (**409** sem nenhuma) |
| `POST …/exercises/{p}/skip` | marca como pulado; `DELETE …/exercises/{p}` desfaz (volta a pendente) |
| `POST /me/workouts/{id}/execution/cancel` | descarta a sessão em andamento (fica registrada como cancelada; não conta como treino) |
| `PUT …/exercises/{p}` `{reps:[…], sets?:[…], note?}` | contrato antigo mantido; com `sets` registra cargas de uma vez |

Validação: reps 1–500; carga > 0, até 4 dígitos e 2 casas; `rpe` 1–10 em passos de 0,5; `rir` 0–10; erros por
campo em `fieldErrors` (`sets[i].load` etc.). Finalizar exige todos os exercícios feitos **ou pulados** e ao menos
um feito (409 caso contrário). A execução ganhou `workoutName`, `origin`, `cancelledAt`, `updatedAt`, `skippedCount`, `snapshotBackfilled` e,
por exercício, `skipped`, `equipment`, carga/observação prescritas e `sets:[{setNumber, plannedReps, reps, loadType, load, unit, loadKg, rpe, rir}]`.

### Histórico, correções e exportação

| Método e rota | Uso |
|---|---|
| `GET /me/history?from=&to=&exerciseId=&workoutId=&origin=&page=&size=&tz=` | página `{items, page, size, totalItems, totalPages, scope, filters:{exercises, workouts}}`; item com `detailed`, totais e `volumeKg` (null sem carga informada) |
| `GET /me/executions/{id}` | detalhe pelo **snapshot**: `{execution, totals, corrections[], authorName, otherProfessional}` |
| `POST /me/executions/{id}/corrections` | `{position, setNumber?, set?, note?, reason}`: corrige série ou observação de execução concluída; grava antes/depois/motivo/autor/data. 400 sem motivo |
| `POST /me/export` | `{password}` → JSON `stepup-export` v1 (anexo, `no-store`). Senha errada → **400** `fieldErrors.password` |

### Vínculos e permissões

- `PUT /me/links/{id}/permissions` aceita, opcionalmente, `training: {independentWorkouts, history, metrics}`
  (completo quando enviado) e `anamnesisHistory`. Ausentes = inalterados. `LinkView` ganhou `training` e `anamnesisHistory`.
- `POST /me/links/{id}/end` → 204: encerra o vínculo de treino pelo aluno (acesso revogado na hora, permissões zeradas,
  dados preservados). Um novo convite aceito começa sem nenhuma permissão.
- Vínculos existentes e novos começam com todas as permissões novas **desligadas**.

### Personal (conforme o que o aluno liberou)

| Método e rota | Uso |
|---|---|
| `GET /students/{id}/history` (mesmos filtros) · `GET /students/{id}/executions/{eid}` | sem `history`: só sessões dos treinos que ele prescreveu (`scope: "OWN_PRESCRIPTIONS"`); com: todas (`"ALL_SHARED"`) |
| `GET /students/{id}/independent-workouts` · `/{wid}` | `{shared:false}` sem permissão; com ela, treinos próprios do aluno **só leitura** |
| `GET /students/{id}/evolution` | ganhou `trainingScope`; métricas de todos os treinos só com `metrics` |
| `GET /students/{id}/anamnesis/revisions` | `{shared, revisions}` — versões anteriores filtradas pelos escopos, só com `anamnesisHistory` |

O personal nunca edita treino independente (as rotas `/workouts/**` dele filtram por `personal_id`: 404).
`GET /me/evolution` ganhou `trainingScope`, `summary.{trainingDays,totalSets,totalReps,weightedSets,volumeKg}`,
volume semanal/mensal e `maxLoad` por exercício (carga desconhecida nunca entra como zero).
