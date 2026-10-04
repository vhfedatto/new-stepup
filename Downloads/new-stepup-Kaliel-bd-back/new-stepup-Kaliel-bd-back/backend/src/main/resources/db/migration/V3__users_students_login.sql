-- Sprint 2: usuários com status ativo e alunos com login próprio (papel STUDENT).
-- V1 e V2 já foram aplicadas; tudo aqui é incremental.

-- ---------------------------------------------------------------- users
-- E-mail único SEM diferenciar maiúsculas: a coluna guarda sempre a forma
-- canônica (trim + minúsculas) e o CHECK impede gravar outra coisa. Somado ao
-- UNIQUE (email) da V1, "Ana@Mail.com" e "ana@mail.com" não coexistem.
UPDATE users SET email = lower(trim(email)) WHERE email <> lower(trim(email));

ALTER TABLE users ADD CONSTRAINT ck_users_email_lowercase CHECK (email = lower(trim(email)));

-- Usuário nunca é apagado fisicamente pela API: é desativado (não consegue mais logar).
ALTER TABLE users ADD COLUMN active BOOLEAN NOT NULL DEFAULT TRUE;

-- ------------------------------------------------------------- students
-- Cada aluno passa a ser um usuário STUDENT. Nome e e-mail migram para users
-- (fonte única); students guarda o vínculo com o personal e o perfil.
ALTER TABLE students ADD COLUMN user_id BIGINT;
ALTER TABLE students ADD COLUMN active BOOLEAN NOT NULL DEFAULT TRUE;

-- Backfill de alunos criados na Sprint 1. Senha '!' não é um hash BCrypt válido,
-- então esses alunos só logam depois que o personal definir uma senha (PUT /students/{id}).
-- Se o mesmo e-mail existir para dois personais (ou já for de um usuário), a UNIQUE
-- de users falha e a migration inteira é revertida: resolver os dados e rodar de novo.
INSERT INTO users (name, email, password_hash, role, created_at)
SELECT s.name, lower(trim(s.email)), '!', 'STUDENT', s.created_at
FROM students s;

UPDATE students s
SET user_id = u.id
FROM users u
WHERE u.email = lower(trim(s.email))
  AND u.role = 'STUDENT';

ALTER TABLE students ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE students ADD CONSTRAINT fk_students_user FOREIGN KEY (user_id) REFERENCES users (id);
ALTER TABLE students ADD CONSTRAINT uk_students_user UNIQUE (user_id);

ALTER TABLE students DROP CONSTRAINT uk_students_personal_email;
ALTER TABLE students DROP COLUMN name;
ALTER TABLE students DROP COLUMN email;

ALTER TABLE students ALTER COLUMN created_at SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE students ALTER COLUMN updated_at SET DEFAULT CURRENT_TIMESTAMP;

-- A UNIQUE removida acima era o que indexava personal_id. Listagem do personal filtra por ativo.
CREATE INDEX ix_students_personal_active ON students (personal_id, active);
