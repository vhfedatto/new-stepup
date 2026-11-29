# StepUp

Plataforma de acompanhamento de treinos: React + TypeScript + Vite (frontend), Spring Boot 3.5 / Java 21 (API) e PostgreSQL 17.

## Rodar pelo Docker

Pré-requisito: Docker Desktop aberto.

```bash
cp backend/.env.example backend/.env     # só na primeira vez: defina POSTGRES_PASSWORD/DB_PASSWORD (iguais) e JWT_SECRET (≥ 32 caracteres)
docker compose up -d --build             # ou: npm run docker:up  (sobe, espera os healthchecks e testa)
```

Abra **http://localhost:3000**. Depois disso, os três serviços (`db`, `backend`, `frontend`) aparecem agrupados como **stepup** no Docker Desktop e podem ser iniciados e parados por lá.

| Ação | Comando |
|---|---|
| Iniciar ou **atualizar depois de mudar o código** | `docker compose up -d --build` (ou `npm run docker:up`) |
| Ver saúde e versão do banco | `npm run docker:status` |
| Acompanhar os logs | `docker compose logs -f` (ou `npm run docker:logs`) |
| Parar (o banco é preservado) | `docker compose down` (ou `npm run docker:down`) |
| Recompilar sozinho ao salvar arquivos (opcional) | `docker compose watch` |

- **Atualização não é automática.** O container roda uma imagem compilada. Depois de mudar o código, rode `docker compose up -d --build`: o Compose recompila só o que mudou, recria esses containers e o backend aplica as migrations pendentes ao subir. Para hot reload do front durante o desenvolvimento, use `npm run dev` (Vite em 5173, com a API do Docker em 8080).
- **O banco fica no volume `backend_stepup-pgdata`.** Ele sobrevive a `down`, `restart` e rebuild. **Não use `docker compose down -v`**: isso apaga o volume.
- **Contas de demonstração** (profile `dev`): `personal@stepup.dev`, `aluno@stepup.dev`, senha `stepup123`. Os alunos fictícios da demo usam a mesma senha. Também é possível criar uma conta nova em **Criar conta**.
- **Dados da demonstração:** `npm run demo:seed` (idempotente), `npm run demo:verify` e `npm run demo:backup`.
- Os testes E2E usam um banco separado (`stepup_e2e`, API 8081) e recusam as portas da demonstração (3000, 5173 e 8080).

Detalhes, variáveis e recuperação do banco: `documentacao-steps/v1.1.2_database_auth_docker.md`. A API e os testes do backend estão em [backend/README.md](backend/README.md).
