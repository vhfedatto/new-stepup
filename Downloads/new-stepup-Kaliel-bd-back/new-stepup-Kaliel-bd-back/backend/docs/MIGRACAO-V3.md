# Migrar um banco existente da V2 para a versão atual

A V2 (Sprint 1) permitia o mesmo e-mail em alunos de **personais diferentes**. A partir da V3,
cada aluno ganha uma conta em `users` para fazer login, e o e-mail de `users` é **único no sistema
inteiro**, sem diferenciar maiúsculas. Por isso, alguns bancos da V2 não podem ser migrados
como estão.

A correção **não é automática**. Excluir alunos, inventar e-mails ou unir contas muda quem consegue
entrar e quais dados cada pessoa vê. Essa decisão é da equipe (e, na prática, do personal e do aluno).

## O que bloqueia a V3

| Conflito (coluna `conflito`) | Situação | Por que bloqueia |
|---|---|---|
| `ALUNOS_COM_MESMO_EMAIL` | 2+ alunos com o mesmo e-mail (ignorando maiúsculas/espaços), do mesmo personal ou de personais diferentes | A V3 criaria duas contas com o mesmo login |
| `ALUNO_COM_EMAIL_DE_USUARIO` | O e-mail do aluno já é de um usuário (ex.: de um personal) | O login já existe e pertence a outra pessoa ou a outro papel |
| `USUARIOS_COM_MESMO_EMAIL` | Usuários cujos e-mails só diferem em maiúsculas | A V3 normaliza `users.email` para minúsculas |

## Proteções existentes

1. **Verificação manual (somente leitura):** `src/main/resources/db/checks/v3_student_email_conflicts.sql`.
   Rode enquanto o banco ainda estiver na versão 2. Resultado vazio significa que pode migrar.
   ```bash
   cd backend
   docker compose exec -T postgres psql -U stepup -d stepup < src/main/resources/db/checks/v3_student_email_conflicts.sql
   # banco remoto: psql "postgresql://USUARIO@HOST:5432/BANCO" -f src/main/resources/db/checks/v3_student_email_conflicts.sql
   ```
2. **Guard automático:** o `StudentEmailConflictGuard` (callback do Flyway) roda a mesma consulta
   imediatamente antes da V3. Se houver conflito, a aplicação **não sobe** e lista os registros. A V3
   não chega a começar: o banco fica na versão 2, sem alterações, e não fica nenhuma migration marcada
   como "falha" no histórico. Depois da correção, basta subir de novo, **sem `flyway repair` e sem reset**.

## Opções de resolução (decisão da equipe)

Para cada grupo listado, confirme com o personal (e, se possível, com o aluno) quem é quem.

| Caso | Opção | Como fazer | Consequência |
|---|---|---|---|
| Pessoas **diferentes** com o mesmo e-mail (erro de cadastro) | Corrigir o e-mail de quem está errado para o e-mail **real** da pessoa | `UPDATE students SET email = '<e-mail real>' WHERE id = <id>;` | Cada pessoa terá o próprio login |
| **A mesma pessoa** treinando com dois personais | (a) Escolher **um** personal para o MVP e mudar o e-mail do outro cadastro para outro e-mail **real** do aluno | igual ao anterior | Duas contas separadas para a mesma pessoa |
| | (b) Manter uma conta com vários personais | **Não suportado no MVP** (`students.user_id` é único). Exige migration nova de modelo | Fora do escopo das 3 semanas |
| Aluno com o e-mail de um **personal** | Usar outro e-mail real no cadastro de aluno | `UPDATE students ...` | Personal e aluno com logins diferentes |
| Usuários que só diferem em maiúsculas | Confirmar se é a mesma pessoa. Se não for, corrigir o e-mail de uma das contas | `UPDATE users SET email = ... WHERE id = ...;` | — |
| Cadastro duplicado por engano, sem uso | Excluir o cadastro **só com a aprovação** do personal | `DELETE FROM students WHERE id = ...;` (na V2 não há treinos ligados) | Perda do cadastro; decisão explícita |

Não use e-mails inventados (como `ana+2@...`) sem o aluno confirmar: ele não conseguiria entrar.

## Procedimento

1. **Backup:** `docker compose exec -T postgres pg_dump -U stepup -d stepup > backup-antes-v3.sql`
   (ou o backup do provedor).
2. **Verificar:** rode o script de verificação e guarde a saída como evidência.
3. **Decidir:** para cada linha, registre a decisão da tabela acima e quem aprovou.
4. **Corrigir** numa transação revisada (o plano exige revisão de alterações de dados):
   ```sql
   BEGIN;
   UPDATE students SET email = 'ana.silva@mail.com' WHERE id = 2;
   -- ... demais correções
   -- rode aqui a consulta de verificação: precisa voltar vazia
   COMMIT;
   ```
5. **Verificar de novo:** o resultado precisa voltar vazio.
6. **Subir a aplicação normalmente:** o Flyway aplica V3 → versão atual.
7. **Senhas:** alunos vindos da V2 recebem senha inválida (`!`) e **não conseguem logar** até que o
   personal defina uma senha em `PUT /students/{id}` (campo `password`).

O procedimento completo (criar banco na V2 → conflito → app aborta → correção → migração até a V7)
é coberto por `MigrationUpgradeIntegrationTest` e também foi executado manualmente com
`docker compose` + `psql`.

## Outras migrations que verificam dados existentes

- **V6** (exercício e treino do mesmo personal): se já existir item de treino com exercício de outro
  personal, ela aborta listando `item <id>: treino .. x exercício ..`. A decisão do personal pode ser
  trocar o exercício por um equivalente dele (`UPDATE workout_exercises SET exercise_id = ...`) ou
  remover o item. Depois disso, basta subir de novo. Consulta para verificar antes:
  ```sql
  SELECT we.id, w.id AS workout_id, w.personal_id, e.id AS exercise_id, e.personal_id AS exercise_personal
  FROM workout_exercises we JOIN workouts w ON w.id = we.workout_id JOIN exercises e ON e.id = we.exercise_id
  WHERE w.personal_id <> e.personal_id;
  ```
- **V7** (idempotência): não bloqueia nada. Conclusões antigas ganham uma chave aleatória e nenhuma é removida.
