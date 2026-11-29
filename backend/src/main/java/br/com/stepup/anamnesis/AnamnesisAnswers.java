package br.com.stepup.anamnesis;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

import java.util.Collections;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * Respostas da anamnese — ESQUEMA v1 ({@link #SCHEMA_VERSION}). Gravado em JSONB (anamneses.draft e
 * anamnesis_revisions.answers) junto com o número da versão; ler uma versão antiga = migrar no código.
 *
 * Etapa A (informações gerais) reaproveita a ficha: nome, nascimento, objetivo, peso e altura NÃO estão aqui.
 * Aqui fica só o que a ficha não tem (rotina diária). Tudo é opcional no rascunho; para concluir, ver
 * {@link #missingForCompletion()}. Textos livres têm limite e são aparados; campos de detalhe só valem
 * quando a resposta correspondente é "sim" (nada de detalhe contraditório gravado).
 *
 * Nenhuma resposta é interpretada pelo sistema: não há diagnóstico, cálculo nutricional nem prescrição.
 */
public record AnamnesisAnswers(
        @Valid General general,
        @Valid Activity activity,
        @Valid Health health,
        @Valid Nutrition nutrition,
        @Valid Goals goals
) {
    public static final int SCHEMA_VERSION = 1;

    public static final AnamnesisAnswers EMPTY = new AnamnesisAnswers(null, null, null, null, null);

    // ------------------------------------------------------------ A. Informações gerais (complemento da ficha)
    public enum DailyRoutine { MOSTLY_SITTING, MIXED, ON_FEET, PHYSICAL_WORK }

    public record General(
            DailyRoutine dailyRoutine,
            @Size(max = 500, message = "Use no máximo 500 caracteres") String routineNotes) {
    }

    // ------------------------------------------------------------ B. Atividade física
    public enum ActivityLevel { NONE, LIGHT, MODERATE, HIGH }
    public enum WeeklyFrequency { NONE, ONE_TWO, THREE_FOUR, FIVE_PLUS }
    public enum TrainingExperience { BEGINNER, INTERMEDIATE, ADVANCED, RETURNING }
    public enum Practice { WEIGHT_TRAINING, WALKING, RUNNING, CYCLING, SWIMMING, FUNCTIONAL, YOGA_PILATES, DANCE, MARTIAL_ARTS, TEAM_SPORTS, OTHER }
    public enum DayPeriod { MORNING, AFTERNOON, EVENING }

    public record Activity(
            ActivityLevel level,
            WeeklyFrequency weeklyFrequency,
            TrainingExperience experience,
            @Size(max = 11) Set<Practice> practices,
            @Size(max = 120, message = "Use no máximo 120 caracteres") String otherPractice,
            @Min(value = 0, message = "Informe de 0 a 7 dias") @Max(value = 7, message = "Informe de 0 a 7 dias") Integer availableDays,
            @Size(max = 3) Set<DayPeriod> preferredPeriods,
            @Size(max = 500, message = "Use no máximo 500 caracteres") String notes) {
    }

    // ------------------------------------------------------------ C. Saúde e limitações (voluntário, sensível)
    public enum Answer { YES, NO, PREFER_NOT_TO_SAY }

    public record Health(
            Answer limitations,
            @Size(max = 500, message = "Use no máximo 500 caracteres") String limitationsDetails,
            Answer pastInjuries,
            @Size(max = 500, message = "Use no máximo 500 caracteres") String pastInjuriesDetails,
            Answer professionalRestrictions,
            @Size(max = 500, message = "Use no máximo 500 caracteres") String professionalRestrictionsDetails,
            Answer exerciseDiscomfort,
            @Size(max = 500, message = "Use no máximo 500 caracteres") String exerciseDiscomfortDetails,
            @Size(max = 1000, message = "Use no máximo 1000 caracteres") String otherNotes) {
    }

    // ------------------------------------------------------------ D. Hábitos alimentares (sem cálculo, sem julgamento)
    public enum Meal { BREAKFAST, MORNING_SNACK, LUNCH, AFTERNOON_SNACK, DINNER, SUPPER }
    public enum DietaryRestriction { LACTOSE, GLUTEN, VEGETARIAN, VEGAN, FOOD_ALLERGY, RELIGIOUS_OR_CULTURAL, OTHER }
    public enum WaterIntake { LESS_THAN_1L, FROM_1_TO_2L, MORE_THAN_2L, NOT_SURE }

    public record Nutrition(
            @Min(value = 1, message = "Informe de 1 a 10 refeições") @Max(value = 10, message = "Informe de 1 a 10 refeições") Integer mealsPerDay,
            @Size(max = 6) Set<Meal> usualMeals,
            @Size(max = 300, message = "Use no máximo 300 caracteres") String mealTimes,
            @Size(max = 500, message = "Use no máximo 500 caracteres") String preferences,
            @Size(max = 500, message = "Use no máximo 500 caracteres") String avoidedFoods,
            @Size(max = 7) Set<DietaryRestriction> restrictions,
            @Size(max = 500, message = "Use no máximo 500 caracteres") String restrictionsDetails,
            @Size(max = 500, message = "Use no máximo 500 caracteres") String routine,
            WaterIntake waterIntake,
            @Size(max = 500, message = "Use no máximo 500 caracteres") String difficulties) {
    }

    // ------------------------------------------------------------ E. Objetivos e observações
    public record Goals(
            @Size(max = 500, message = "Use no máximo 500 caracteres") String trainingGoals,
            @Size(max = 500, message = "Use no máximo 500 caracteres") String nutritionGoals,
            @Size(max = 500, message = "Use no máximo 500 caracteres") String challenges,
            @Size(max = 500, message = "Use no máximo 500 caracteres") String expectations,
            @Size(max = 1000, message = "Use no máximo 1000 caracteres") String notes) {
    }

    // ------------------------------------------------------------ normalização e regras

    /** Forma canônica: textos aparados (vazio = ausente), detalhes só com "sim", seções vazias = null. */
    public AnamnesisAnswers normalized() {
        General g = general == null ? null : nullIfEmpty(new General(general.dailyRoutine(), text(general.routineNotes())));
        Activity a = activity == null ? null : nullIfEmpty(new Activity(activity.level(), activity.weeklyFrequency(), activity.experience(),
                set(activity.practices(), Practice.class),
                activity.practices() != null && activity.practices().contains(Practice.OTHER) ? text(activity.otherPractice()) : null,
                activity.availableDays(), set(activity.preferredPeriods(), DayPeriod.class), text(activity.notes())));
        Health h = health == null ? null : nullIfEmpty(new Health(
                health.limitations(), detail(health.limitations(), health.limitationsDetails()),
                health.pastInjuries(), detail(health.pastInjuries(), health.pastInjuriesDetails()),
                health.professionalRestrictions(), detail(health.professionalRestrictions(), health.professionalRestrictionsDetails()),
                health.exerciseDiscomfort(), detail(health.exerciseDiscomfort(), health.exerciseDiscomfortDetails()),
                text(health.otherNotes())));
        Nutrition n = nutrition == null ? null : nullIfEmpty(new Nutrition(nutrition.mealsPerDay(), set(nutrition.usualMeals(), Meal.class),
                text(nutrition.mealTimes()), text(nutrition.preferences()), text(nutrition.avoidedFoods()),
                set(nutrition.restrictions(), DietaryRestriction.class), text(nutrition.restrictionsDetails()),
                text(nutrition.routine()), nutrition.waterIntake(), text(nutrition.difficulties())));
        Goals o = goals == null ? null : nullIfEmpty(new Goals(text(goals.trainingGoals()), text(goals.nutritionGoals()),
                text(goals.challenges()), text(goals.expectations()), text(goals.notes())));
        return new AnamnesisAnswers(g, a, h, n, o);
    }

    /**
     * Mínimo para CONCLUIR (o resto é opcional e pode ser pulado): nível de atividade e quantidade de
     * refeições — as duas perguntas que dão contexto às duas áreas. Chave = caminho do campo.
     */
    public Map<String, String> missingForCompletion() {
        Map<String, String> missing = new LinkedHashMap<>();
        if (activity == null || activity.level() == null) missing.put("activity.level", "Conte como está sua atividade física hoje.");
        if (nutrition == null || nutrition.mealsPerDay() == null) missing.put("nutrition.mealsPerDay", "Informe quantas refeições você costuma fazer por dia.");
        return missing;
    }

    /** Seções que mudaram em relação a outra versão das respostas (para o histórico). */
    public Set<Section> changedSince(AnamnesisAnswers previous) {
        Set<Section> changed = EnumSet.noneOf(Section.class);
        if (previous == null) previous = EMPTY;
        if (!Objects.equals(general, previous.general)) changed.add(Section.GENERAL);
        if (!Objects.equals(activity, previous.activity)) changed.add(Section.ACTIVITY);
        if (!Objects.equals(health, previous.health)) changed.add(Section.HEALTH);
        if (!Objects.equals(nutrition, previous.nutrition)) changed.add(Section.NUTRITION);
        if (!Objects.equals(goals, previous.goals)) changed.add(Section.GOALS);
        return changed;
    }

    public enum Section { GENERAL, ACTIVITY, HEALTH, NUTRITION, GOALS }

    private static String text(String value) {
        if (value == null) return null;
        String trimmed = value.strip();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private static String detail(Answer answer, String value) {
        return answer == Answer.YES ? text(value) : null;
    }

    private static <E extends Enum<E>> Set<E> set(Set<E> values, Class<E> type) {
        if (values == null) return null;
        EnumSet<E> copy = EnumSet.noneOf(type);
        values.stream().filter(Objects::nonNull).forEach(copy::add);
        return copy.isEmpty() ? null : Collections.unmodifiableSet(copy);
    }

    private static <R extends Record> R nullIfEmpty(R section) {
        for (var component : section.getClass().getRecordComponents()) {
            try {
                if (component.getAccessor().invoke(section) != null) return section;
            } catch (ReflectiveOperationException e) {
                throw new IllegalStateException(e);
            }
        }
        return null;
    }
}
