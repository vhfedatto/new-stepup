package br.com.stepup.progress;

import br.com.stepup.common.exception.NotFoundException;
import br.com.stepup.execution.ExecutionExercise;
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
import java.util.stream.Collectors;

/**
 * Cálculos dos dashboards de evolução (ver {@link EvolutionResponse}).
 *
 * Escopo:
 *  - ALUNO: conclusões de todos os seus vínculos (inclusive encerrados: é o histórico dele) + medidas (titular).
 *  - PERSONAL: só conclusões dos treinos do vínculo DELE com o aluno; medidas só com can_view_measurements.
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
        List<Long> linkIds = links.findAllByUserId(userId).stream().map(Student::getId).toList();
        return build(linkIds, userId, "OWNER", range, timeZone);
    }

    public EvolutionResponse forPersonal(Long personalId, Long linkId, String range, String timeZone) {
        Student link = links.findByIdAndPersonalIdAndActiveTrue(linkId, personalId)
                .orElseThrow(() -> new NotFoundException("Aluno", linkId));
        return build(List.of(link.getId()), link.getUser().getId(), link.canViewMeasurements() ? "VIEW" : "NONE", range, timeZone);
    }

    private EvolutionResponse build(List<Long> linkIds, Long subjectUserId, String access, String rangeParam, String tzParam) {
        ZoneId zone = zone(tzParam);
        String range = rangeParam == null ? "90d" : rangeParam;
        Instant now = Instant.now();
        Instant from = switch (range) {
            case "30d" -> now.minus(30, ChronoUnit.DAYS);
            case "90d" -> now.minus(90, ChronoUnit.DAYS);
            case "all" -> null;
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Período deve ser 30d, 90d ou all");
        };

        List<WorkoutSession> all = linkIds.isEmpty() ? List.of() : sessions.findAllForStudents(linkIds);
        List<WorkoutSession> inRange = all.stream().filter(s -> from == null || !s.getCompletedAt().isBefore(from)).toList();
        Map<Long, WorkoutExecution> detail = inRange.isEmpty() ? Map.of()
                : executions.findAllBySessionIdIn(inRange.stream().map(WorkoutSession::getId).toList())
                        .stream().collect(Collectors.toMap(WorkoutExecution::getSessionId, Function.identity()));

        int exercisesPerformed = detail.values().stream()
                .mapToInt(e -> (int) e.getExercises().stream().filter(ExecutionExercise::isDone).count()).sum();
        Summary summary = new Summary(inRange.size(), all.size(), detail.size(), exercisesPerformed,
                all.isEmpty() ? null : all.get(all.size() - 1).getCompletedAt());

        Instant start = from != null ? from : (all.isEmpty() ? now : all.get(0).getCompletedAt());
        List<WeekCount> weekly = weekly(inRange, start, now, zone);
        List<MonthCount> monthly = monthly(inRange, start, now, zone);

        List<RecentSession> recent = new ArrayList<>();
        for (int i = inRange.size() - 1; i >= 0 && recent.size() < RECENT; i--) {
            WorkoutSession s = inRange.get(i);
            WorkoutExecution e = detail.get(s.getId());
            recent.add(new RecentSession(s.getId(), s.getWorkout().getId(), s.getWorkout().getName(), s.getCompletedAt(),
                    e != null,
                    e == null ? 0 : (int) e.getExercises().stream().filter(ExecutionExercise::isDone).count(),
                    e == null ? 0 : e.getExercises().size()));
        }

        Measurements measured = "NONE".equals(access) ? null : measurements(subjectUserId, from);
        return new EvolutionResponse(range, from, now, zone.getId(), summary, weekly, monthly, recent,
                exerciseProgress(inRange, detail), access, measured);
    }

    private List<WeekCount> weekly(List<WorkoutSession> list, Instant start, Instant end, ZoneId zone) {
        LocalDate first = start.atZone(zone).toLocalDate().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        LocalDate last = end.atZone(zone).toLocalDate().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        if (ChronoUnit.WEEKS.between(first, last) >= MAX_WEEKS) first = last.minusWeeks(MAX_WEEKS - 1);
        Map<LocalDate, Integer> counts = new TreeMap<>();
        for (LocalDate w = first; !w.isAfter(last); w = w.plusWeeks(1)) counts.put(w, 0);
        for (WorkoutSession s : list) {
            LocalDate w = s.getCompletedAt().atZone(zone).toLocalDate().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
            counts.computeIfPresent(w, (k, v) -> v + 1);
        }
        return counts.entrySet().stream().map(e -> new WeekCount(e.getKey(), e.getValue())).toList();
    }

    private List<MonthCount> monthly(List<WorkoutSession> list, Instant start, Instant end, ZoneId zone) {
        YearMonth first = YearMonth.from(start.atZone(zone));
        YearMonth last = YearMonth.from(end.atZone(zone));
        if (first.plusMonths(24).isBefore(last)) first = last.minusMonths(23);
        DateTimeFormatter fmt = DateTimeFormatter.ofPattern("yyyy-MM");
        Map<YearMonth, Integer> counts = new TreeMap<>();
        for (YearMonth m = first; !m.isAfter(last); m = m.plusMonths(1)) counts.put(m, 0);
        for (WorkoutSession s : list) counts.computeIfPresent(YearMonth.from(s.getCompletedAt().atZone(zone)), (k, v) -> v + 1);
        return counts.entrySet().stream().map(e -> new MonthCount(e.getKey().format(fmt), e.getValue())).toList();
    }

    private static List<ExerciseProgress> exerciseProgress(List<WorkoutSession> inRange, Map<Long, WorkoutExecution> detail) {
        Map<Long, List<Point>> points = new LinkedHashMap<>();
        Map<Long, ExecutionExercise> latest = new HashMap<>();
        for (WorkoutSession s : inRange) { // cronológico
            WorkoutExecution e = detail.get(s.getId());
            if (e == null) continue;
            for (ExecutionExercise x : e.getExercises()) {
                if (!x.isDone()) continue;
                Integer[] reps = x.getPerformedReps();
                points.computeIfAbsent(x.getExerciseId(), k -> new ArrayList<>())
                        .add(new Point(s.getCompletedAt(), reps.length, x.totalReps(), Arrays.asList(reps),
                                x.getPrescribedSets(), x.getPrescribedReps()));
                latest.put(x.getExerciseId(), x);
            }
        }
        return points.entrySet().stream()
                .sorted((a, b) -> Integer.compare(b.getValue().size(), a.getValue().size()))
                .limit(MAX_EXERCISES)
                .map(e -> new ExerciseProgress(e.getKey(), latest.get(e.getKey()).getExerciseName(),
                        latest.get(e.getKey()).getMuscleGroup(), e.getValue()))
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
