# Subir o StepUp localmente

Use o Docker Compose a partir da raiz do repositório. O projeto `stepup` reúne `db` (PostgreSQL 17), `backend` (Spring Boot com Java 21) e `frontend` (React/Vite servido pelo Nginx). O Nginx encaminha `/api` ao backend. O Compose espera o banco antes de iniciar a API e espera a API antes de iniciar o frontend.

## Procedimento no Windows

1. Abra o Docker Desktop, espere o motor Linux iniciar e rode `docker version`. O comando deve mostrar a versão do servidor. Se aparecer erro de acesso a `.docker` ou ao pipe `dockerDesktopLinuxEngine` em uma sessão do agente, confirme que o Desktop está pronto e rode os comandos Docker com a autorização do ambiente para acessar o serviço fora do sandbox, se necessário.
2. Confira se existe `backend/.env` com `Test-Path backend/.env`. Use a configuração existente. Numa instalação nova, copie `backend/.env.example` para `backend/.env`, configure `POSTGRES_PASSWORD` e `DB_PASSWORD` com o mesmo valor e gere um `JWT_SECRET` de pelo menos 32 caracteres. Guarde os valores no arquivo local, fora dos logs e do Git.
3. Antes de atualizar uma instalação com dados, inicie o banco e gere um backup verificado. O script confirma o dump restaurando-o num banco temporário.

   ```powershell
   docker compose up -d --wait --wait-timeout 120 db
   npm.cmd run backup
   ```

4. Inicie a aplicação.

   - Para reaproveitar as imagens locais numa simples retomada, rode `docker compose up -d --no-build --wait --wait-timeout 300`.
   - Para a primeira subida ou para carregar alterações do código, rode `npm.cmd run docker:up`. O script faz o build, espera os serviços e valida as rotas. Sem Node no host, use `docker compose up -d --build --wait --wait-timeout 300` e valide as URLs abaixo.

5. Rode `docker compose ps` e confirme que os três serviços estão `healthy`. `npm.cmd run docker:status` também valida as rotas e informa a versão do schema Flyway. Em Linux ou macOS, use `npm` no lugar de `npm.cmd`.

| Checagem | Resultado esperado com as portas padrão |
| --- | --- |
| `http://localhost:3000/login` | Frontend serve o HTML do aplicativo, HTTP 200 |
| `http://localhost:3000/students/1` | O Nginx serve o HTML do aplicativo ao abrir uma rota interna diretamente, HTTP 200 |
| `http://localhost:3000/healthz` | `ok` |
| `http://localhost:3000/api/actuator/health` | `{"status":"UP"}` via proxy |
| `http://localhost:8080/actuator/health` | `{"status":"UP"}` direto na API |

## Se algo falhar

- Consulte `docker compose ps -a` e `docker compose logs --tail 100 db backend frontend`. Se a API falhar na partida, verifique os logs do Flyway antes de tentar de novo. As migrations pendentes rodam quando o backend inicia.
- Confira conflitos nas portas `3000` (frontend), `8080` (API) e `5432` (banco). O Compose permite configurá-las com `STEPUP_WEB_PORT`, `STEPUP_API_PORT` e `STEPUP_DB_PORT`. Se `STEPUP_WEB_PORT` estiver só no `.env` da raiz, exporte o mesmo valor no shell antes de executar os scripts `docker:up` e `docker:status`, pois eles leem a porta do ambiente.
- O aviso de que `backend_stepup-pgdata` foi criado pelo projeto `backend` é esperado nesta instalação. O Compose reutiliza esse volume. Preserve-o e evite `docker compose down -v`. Para parar os serviços e manter os dados, use `docker compose stop`.

Os padrões e perfis estão em [compose.yaml](compose.yaml). Veja o [README](README.md) para backup e restauração, dados de demonstração e desenvolvimento com Vite.
