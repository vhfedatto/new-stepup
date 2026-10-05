# StepUp — Banco de dados (MVP)

PostgreSQL 17 + Spring Data JPA + Flyway. O schema só muda por migration nova; o Hibernate
apenas valida (`ddl-auto: validate`).

## Relacionamentos

```
users (PERSONAL) 1───N students N───1 users (STUDENT)      [students.user_id é UNIQUE: 1 perfil por login]
      │                  │
      │ 1                │ 1
      N                  N
  exercises           workouts ◄── FK composta (student_id, personal_id) → students(id, personal_id)
      │ 1                │ 1   │ 1
      │                  │     N
      N                  N   workout_sessions   [ON DELETE RESTRICT; UNIQUE (workout_id, request_id)]
      └─── workout_exercises ──┘                 [ON DELETE CASCADE a partir de workouts]
            FKs compostas (V6): (workout_id, personal_id) → workouts, (exercise_id, personal_id) → exercises
```

| Tabela | Colunas principais | Chaves / restrições | Índices |
|---|---|---|---|
| `users` | id, name, email, password_hash, role, active, created_at | `uk_users_email`; `ck_users_email_lowercase` (email sempre minúsculo ⇒ único sem diferenciar maiúsculas); `ck_users_role` | PK, UNIQUE email |
| `students` | id, user_id, personal_id, phone, birth_date, notes, active, created_at, updated_at | FK user_id → users, FK personal_id → users, `uk_students_user`, `uk_students_id_personal` | `(personal_id, active)` |
| `exercises` | id, personal_id, name, muscle_group, description, active, created_at | FK personal_id → users; `uk_exercises_id_personal` (alvo da FK composta) | `(personal_id, active)` |
| `workouts` | id, personal_id, student_id, name, active, created_at | FK personal_id → users; FK **(student_id, personal_id)** → students; `uk_workouts_id_personal` | `(personal_id, active)`, `(student_id, active)` |
| `workout_exercises` | id, workout_id, exercise_id, **personal_id**, position, sets, repetitions, rest_seconds | FK **(workout_id, personal_id)** → workouts (CASCADE); FK **(exercise_id, personal_id)** → exercises; `uk (workout_id, position)`; CHECK position > 0, sets > 0, repetitions > 0, rest_seconds NULL ou ≥ 0 | UNIQUE `(workout_id, position)`, `(exercise_id)` |
| `workout_sessions` | id, workout_id, completed_at, **request_id** (UUID) | FK workout **RESTRICT**; `uk_workout_sessions_request (workout_id, request_id)` | `(workout_id, completed_at DESC)` |

`workout_exercises.personal_id` é copiado do treino. Como as duas FKs compostas usam a mesma coluna,
o banco recusa qualquer item cujo exercício seja de outro personal, mesmo em INSERT/UPDATE direto (V6).

Todas as datas são `TIMESTAMP WITH TIME ZONE`. `workout_sessions` não tem `student_id`: o aluno
vem de `workouts.student_id` e a API confere que ele é o usuário autenticado.

## Migrations

| Versão | Conteúdo |
|---|---|
| V1, V2 | Sprint 1 (users, students) — **já aplicadas, não editar** |
| V3 | users: `active` e e-mail canônico; students: `user_id` (login próprio), `active`; backfill dos alunos antigos |
| V4 | exercises, workouts, workout_exercises |
| V5 | workout_sessions |
| V6 | `workout_exercises.personal_id` + FKs compostas: exercício e treino do mesmo personal. Aborta, listando os itens, se houver dado inconsistente |
| V7 | `workout_sessions.request_id` (chave de idempotência) + `UNIQUE (workout_id, request_id)`. Conclusões antigas recebem chave aleatória |
| R__seed_dev_users | só no profile `dev`: 2 personais e 1 aluno (senha `stepup123`) |

A V3 converte alunos existentes em usuários STUDENT com senha inválida (`!`): eles só logam depois
que o personal definir uma senha via `PUT /students/{id}`. E-mails em conflito (possíveis na V2)
bloqueiam a V3. O guard `StudentEmailConflictGuard` aborta antes dela e lista os registros.
Verificação, opções de resolução e procedimento: [MIGRACAO-V3.md](MIGRACAO-V3.md).

## Exclusão e desativação

A API **nunca apaga fisicamente** registros com potencial histórico; `DELETE` desativa (`active = false`).

| Recurso | `DELETE` na API | Efeito | Proteção no banco |
|---|---|---|---|
| Aluno | desativa aluno **e** o login dele | some das listagens; login e tokens já emitidos passam a dar 401; treinos e conclusões ficam | FK impede apagar o user/aluno enquanto houver treinos |
| Exercício | desativa | some da biblioteca e não entra em treinos novos; continua aparecendo nos treinos antigos | FK de `workout_exercises` impede apagar exercício usado |
| Treino | desativa | aluno deixa de ver e de concluir; personal ainda consulta o detalhe e as conclusões | `workout_sessions` RESTRICT impede apagar treino com conclusões |
| Conclusão | não existe | — | nunca removida por cascata; repetição da mesma requisição não duplica (V7) |

Um treino **sem** conclusões pode ser apagado por SQL e leva os itens junto (CASCADE); não existe
endpoint para isso no MVP.

## Autorização (resumo)

- `personalId` e `studentId` do usuário logado vêm **sempre** do JWT (validado e conferido no banco
  a cada requisição), nunca do corpo/URL/header.
- IDs enviados pelo cliente (`studentId`, `exerciseId` no treino; ids na URL) são buscados já filtrando
  pelo dono. Recurso de outro dono responde **404** (não revela que existe).
- Papel por rota: `/students`, `/exercises`, `/workouts` → PERSONAL; `/me/**` → STUDENT (403 caso contrário).
