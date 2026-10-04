-- Verificação PRÉ-V3 (somente leitura). Rode num banco que ainda está na versão 2.
-- Lista tudo que impediria a V3 de criar uma conta em "users" (e-mail único global,
-- sem diferenciar maiúsculas) para cada aluno. Resultado vazio = V3 pode ser aplicada.
-- Usada também pelo guard StudentEmailConflictGuard, que aborta o Flyway antes da V3.
-- Manual: docker compose exec -T postgres psql -U stepup -d stepup < src/main/resources/db/checks/v3_student_email_conflicts.sql
-- Opções de resolução: docs/MIGRACAO-V3.md
WITH s AS (
    SELECT id, personal_id, name, email, lower(trim(email)) AS norm
    FROM students
),
u AS (
    SELECT id, name, email, role, lower(trim(email)) AS norm
    FROM users
)
-- 1) Dois ou mais alunos (do mesmo personal ou de personais diferentes) com o mesmo e-mail.
SELECT 'ALUNOS_COM_MESMO_EMAIL' AS conflito, s.norm AS email_normalizado,
       'students' AS tabela, s.id AS registro_id, s.personal_id, s.name AS nome, s.email AS email_original
FROM s
WHERE s.norm IN (SELECT norm FROM s GROUP BY norm HAVING COUNT(*) > 1)
UNION ALL
-- 2) Aluno cujo e-mail já pertence a um usuário (personal ou aluno já existente).
SELECT 'ALUNO_COM_EMAIL_DE_USUARIO', s.norm,
       'students', s.id, s.personal_id, s.name, s.email
FROM s
WHERE s.norm IN (SELECT norm FROM u)
UNION ALL
-- 3) Usuários cujos e-mails só diferem em maiúsculas/espaços (a V3 normaliza users.email).
SELECT 'USUARIOS_COM_MESMO_EMAIL', u.norm,
       'users', u.id, NULL, u.name, u.email
FROM u
WHERE u.norm IN (SELECT norm FROM u GROUP BY norm HAVING COUNT(*) > 1)
ORDER BY conflito, email_normalizado, registro_id
