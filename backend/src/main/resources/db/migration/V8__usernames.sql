-- v0.1.8 — @username único para cada conta (usado na vinculação personal ↔ aluno).
-- Formato: 3–30 caracteres, minúsculas, dígitos, ponto ou sublinhado; começa e termina com letra/dígito.
-- Contas existentes recebem um username derivado da parte local do e-mail; colisões ganham o id como sufixo.
-- O e-mail continua privado: a busca de vinculação é só por username.

ALTER TABLE users ADD COLUMN username VARCHAR(30);

WITH base AS (
    SELECT id,
           -- só caracteres permitidos, sem pontuação nas pontas
           regexp_replace(regexp_replace(lower(split_part(email, '@', 1)), '[^a-z0-9._]', '', 'g'), '^[._]+|[._]+$', '', 'g') AS raw
    FROM users
),
sized AS (
    SELECT id,
           CASE
               WHEN length(raw) < 3 THEN 'user' || id
               -- mesma lista de reservados da aplicação (br.com.stepup.user.Usernames) + prefixo "stepup" (contas do sistema)
               WHEN raw IN ('admin', 'administrador', 'root', 'suporte', 'support', 'sistema', 'system', 'api', 'me',
                            'null', 'undefined', 'personal', 'aluno', 'student', 'help', 'ajuda', 'login', 'settings', 'ajustes')
                    OR raw LIKE 'stepup%'
                   THEN left(raw, 20) || '.user'
               ELSE left(raw, 24)
           END AS candidate
    FROM base
),
ranked AS (
    SELECT id, regexp_replace(candidate, '[._]+$', '', 'g') AS candidate,
           row_number() OVER (PARTITION BY regexp_replace(candidate, '[._]+$', '', 'g') ORDER BY id) AS rn
    FROM sized
)
UPDATE users u
SET username = CASE WHEN r.rn = 1 THEN r.candidate ELSE r.candidate || '.' || u.id END
FROM ranked r
WHERE r.id = u.id;

ALTER TABLE users ALTER COLUMN username SET NOT NULL;
ALTER TABLE users ADD CONSTRAINT ck_users_username_format
    CHECK (username ~ '^[a-z0-9][a-z0-9._]{1,28}[a-z0-9]$');
ALTER TABLE users ADD CONSTRAINT uk_users_username UNIQUE (username);
