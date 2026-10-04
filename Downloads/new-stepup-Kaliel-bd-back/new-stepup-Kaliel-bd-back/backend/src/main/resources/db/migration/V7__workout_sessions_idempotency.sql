-- Evita conclusão duplicada por repetição acidental da MESMA requisição (duplo clique, retry de rede),
-- sem impedir conclusões legítimas futuras do mesmo treino.
-- Cada tentativa de concluir carrega uma chave gerada pelo cliente (header Idempotency-Key, UUID).
-- Mesma chave no mesmo treino = mesma conclusão. Chave nova = conclusão nova (outro dia, outra sessão).

ALTER TABLE workout_sessions ADD COLUMN request_id UUID;

-- Conclusões anteriores não tinham chave: recebem uma única e aleatória. Nenhuma linha é
-- apagada ou fundida — duplicatas antigas, se houver, continuam visíveis como histórico.
UPDATE workout_sessions SET request_id = gen_random_uuid() WHERE request_id IS NULL;

ALTER TABLE workout_sessions ALTER COLUMN request_id SET NOT NULL;

-- NÃO é UNIQUE(workout_id): o mesmo treino pode ser concluído várias vezes.
-- O índice também atende a busca da conclusão já existente numa repetição.
ALTER TABLE workout_sessions ADD CONSTRAINT uk_workout_sessions_request UNIQUE (workout_id, request_id);
