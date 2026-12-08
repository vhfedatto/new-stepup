package br.com.stepup.execution;

import br.com.stepup.common.exception.ConflictException;
import br.com.stepup.workout.LoadUnit;
import br.com.stepup.workout.WorkoutExercise;
import jakarta.persistence.*;
import org.hibernate.annotations.BatchSize;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Um exercício dentro de uma execução: prescrição copiada (snapshot) + o que o aluno realmente fez.
 * v0.1.2: cada série é uma {@link ExecutionSet} (repetições, carga, RPE, RIR), salva progressivamente.
 * performedReps continua existindo como resumo (repetições de cada série), preenchido só quando o exercício
 * está FEITO, para os clientes e consultas anteriores. Estados: pendente, feito ou pulado.
 */
@Entity
@Table(name = "execution_exercises")
public class ExecutionExercise {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "execution_id", nullable = false, updatable = false)
    private WorkoutExecution execution;

    @Column(nullable = false, updatable = false)
    private int position;

    @Column(name = "exercise_id", nullable = false, updatable = false)
    private Long exerciseId;

    @Column(name = "exercise_name", nullable = false, updatable = false, length = 120)
    private String exerciseName;

    @Column(name = "muscle_group", updatable = false, length = 60)
    private String muscleGroup;

    @Column(updatable = false, length = 60)
    private String equipment;

    @Column(name = "prescribed_sets", nullable = false, updatable = false)
    private int prescribedSets;

    @Column(name = "prescribed_reps", nullable = false, updatable = false)
    private int prescribedReps;

    @Column(name = "prescribed_rest", updatable = false)
    private Integer prescribedRest;

    @Column(name = "prescribed_load_value", updatable = false, precision = 6, scale = 2)
    private BigDecimal prescribedLoadValue;

    @Enumerated(EnumType.STRING)
    @Column(name = "prescribed_load_unit", updatable = false, length = 2)
    private LoadUnit prescribedLoadUnit;

    @Column(name = "prescribed_notes", updatable = false, length = 300)
    private String prescribedNotes;

    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(name = "performed_reps", columnDefinition = "integer[]")
    private Integer[] performedReps;

    @Column(length = 300)
    private String note;

    @Column(name = "completed_at")
    private Instant completedAt;

    @Column(name = "skipped_at")
    private Instant skippedAt;

    @OneToMany(mappedBy = "exercise", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("setNumber ASC")
    @BatchSize(size = 200)
    private List<ExecutionSet> sets = new ArrayList<>();

    /** Exigido pelo JPA. */
    protected ExecutionExercise() {
    }

    ExecutionExercise(WorkoutExecution execution, WorkoutExercise prescribed) {
        this.execution = execution;
        this.position = prescribed.getPosition();
        this.exerciseId = prescribed.getExercise().getId();
        this.exerciseName = prescribed.getExercise().getName();
        this.muscleGroup = prescribed.getExercise().getMuscleGroup();
        this.equipment = prescribed.getExercise().getEquipment();
        this.prescribedSets = prescribed.getSets();
        this.prescribedReps = prescribed.getRepetitions();
        this.prescribedRest = prescribed.getRestSeconds();
        this.prescribedLoadValue = prescribed.getLoadValue();
        this.prescribedLoadUnit = prescribed.getLoadUnit();
        this.prescribedNotes = prescribed.getNotes();
    }

    /** Repetições planejadas da série n (só existe dentro das séries prescritas). */
    private Integer plannedFor(int setNumber) {
        return setNumber <= prescribedSets ? prescribedReps : null;
    }

    /** Salva (cria ou atualiza) a série n. Sem lacunas: n vai de 1 até o total + 1. */
    public void saveSet(int setNumber, SetValues values) {
        saveSet(setNumber, values, null);
    }

    /**
     * V14 — idem, com a duração cronometrada (s) opcional. Repetir a mesma série (duplo clique, retry, refresh)
     * atualiza a mesma linha: nunca cria uma série duplicada.
     */
    public void saveSet(int setNumber, SetValues values, Integer durationSeconds) {
        if (setNumber < 1 || setNumber > sets.size() + 1) {
            throw new ConflictException("Registre as séries em ordem: a próxima é a " + (sets.size() + 1) + ".");
        }
        if (setNumber > 50) throw new ConflictException("No máximo 50 séries por exercício.");
        ExecutionSet set;
        if (setNumber <= sets.size()) {
            set = sets.get(setNumber - 1);
            set.apply(values);
        } else {
            set = new ExecutionSet(this, setNumber, plannedFor(setNumber), values);
            sets.add(set);
        }
        set.recordDuration(durationSeconds);
        syncSummary();
    }

    /** Remove a ÚLTIMA série (a numeração continua sem lacunas). Exercício feito precisa de pelo menos uma. */
    public void removeSet(int setNumber) {
        if (sets.isEmpty() || setNumber != sets.size()) {
            throw new ConflictException("Só a última série pode ser removida.");
        }
        if (isDone() && sets.size() == 1) {
            throw new ConflictException("O exercício está registrado com uma série. Desfaça o registro para removê-la.");
        }
        sets.remove(sets.size() - 1);
        syncSummary();
    }

    /** Substitui as séries pela lista informada (atualiza no lugar; não recria números já existentes). */
    public void replaceSets(List<SetValues> values) {
        for (int i = 0; i < values.size(); i++) {
            if (i < sets.size()) sets.get(i).apply(values.get(i));
            else sets.add(new ExecutionSet(this, i + 1, plannedFor(i + 1), values.get(i)));
        }
        while (sets.size() > values.size()) sets.remove(sets.size() - 1);
    }

    /**
     * Contrato anterior à v0.1.2 (só repetições): atualiza as repetições de cada série, preservando carga/RPE/RIR
     * já salvos nas séries existentes; séries novas ficam sem carga (não informada).
     */
    public void mergeReps(Integer[] repsPerSet) {
        List<SetValues> values = new ArrayList<>();
        for (int i = 0; i < repsPerSet.length; i++) {
            SetValues kept = i < sets.size() ? sets.get(i).values() : null;
            values.add(kept == null ? new SetValues(repsPerSet[i], null, null, null, null, null)
                    : new SetValues(repsPerSet[i], kept.loadType(), kept.loadValue(), kept.loadUnit(), kept.rpe(), kept.rir()));
        }
        replaceSets(values);
    }

    /** Ação explícita do aluno: marca como feito com as séries salvas. */
    public void complete(String note) {
        if (sets.isEmpty()) throw new ConflictException("Registre pelo menos uma série antes de concluir o exercício.");
        this.note = note;
        this.completedAt = Instant.now();
        this.skippedAt = null;
        syncSummary();
    }

    /** Pular: não conta como feito; as séries já salvas ficam como rascunho (podem ser retomadas). */
    public void skip() {
        this.performedReps = null;
        this.completedAt = null;
        this.skippedAt = Instant.now();
    }

    /** Desfaz o registro (volta a pendente) enquanto a execução está em andamento. As séries ficam salvas. */
    public void reset() {
        this.performedReps = null;
        this.note = null;
        this.completedAt = null;
        this.skippedAt = null;
    }

    /** Correção auditada de uma execução concluída (ver CorrectionService). */
    void correctSet(int setNumber, SetValues values) {
        sets.get(setNumber - 1).apply(values);
        syncSummary();
    }

    void correctNote(String note) {
        this.note = note;
    }

    private void syncSummary() {
        if (completedAt != null) {
            this.performedReps = sets.stream().map(ExecutionSet::getPerformedReps).toArray(Integer[]::new);
        }
    }

    public ExecutionSet setAt(int setNumber) {
        return setNumber >= 1 && setNumber <= sets.size() ? sets.get(setNumber - 1) : null;
    }

    public boolean isDone() {
        return completedAt != null;
    }

    public boolean isSkipped() {
        return skippedAt != null;
    }

    public int totalReps() {
        if (performedReps == null) return 0;
        int total = 0;
        for (Integer r : performedReps) total += r;
        return total;
    }

    public Long getId() { return id; }
    public WorkoutExecution getExecution() { return execution; }
    public int getPosition() { return position; }
    public Long getExerciseId() { return exerciseId; }
    public String getExerciseName() { return exerciseName; }
    public String getMuscleGroup() { return muscleGroup; }
    public String getEquipment() { return equipment; }
    public int getPrescribedSets() { return prescribedSets; }
    public int getPrescribedReps() { return prescribedReps; }
    public Integer getPrescribedRest() { return prescribedRest; }
    public BigDecimal getPrescribedLoadValue() { return prescribedLoadValue; }
    public LoadUnit getPrescribedLoadUnit() { return prescribedLoadUnit; }
    public String getPrescribedNotes() { return prescribedNotes; }
    public Integer[] getPerformedReps() { return performedReps == null ? null : performedReps.clone(); }
    public String getNote() { return note; }
    public Instant getCompletedAt() { return completedAt; }
    public Instant getSkippedAt() { return skippedAt; }
    public List<ExecutionSet> getSets() { return Collections.unmodifiableList(sets); }
}
