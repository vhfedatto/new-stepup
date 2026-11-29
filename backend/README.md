# backend-stepup

API do StepUp (Spring Boot 3.5 / Java 21 / PostgreSQL 17 / Flyway).

## Rodar localmente

Pré-requisitos: JDK 21+ e Docker. Maven não precisa estar instalado: use o wrapper
(`./mvnw` no Linux/macOS/Git Bash, `mvnw.cmd` no Windows), que baixa o Maven 3.9.15 na primeira execução.

> **v1.1.2:** o jeito principal de rodar é o StepUp inteiro no Docker (banco + API + front), a partir da
> raiz do projeto: `docker compose up -d --build`. Ver o [README da raiz](../README.md).
> Abaixo, a API fora do Docker (desenvolvimento do backend).

```bash
cd backend
cp .env.example .env            # ajuste POSTGRES_PASSWORD/DB_PASSWORD e JWT_SECRET
docker compose up -d db         # NA RAIZ do projeto: só o PostgreSQL (volume persistente backend_stepup-pgdata)
docker compose stop backend     # NA RAIZ, se o backend do Docker estiver rodando (ele ocupa a porta 8080)
./mvnw spring-boot:run          # lê o .env (inclusive SPRING_PROFILES_ACTIVE=dev → seed)
```

No IntelliJ: abra `backend/pom.xml` e rode `BackendStepupApplication` com *Working directory* =
pasta `backend` (é de lá que o `.env` é lido).

- API em `http://localhost:8080`; health em `GET /actuator/health`.
- Profile `dev` cria: `personal@stepup.dev`, `outro@stepup.dev` (PERSONAL) e `aluno@stepup.dev`
  (STUDENT, aluno do primeiro), todos com senha `stepup123`. O seed identifica as contas por e-mail;
  os **ids variam** por banco (consulte `GET /students`). Ao iniciar, o log deve mostrar
  `The following 1 profile is active: "dev"`.
- **Não** use `docker compose down -v` como rotina: apaga o volume do banco. Para limpar a demonstração há
  `node scripts/demo-data.mjs` (backup verificado antes; ver `documentacao-steps/v1.1.2_database_auth_docker.md`).
- Requisições prontas: `docs/students.http` e `docs/mvp-flow.http`.
- **Contrato da API para o frontend:** [docs/CONTRATO-API.md](docs/CONTRATO-API.md).
- Verificação manual do fluxo principal (status e respostas):
  [docs/evidencias/2026-09-28-verificacao-manual-api.md](docs/evidencias/2026-09-28-verificacao-manual-api.md).

### Variáveis de ambiente

| Variável | Uso | Padrão |
|---|---|---|
| `DB_URL` | JDBC do PostgreSQL | `jdbc:postgresql://localhost:5432/stepup` |
| `DB_USERNAME` / `DB_PASSWORD` | credenciais do banco | `stepup` / vazio |
| `JWT_SECRET` | chave HS256, **obrigatória**, ≥ 32 caracteres | — (não sobe sem) |
| `JWT_EXPIRATION` | validade do token | `8h` |
| `CORS_ALLOWED_ORIGINS` | origens do front | `http://localhost:5173` |
| `SPRING_PROFILES_ACTIVE` | `dev` aplica o seed de demonstração | nenhum |
| `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_PORT` | container do Compose | `stepup` / `stepup` / obrigatória / `5432` |

## Autenticação

`POST /auth/login` `{ "email", "password" }` → `{ token, tokenType: "Bearer", expiresAt, user }`.
`POST /auth/register` (v1.1.2, público) `{ name, email, username, password, passwordConfirmation, accountType: STUDENT|PERSONAL }`
→ **201** com o mesmo corpo do login. E-mail/username em uso → **409** com `fieldErrors`; validação → **400**.
Demais rotas: header `Authorization: Bearer <token>`. `GET /auth/me` devolve o usuário logado.

## Endpoints do MVP

| Papel | Método e rota | O que faz |
|---|---|---|
| PERSONAL | `GET/POST /students`, `GET/PUT/DELETE /students/{id}` | alunos (POST exige `password`; PUT com `password` redefine a senha) |
| PERSONAL | `GET/POST /exercises`, `GET/PUT/DELETE /exercises/{id}` | biblioteca de exercícios |
| PERSONAL | `POST /workouts` | cria treino + itens numa transação (ordem do array = posição) |
| PERSONAL | `GET /students/{id}/workouts` | treinos ativos de um aluno (404 se o aluno não for do personal) |
| PERSONAL | `GET /workouts[?studentId=]`, `GET /workouts/{id}`, `DELETE /workouts/{id}` | consulta / desativa |
| PERSONAL | `GET /workouts/{id}/sessions` | conclusões do treino |
| STUDENT | `GET /me/workouts`, `GET /me/workouts/{id}` | treinos do aluno logado |
| STUDENT | `POST /me/workouts/{id}/sessions` | registra conclusão (hora do servidor); header `Idempotency-Key` obrigatório |

`DELETE` é sempre lógico. Modelo, restrições e regras de exclusão: [docs/BANCO.md](docs/BANCO.md).
Atualizar um banco antigo (V2): [docs/MIGRACAO-V3.md](docs/MIGRACAO-V3.md).

### Contrato: concluir treino sem duplicar (o front PRECISA seguir)

```
POST /me/workouts/{id}/sessions
Authorization: Bearer <token do aluno>
Idempotency-Key: <UUID>            # obrigatório
```

- O front gera **um UUID por intenção de concluir** (ex.: ao tocar em "Concluir treino" pela
  primeira vez) e **reenvia o mesmo UUID** em qualquer repetição dessa tentativa: duplo clique,
  retry após timeout ou erro de rede, reenvio depois de recarregar a página (guarde a chave pendente
  em `sessionStorage` até receber a resposta).
- Depois de uma resposta 200/201, descarte a chave. A próxima conclusão (outro dia, outra sessão)
  usa **um UUID novo**. Reusar sempre a mesma chave faria as conclusões seguintes serem ignoradas.
- Respostas:
  - **201**: conclusão criada.
  - **200** + `Idempotent-Replayed: true`: a chave já tinha sido usada neste treino; o corpo é a
    conclusão **original** (mesmo `id` e `completedAt`). Mostre como sucesso.
  - **400**: header ausente ou que não é UUID.
  - **404**: treino inexistente, desativado ou de outro aluno.
- A chave vale por treino: `UNIQUE (workout_id, request_id)` no banco. Requisições simultâneas com a
  mesma chave geram uma única conclusão (`INSERT ... ON CONFLICT DO NOTHING`).
- O front atual ainda não tem a tela de conclusão (Sprint 3, S3-F01). Ela precisa adotar este contrato;
  sem o header, a API responde 400.

## Testes

```bash
./mvnw test   # precisa do Docker rodando (Testcontainers sobe um PostgreSQL 17 descartável)
```

- `SchemaMigrationIntegrationTest`: V1..V7 num banco limpo, `ddl-auto=validate`, timestamps com fuso,
  CHECK/UNIQUE/FK, exercício de outro personal recusado pelo banco (V6), chave de conclusão (V7) e o
  bloqueio de exclusão em cascata de conclusões.
- `MigrationUpgradeIntegrationTest`: banco existente evoluindo sem reset. V2 com e-mails em conflito
  (verificação lista → guard aborta → correção → migra), V2 válida → atual, V5 com item
  inconsistente → V6 aborta → correção → migra, e V5 com conclusões → V7 preserva todas.
- `MvpFlowIntegrationTest`: fluxo completo pela API e casos de acesso indevido, papel errado,
  ids inexistentes, validação e desativação.
- `WorkoutCompletionIdempotencyIntegrationTest`: mesma chave repetida e simultânea (service e HTTP)
  gera uma única conclusão; chaves diferentes geram conclusões distintas; header ausente/inválido → 400.
- `ApiContractIntegrationTest`: 415/405 em vez de 500/401, JWT expirado / assinado com outra chave /
  de usuário inexistente → 401, login com campos vazios, edição e validação de exercícios e
  `GET /students/{id}/workouts` (isolamento e 404).
- `MigrationUpgradeIntegrationTest` também cobre o seed `dev` num banco que já tem dados
  (não sobrescreve contas alheias e é idempotente).
- `StudentServiceTest` / `StudentControllerTest`: unitários (sem banco).

## Estrutura

Organizado por domínio: `br.com.stepup.<dominio>` (`auth`, `user`, `student`, `exercise`, `workout`).
Código comum em `br.com.stepup.common` (erros, CORS, segurança/JWT).
Schema do banco só muda por migration nova em `src/main/resources/db/migration` — nunca edite uma já aplicada.
