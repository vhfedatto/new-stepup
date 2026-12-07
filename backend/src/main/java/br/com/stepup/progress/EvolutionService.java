package br.com.stepup.progress;

import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.execution.ExecutionExercise;
import br.com.stepup.execution.ExecutionSet;
import br.com.stepup.execution.LoadType;
import br.com.stepup.execution.WorkoutExecution;
import br.com.stepup.execution.WorkoutExecutionRepository;
import br.com.stepup.profile.BodyMeasurement;
import br.com.stepup.profile.BodyMeasurementRepository;
import br.com.stepup.progress.EvolutionResponse.*;
import br.com.stepup.student.Student;
import br.com.stepup.student.StudentRepository;
import br.com.stepup.workout.WorkoutSession;
import br.com.stepup.workout.WorkoutSessionRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.*;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.*;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;

/**
 * Cálculos dos dashboards de evolução (ver {@link EvolutionResponse}).
 *
 * Escopo (v0.1.2):
 *  - ALUNO: todas as conclusões de que é TITULAR (treinos próprios e prescritos, de qualquer vínculo) + medidas.
 *  - PERSONAL: só conclusões dos treinos que ELE prescreveu ao vínculo; com a permissão "métricas", todo o histórico
 *    esportivo do titular (as sessões recentes de outros treinos só aparecem com a permissão "histórico").
 *    Medidas só com can_view_measurements.
 *
 * Período: 30d | 90d | all. Semanas (início na segunda) e meses no fuso informado (padrão America/Sao_Paulo).
 */
@Service
@Transactional(readOnly = true)
public class EvolutionService {

    static final ZoneId DEFAULT_ZONE = ZoneId.of("America/Sao_Paulo");
    private static final int MAX_WEEKS = 52;
    private static final int MAX_EXERCISES = 30; // v0.1.9: o aluno escolhe/busca o exercício na tela (antes 8)
    private static final int RECENT = 10;

    private final WorkoutSessionRepository sessions;
    private final WorkoutExecutionRepository executions;
    private final BodyMeasurementRepository measurements;
    private final StudentRepository links;

    public EvolutionService(WorkoutSessionRepository sessions, WorkoutExecutionRepository executions,
                            BodyMeasurementRepository measurements, StudentRepository links) {
        this.sessions = sessions;
        this.executions = executions;
        this.measurements = measurements;
        this.links = links;
    }

    public EvolutionResponse forStudent(Long userId, String range, String timeZone) {
        return build(sessions.findAllForOwner(userId), s -> true, userId, "OWNER", "OWNER", range, timeZone);
    }

    public EvolutionResponse forPersonal(Long personalId, Long linkId, String range, String timeZone) {
        Student link = links.findByIdAndPersonalIdAndActiveTrue(linkId, personalId)
                .orElseThrow(() -> new NotFoundException("Aluno", linkId));
        String access = link.canViewMeasurements() ? "VIEW" : "NONE";
        boolean metrics = link.trainingScopes().metrics();
        boolean history = link.trainingScopes().history();
        Predicate<WorkoutSession> own = s -> personalId.equals(s.getWorkout().getPersonalId());
        if (!metrics) {
            return build(sessions.findAllForStudents(List.of(link.getId())), s -> true, link.getUser().getId(), access,
                    "OWN_PRESCRIPTIONS", range, timeZone);
        }
        return build(sessions.findAllForOwner(link.getUser().getId()), history ? s -> true : own, link.getUser().getId(),
                access, "ALL_SHARED", range, timeZone);
    }

    private EvolutionResponse build(List<WorkoutSession> all, Predicate<WorkoutSession> listable, Long subjectUserId,
                                    String access, String scope, String rangeParam, String tzParam) {
        ZoneId zone = zone(tzParam);
        String range = rangeParam == null ? "90d" : rangeParam;
        Instant now = Instant.now();
        Instant from = switch (range) {
            case "30d" -> now.minus(30, ChronoUnit.DAYS);
            case "90d" -> now.minus(90, ChronoUnit.DAYS);
            case "all" -> null;
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Período deve ser 30d, 90d ou all");
        };

        List<WorkoutSession> inRange = all.stream().filter(s -> from == null || !s.getCompletedAt().isBefore(from)).toList();
        Map<Long, WorkoutExecution> detail = inRange.isEmpty() ? Map.of()
                : executions.findAllBySessionIdIn(inRange.stream().map(WorkoutSession::getId).toList())
                        .stream().collect(Collectors.toMap(WorkoutExecution::getSessionId, Function.identity()));

        int exercisesPerformed = 0, totalSets = 0, totalReps = 0, weightedSets = 0;
        double volume = 0;
        for (WorkoutExecution e : detail.values()) {
            TrainingMath.Totals t = TrainingMath.totals(e);
            exercisesPerformed += t.exercisesDone();
            totalSets += t.sets();
            totalReps += t.reps();
            weightedSets += t.weightedSets();
            if (t.volumeKg() != null) volume += t.volumeKg();
        }
        int trainingDays = (int) inRange.stream().map(s -> s.getCompletedAt().atZone(zone).toLocalDate()).distinct().count();
        Summary summary = new Summary(inRange.size(), all.size(), detail.size(), exercisesPerformed,
                all.isEmpty() ? null : all.get(all.size() - 1).getCompletedAt(),
                trainingDays, totalSets, totalReps, weightedSets, weightedSets == 0 ? null : TrainingMath.round(volume));

        Instant start = from != null ? from : (all.isEmpty() ? now : all.get(0).getCompletedAt());
        List<WeekCount> weekly = weekly(inRange, detail, start, now, zone);
        List<MonthCount> monthly = monthly(inRange, detail, start, now, zone);

        List<RecentSession> recent = new ArrayList<>();
        for (int i = inRange.size() - 1; i >= 0 && recent.size() < RECENT; i--) {
            WorkoutSession s = inRange.get(i);
            if (!listable.test(s)) continue;
            WorkoutExecution e = detail.get(s.getId());
            recent.add(new RecentSession(s.getId(), s.getWorkout().getId(), e != null ? e.getWorkoutName() : s.getWorkout().getName(),
                    s.getCompletedAt(), e != null,
                    e == null ? 0 : (int) e.getExercises().stream().filter(ExecutionExercise::isDone).count(),
                    e == null ? 0 : e.getExercises().size(),
                    e == null ? null : e.getId(), e != null ? e.getWorkoutOrigin() : s.getWorkout().getOrigin()));
        }

        Measurements measured = "NONE".equals(access) ? null : measurements(subjectUserId, from);
        return new EvolutionResponse(range, from, now, zone.getId(), summary, weekly, monthly, recent,
                exerciseProgress(inRange, detail), access, measured, scope);
    }


    private List<WeekCount> weekly(List<WorkoutSession> list, Map<Long, WorkoutExecution> detail, Instant start, Instant end, ZoneId zone) {
        LocalDate first = start.atZone(zone).toLocalDate().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        LocalDate last = end.atZone(zone).toLocalDate().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        if (ChronoUnit.WEEKS.between(first, last) >= MAX_WEEKS) first = last.minusWeeks(MAX_WEEKS - 1);
        Map<LocalDate, Agg> agg = new TreeMap<>();
        for (LocalDate w = first; !w.isAfter(last); w = w.plusWeeks(1)) agg.put(w, new Agg());
        for (WorkoutSession s : list) {
            LocalDate w = s.getCompletedAt().atZone(zone).toLocalDate().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
            Agg a = agg.get(w);
            if (a != null) a.add(detail.get(s.getId()));
        }
        return agg.entrySet().stream().map(e -> new WeekCount(e.getKey(), e.getValue().count, e.getValue().sets, e.getValue().volume())).toList();
    }

    private List<MonthCount> monthly(List<WorkoutSession> list, Map<Long, WorkoutExecution> detail, Instant start, Instant end, ZoneId zone) {
        YearMonth first = YearMonth.from(start.atZone(zone));
        YearMonth last = YearMonth.from(end.atZone(zone));
        if (first.plusMonths(24).isBefore(last)) first = last.minusMonths(23);
        DateTimeFormatter fmt = DateTimeFormatter.ofPattern("yyyy-MM");
        Map<YearMonth, Agg> agg = new TreeMap<>();
        for (YearMonth m = first; !m.isAfter(last); m = m.plusMonths(1)) agg.put(m, new Agg());
        for (WorkoutSession s : list) {
            Agg a = agg.get(YearMonth.from(s.getCompletedAt().atZone(zone)));
            if (a != null) a.add(detail.get(s.getId()));
        }
        return agg.entrySet().stream().map(e -> new MonthCount(e.getKey().format(fmt), e.getValue().count, e.getValue().sets, e.getValue().volume())).toList();
    }

    /** Contagem + séries + volume de um intervalo (volume null quando nenhuma série teve carga registrada). */
    private static final class Agg {
        int count;
        int sets;
        int weighted;
        double volume;

        void add(WorkoutExecution e) {
            count++;
            if (e == null) return;
            TrainingMath.Totals t = TrainingMath.totals(e);
            sets += t.sets();
            weighted += t.weightedSets();
            if (t.volumeKg() != null) volume += t.volumeKg();
        }

        Double volume() {
            return weighted == 0 ? null : TrainingMath.round(volume);
        }
    }

    private static List<ExerciseProgress> exerciseProgress(List<WorkoutSession> inRange, Map<Long, WorkoutExecution> detail) {
        Map<Long, List<Point>> points = new LinkedHashMap<>();
        Map<Long, ExecutionExercise> latest = new HashMap<>();
        Map<Long, MaxLoad> max = new HashMap<>();
        for (WorkoutSession s : inRange) { // cronológico
            WorkoutExecution e = detail.get(s.getId());
            if (e == null) continue;
            for (ExecutionExercise x : e.getExercises()) {
                if (!x.isDone()) continue;
                Integer[] reps = x.getPerformedReps();
                List<SetPoint> sets = new ArrayList<>();
                Double pointMax = null;
                double pointVolume = 0;
                boolean weighted = false;
                for (ExecutionSet set : x.getSets()) {
                    sets.add(new SetPoint(set.getSetNumber(), set.getPerformedReps(), set.getLoadType(), set.getLoadValue(), set.getLoadUnit()));
                    if (set.getLoadType() != LoadType.WEIGHT) continue;
                    weighted = true;
                    double kg = set.loadKg();
                    pointVolume += kg * set.getPerformedReps();
                    if (pointMax == null || kg > pointMax) pointMax = kg;
                    MaxLoad current = max.get(x.getExerciseId());
                    if (current == null || kg > current.loadKg() || (kg == current.loadKg() && set.getPerformedReps() > current.reps())) {
                        max.put(x.getExerciseId(), new MaxLoad(set.getLoadValue(), set.getLoadUnit(), TrainingMath.round(kg),
                                set.getPerformedReps(), s.getCompletedAt()));
                    }
                }
                points.computeIfAbsent(x.getExerciseId(), k -> new ArrayList<>())
                        .add(new Point(s.getCompletedAt(), reps.length, x.totalReps(), Arrays.asList(reps),
                                x.getPrescribedSets(), x.getPrescribedReps(), e.getId(), sets,
                                pointMax == null ? null : TrainingMath.round(pointMax), weighted ? TrainingMath.round(pointVolume) : null));
                latest.put(x.getExerciseId(), x);
            }
        }
        return points.entrySet().stream()
                .sorted((a, b) -> Integer.compare(b.getValue().size(), a.getValue().size()))
                .limit(MAX_EXERCISES)
                .map(e -> new ExerciseProgress(e.getKey(), latest.get(e.getKey()).getExerciseName(),
                        latest.get(e.getKey()).getMuscleGroup(), e.getValue(), max.get(e.getKey())))
                .toList();
    }

    /** v1.1.1: só observações válidas (descartadas ficam fora); uma correção altera o ponto, não cria outro. */
    private Measurements measurements(Long userId, Instant from) {
        Optional<BodyMeasurement> weight = measurements.findFirstByUserIdAndDiscardedAtIsNullAndWeightKgIsNotNullOrderByMeasuredAtDescIdDesc(userId);
        Optional<BodyMeasurement> height = measurements.findFirstByUserIdAndDiscardedAtIsNullAndHeightCmIsNotNullOrderByMeasuredAtDescIdDesc(userId);
        List<BodyMeasurement> series = from == null
                ? measurements.findAllByUserIdAndDiscardedAtIsNullOrderByMeasuredAtAscIdAsc(userId)
                : measurements.findAllByUserIdAndDiscardedAtIsNullAndMeasuredAtGreaterThanEqualOrderByMeasuredAtAscIdAsc(userId, from);
        return new Measurements(
                weight.map(BodyMeasurement::getWeightKg).orElse(null), weight.map(BodyMeasurement::getMeasuredAt).orElse(null),
                height.map(BodyMeasurement::getHeightCm).orElse(null), height.map(BodyMeasurement::getMeasuredAt).orElse(null),
                series.stream().filter(m -> m.getWeightKg() != null).map(m -> new WeightPoint(m.getMeasuredAt(), m.getWeightKg())).toList());
    }

    private static ZoneId zone(String tz) {
        if (tz == null || tz.isBlank()) return DEFAULT_ZONE;
        try {
            return ZoneId.of(tz);
        } catch (DateTimeException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Fuso horário inválido");
        }
    }
}
