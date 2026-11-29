package br.com.stepup.anamnesis;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

/**
 * Converte as respostas tipadas de/para o JSONB gravado. Único ponto que conhece o formato no banco:
 * quando houver um esquema v2, a leitura de revisões v1 é migrada AQUI (as revisões gravadas não mudam).
 * Mensagens de erro nunca incluem o conteúdo (são dados sensíveis).
 */
@Component
public class AnamnesisJson {

    private final ObjectMapper mapper;

    public AnamnesisJson(ObjectMapper mapper) {
        this.mapper = mapper.copy()
                .setSerializationInclusion(JsonInclude.Include.NON_NULL)
                .configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false);
    }

    public String write(AnamnesisAnswers answers) {
        try {
            return mapper.writeValueAsString(answers);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Falha ao serializar as respostas da anamnese");
        }
    }

    public AnamnesisAnswers read(String json, int schemaVersion) {
        if (json == null) return null;
        if (schemaVersion != AnamnesisAnswers.SCHEMA_VERSION) {
            throw new IllegalStateException("Esquema de anamnese sem leitor: v" + schemaVersion);
        }
        try {
            return mapper.readValue(json, AnamnesisAnswers.class).normalized();
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Respostas da anamnese gravadas em formato inválido");
        }
    }
}
