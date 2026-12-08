import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  Check,
  TrendingUp,
  Layers,
  BookmarkPlus,
  X,
  Dumbbell,
  Timer,
  Video,
  Play,
  Pause,
  Wind,
  CheckCircle2,
  ExternalLink,
  Wrench,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Circle,
  Wand2,
  Flame,
} from 'lucide-react';
import { getExerciseVideoUrl, MUSCLE_AREAS } from '../data/exercises';
import {
  adaptExerciseIdsToEquipment,
  isExerciseAvailable,
  RoutineAdaptationSwap,
} from '../data/equipment';
import {
  BlueprintSlot,
  getAvailableSlotOptions,
  WORKOUT_BLUEPRINTS,
} from '../data/blueprints';
import { BreathingState, ExerciseCanvas } from './ExerciseCanvas';
import {
  ExerciseDefinition,
  ExerciseId,
  LoggedExercise,
  MuscleArea,
  WorkoutSession,
  WorkoutSet,
  WorkoutTemplate,
} from '../types';
import {
  addDays,
  formatFullDate,
  generateId,
  getDayLabel,
  getTodayDateString,
  getWeekStrip,
} from '../utils/dates';

interface WorkoutLoggerProps {
  exercises: ExerciseDefinition[];
  exerciseMap: Record<string, ExerciseDefinition>;
  availableEquipmentIds: Set<string>;
  optionalExerciseIds: Set<string>;
  workouts: Record<string, WorkoutSession>;
  onUpdateWorkout: (date: string, session: WorkoutSession) => void;
  customTemplates: WorkoutTemplate[];
  onSaveCustomTemplate: (template: WorkoutTemplate) => void;
  onDeleteCustomTemplate: (templateId: string) => void;
  /** Optional exercise ID jumped from the Exercise Library */
  pendingExerciseId: ExerciseId | null;
  onConsumePendingExercise: () => void;
  onStartRestTimer: () => void;
  onOpenAddExercise: () => void;
  onOpenEquipment: () => void;
}

interface PreviousSetInfo {
  weight: number;
  reps: number;
  date: string;
}

export const WorkoutLogger: React.FC<WorkoutLoggerProps> = ({
  exercises,
  exerciseMap,
  availableEquipmentIds,
  optionalExerciseIds,
  workouts,
  onUpdateWorkout,
  customTemplates,
  onSaveCustomTemplate,
  onDeleteCustomTemplate,
  pendingExerciseId,
  onConsumePendingExercise,
  onStartRestTimer,
  onOpenAddExercise,
  onOpenEquipment,
}) => {
  const today = getTodayDateString();
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [showExercisePicker, setShowExercisePicker] = useState(false);
  const [pickerArea, setPickerArea] = useState<'All' | MuscleArea>('All');
  const [showSaveTemplateModal, setShowSaveTemplateModal] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [templateError, setTemplateError] = useState('');
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);
  const [activeBlueprintId, setActiveBlueprintId] = useState<string | null>(null);
  const [blueprintExpanded, setBlueprintExpanded] = useState(true);
  const [warmupExpanded, setWarmupExpanded] = useState(true);
  const [warmupDoneIds, setWarmupDoneIds] = useState<Record<string, boolean>>({});
  const [slotSelections, setSlotSelections] = useState<Record<string, ExerciseId>>({});
  const [pendingTemplate, setPendingTemplate] = useState<WorkoutTemplate | null>(null);
  const [adaptationSwaps, setAdaptationSwaps] = useState<RoutineAdaptationSwap[]>([]);
  const [demoExerciseId, setDemoExerciseId] = useState<ExerciseId | null>(null);
  const [demoPlaying, setDemoPlaying] = useState(true);
  const [demoSpeed, setDemoSpeed] = useState<number>(1);
  const [demoBreathing, setDemoBreathing] = useState<BreathingState>({
    phase: 'exertion',
    phaseProgress: 0,
    effort: 0,
  });

  const demoExercise = demoExerciseId ? exerciseMap[demoExerciseId] ?? null : null;

  const currentSession: WorkoutSession = workouts[selectedDate] ?? {
    date: selectedDate,
    exercises: [],
    updatedAt: new Date().toISOString(),
  };

  const activeBlueprint = useMemo(
    () => WORKOUT_BLUEPRINTS.find((bp) => bp.id === activeBlueprintId) ?? null,
    [activeBlueprintId]
  );

  // Resolve effective selection per slot synced with today's actual logged exercises
  const resolvedSlotSelections = useMemo(() => {
    if (!activeBlueprint) return {} as Record<string, ExerciseId>;
    const inSession = new Set(currentSession.exercises.map((e) => e.exerciseId));
    const resolved: Record<string, ExerciseId> = {};
    const claimed = new Set<ExerciseId>();

    // First honor explicit picks that are still present in today's session
    for (const slot of activeBlueprint.slots) {
      const picked = slotSelections[slot.id];
      if (picked && inSession.has(picked) && !claimed.has(picked)) {
        resolved[slot.id] = picked;
        claimed.add(picked);
      }
    }

    // Second, match any already-logged exercise in today's session to an unclaimed slot
    for (const slot of activeBlueprint.slots) {
      if (resolved[slot.id]) continue;
      const options = getAvailableSlotOptions(
        slot,
        exercises,
        exerciseMap,
        availableEquipmentIds
      );
      const match = options.find(
        (opt) => inSession.has(opt.id) && !claimed.has(opt.id)
      );
      if (match) {
        resolved[slot.id] = match.id;
        claimed.add(match.id);
      }
    }

    return resolved;
  }, [
    activeBlueprint,
    currentSession.exercises,
    slotSelections,
    exercises,
    exerciseMap,
    availableEquipmentIds,
  ]);

  const blueprintCoverage = useMemo(() => {
    if (!activeBlueprint) {
      return { requiredTotal: 0, requiredCovered: 0, optionalCovered: 0 };
    }
    const requiredSlots = activeBlueprint.slots.filter((s) => s.required);
    const requiredCovered = requiredSlots.filter(
      (s) => Boolean(resolvedSlotSelections[s.id])
    ).length;
    const optionalCovered = activeBlueprint.slots.filter(
      (s) => !s.required && Boolean(resolvedSlotSelections[s.id])
    ).length;
    return {
      requiredTotal: requiredSlots.length,
      requiredCovered,
      optionalCovered,
    };
  }, [activeBlueprint, resolvedSlotSelections]);

  // Lookup most recent previous session for any given exercise strictly before selectedDate
  const getPreviousSets = useMemo(() => {
    const sortedPrevDates = Object.keys(workouts)
      .filter((d) => d < selectedDate)
      .sort((a, b) => (a < b ? 1 : -1));

    return (exerciseId: ExerciseId): PreviousSetInfo[] => {
      for (const date of sortedPrevDates) {
        const session = workouts[date];
        const found = session?.exercises.find((e) => e.exerciseId === exerciseId);
        if (found && found.sets.some((s) => s.completed || s.weight > 0)) {
          return found.sets.map((s) => ({
            weight: s.weight,
            reps: s.reps,
            date,
          }));
        }
      }
      return [];
    };
  }, [workouts, selectedDate]);

  const commitSession = (nextExercises: LoggedExercise[]) => {
    onUpdateWorkout(selectedDate, {
      ...currentSession,
      date: selectedDate,
      exercises: nextExercises,
      updatedAt: new Date().toISOString(),
    });
  };

  const createInitialSetsForExercise = (
    exerciseId: ExerciseId,
    setsOverride?: number
  ): WorkoutSet[] => {
    const def = exerciseMap[exerciseId];
    const prev = getPreviousSets(exerciseId);
    const count =
      setsOverride ?? (prev.length > 0 ? prev.length : def?.defaultSets ?? 3);
    return Array.from({ length: count }, (_, idx) => ({
      id: generateId('set'),
      weight: prev[idx]?.weight ?? prev[prev.length - 1]?.weight ?? 0,
      reps: prev[idx]?.reps ?? def?.defaultReps ?? 10,
      completed: false,
    }));
  };

  const handleAddExercise = (exerciseId: ExerciseId) => {
    const newEntry: LoggedExercise = {
      id: generateId('ex'),
      exerciseId,
      sets: createInitialSetsForExercise(exerciseId),
    };
    commitSession([...currentSession.exercises, newEntry]);
    setShowExercisePicker(false);
  };

  useEffect(() => {
    setActiveTemplateId(null);
    setActiveBlueprintId(null);
    setSlotSelections({});
    setWarmupDoneIds({});
    setPendingTemplate(null);
  }, [selectedDate]);

  // Handle jump from Exercise Library ("Log This Exercise")
  useEffect(() => {
    if (!pendingExerciseId) return;
    const exists = currentSession.exercises.some(
      (e) => e.exerciseId === pendingExerciseId
    );
    if (!exists) {
      const newEntry: LoggedExercise = {
        id: generateId('ex'),
        exerciseId: pendingExerciseId,
        sets: createInitialSetsForExercise(pendingExerciseId),
      };
      commitSession([...currentSession.exercises, newEntry]);
    }
    onConsumePendingExercise();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingExerciseId]);

  const applyTemplate = (
    template: WorkoutTemplate,
    mode: 'replace' | 'append'
  ) => {
    const setsOverride = template.setsPerExercise ?? 3;
    const { adaptedIds, swaps } = adaptExerciseIdsToEquipment(
      template.exerciseIds,
      exercises,
      exerciseMap,
      availableEquipmentIds,
      optionalExerciseIds
    );
    setAdaptationSwaps(swaps);

    if (mode === 'replace') {
      const nextExercises: LoggedExercise[] = adaptedIds.map((exerciseId) => ({
        id: generateId('ex'),
        exerciseId,
        sets: createInitialSetsForExercise(exerciseId, setsOverride),
      }));
      commitSession(nextExercises);
      setActiveTemplateId(template.id);
      setPendingTemplate(null);
      return;
    }

    const existingIds = new Set(
      currentSession.exercises.map((e) => e.exerciseId)
    );
    const additions: LoggedExercise[] = adaptedIds
      .filter((id) => !existingIds.has(id))
      .map((exerciseId) => ({
        id: generateId('ex'),
        exerciseId,
        sets: createInitialSetsForExercise(exerciseId, setsOverride),
      }));

    if (additions.length > 0) {
      commitSession([...currentSession.exercises, ...additions]);
    }
    setActiveTemplateId(template.id);
    setPendingTemplate(null);
  };

  const handleAdaptCurrentSession = () => {
    const { adaptedIds, swaps } = adaptExerciseIdsToEquipment(
      currentSession.exercises.map((e) => e.exerciseId),
      exercises,
      exerciseMap,
      availableEquipmentIds,
      optionalExerciseIds
    );
    const existingById = new Map(
      currentSession.exercises.map((e) => [e.exerciseId, e])
    );
    const nextExercises: LoggedExercise[] = adaptedIds.map((id) => {
      const existing = existingById.get(id);
      if (existing) return existing;
      return {
        id: generateId('ex'),
        exerciseId: id,
        sets: createInitialSetsForExercise(id),
      };
    });
    commitSession(nextExercises);
    setAdaptationSwaps(swaps);
  };

  const handleOpenBlueprint = (blueprintId: string) => {
    if (activeBlueprintId === blueprintId) {
      setBlueprintExpanded((prev) => !prev);
      return;
    }
    // Keep only exercises where user has already entered weight or checked off a set;
    // clear untouched 0-lb draft entries so nothing looks pre-selected.
    const startedExercises = currentSession.exercises.filter((ex) =>
      ex.sets.some((s) => s.completed || s.weight > 0)
    );
    if (startedExercises.length !== currentSession.exercises.length) {
      commitSession(startedExercises);
    }
    setActiveBlueprintId(blueprintId);
    setActiveTemplateId(null);
    setSlotSelections({});
    setBlueprintExpanded(true);
    setPendingTemplate(null);
    setAdaptationSwaps([]);
  };

  const handlePickSlotOption = (slot: BlueprintSlot, exerciseId: ExerciseId) => {
    if (!activeBlueprint) return;
    const currentPick = resolvedSlotSelections[slot.id];

    // Toggle off if clicking the already-selected option for this slot
    if (currentPick === exerciseId) {
      const nextList = currentSession.exercises.filter(
        (ex) => ex.exerciseId !== exerciseId
      );
      commitSession(nextList);
      setSlotSelections((prev) => {
        const copy = { ...prev };
        delete copy[slot.id];
        return copy;
      });
      return;
    }

    const newEntry: LoggedExercise = {
      id: generateId('ex'),
      exerciseId,
      sets: createInitialSetsForExercise(
        exerciseId,
        activeBlueprint.setsPerExercise
      ),
    };

    // If this slot already had a pick, swap it cleanly in place
    if (currentPick) {
      const idx = currentSession.exercises.findIndex(
        (ex) => ex.exerciseId === currentPick
      );
      if (idx >= 0) {
        const nextList = [...currentSession.exercises];
        nextList[idx] = newEntry;
        commitSession(nextList);
      } else {
        commitSession([...currentSession.exercises, newEntry]);
      }
    } else {
      commitSession([...currentSession.exercises, newEntry]);
    }

    setSlotSelections((prev) => ({ ...prev, [slot.id]: exerciseId }));
  };

  const handleAutoFillBlueprint = () => {
    if (!activeBlueprint) return;
    const existingIds = new Set(currentSession.exercises.map((e) => e.exerciseId));
    const additions: LoggedExercise[] = [];
    const nextSelections: Record<string, ExerciseId> = { ...resolvedSlotSelections };

    for (const slot of activeBlueprint.slots) {
      if (!slot.required || nextSelections[slot.id]) continue;
      const options = getAvailableSlotOptions(
        slot,
        exercises,
        exerciseMap,
        availableEquipmentIds
      );
      // Prefer non-optional Core exercises not already claimed
      const pick =
        options.find((opt) => !existingIds.has(opt.id) && !optionalExerciseIds.has(opt.id)) ??
        options.find((opt) => !existingIds.has(opt.id));
      if (pick) {
        existingIds.add(pick.id);
        nextSelections[slot.id] = pick.id;
        additions.push({
          id: generateId('ex'),
          exerciseId: pick.id,
          sets: createInitialSetsForExercise(
            pick.id,
            activeBlueprint.setsPerExercise
          ),
        });
      }
    }

    if (additions.length > 0) {
      commitSession([...currentSession.exercises, ...additions]);
    }
    setSlotSelections(nextSelections);
  };

  const handleLoadTemplate = (template: WorkoutTemplate) => {
    setActiveBlueprintId(null);
    const hasCompletedSets = currentSession.exercises.some((ex) =>
      ex.sets.some((s) => s.completed)
    );

    if (currentSession.exercises.length === 0 || !hasCompletedSets) {
      applyTemplate(template, 'replace');
      return;
    }

    setPendingTemplate(template);
  };

  const handleRemoveExercise = (loggedId: string) => {
    commitSession(currentSession.exercises.filter((e) => e.id !== loggedId));
  };

  const handleAddSet = (loggedId: string) => {
    const next = currentSession.exercises.map((ex) => {
      if (ex.id !== loggedId) return ex;
      const lastSet = ex.sets[ex.sets.length - 1];
      const def = exerciseMap[ex.exerciseId];
      const newSet: WorkoutSet = {
        id: generateId('set'),
        weight: lastSet?.weight ?? 0,
        reps: lastSet?.reps ?? def?.defaultReps ?? 10,
        completed: false,
      };
      return { ...ex, sets: [...ex.sets, newSet] };
    });
    commitSession(next);
  };

  const handleRemoveSet = (loggedId: string, setId: string) => {
    const next = currentSession.exercises.map((ex) => {
      if (ex.id !== loggedId) return ex;
      return { ...ex, sets: ex.sets.filter((s) => s.id !== setId) };
    });
    commitSession(next);
  };

  const handleUpdateSet = (
    loggedId: string,
    setId: string,
    patch: Partial<WorkoutSet>
  ) => {
    const next = currentSession.exercises.map((ex) => {
      if (ex.id !== loggedId) return ex;
      return {
        ...ex,
        sets: ex.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s)),
      };
    });
    commitSession(next);
  };

  const handleSaveTemplateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = templateName.trim();
    if (!trimmed) {
      setTemplateError('Enter a routine name.');
      return;
    }
    const exerciseIds = Array.from(
      new Set(currentSession.exercises.map((ex) => ex.exerciseId))
    );
    if (exerciseIds.length === 0) {
      setTemplateError('Add at least one exercise before saving a routine.');
      return;
    }
    onSaveCustomTemplate({
      id: generateId('tpl'),
      name: trimmed,
      description: `${exerciseIds.length} custom exercises`,
      exerciseIds,
      isCustom: true,
    });
    setTemplateName('');
    setTemplateError('');
    setShowSaveTemplateModal(false);
  };

  const weekDays = useMemo(() => getWeekStrip(selectedDate), [selectedDate]);

  // Session summary metrics
  const sessionStats = useMemo(() => {
    let totalSets = 0;
    let completedSets = 0;
    let totalVolume = 0;
    let prsBeaten = 0;

    currentSession.exercises.forEach((ex) => {
      const prevSets = getPreviousSets(ex.exerciseId);
      ex.sets.forEach((s, idx) => {
        totalSets += 1;
        if (s.completed) {
          completedSets += 1;
          totalVolume += s.weight * s.reps;
        }
        const prev = prevSets[idx] ?? prevSets[prevSets.length - 1];
        if (
          prev &&
          s.reps > 0 &&
          (s.weight > prev.weight || s.weight * s.reps > prev.weight * prev.reps)
        ) {
          prsBeaten += 1;
        }
      });
    });

    return { totalSets, completedSets, totalVolume, prsBeaten };
  }, [currentSession, getPreviousSets]);

  const unavailableInSessionCount = useMemo(() => {
    return currentSession.exercises.filter((ex) => {
      const def = exerciseMap[ex.exerciseId];
      return def ? !isExerciseAvailable(def, availableEquipmentIds) : false;
    }).length;
  }, [currentSession.exercises, exerciseMap, availableEquipmentIds]);

  const pickerExercises = useMemo(() => {
    return exercises
      .filter((ex) => {
        if (!isExerciseAvailable(ex, availableEquipmentIds)) return false;
        if (pickerArea !== 'All' && ex.muscleArea !== pickerArea) return false;
        return true;
      })
      .sort((a, b) => {
        const aOpt = optionalExerciseIds.has(a.id) ? 1 : 0;
        const bOpt = optionalExerciseIds.has(b.id) ? 1 : 0;
        return aOpt - bOpt;
      });
  }, [exercises, pickerArea, availableEquipmentIds, optionalExerciseIds]);

  const claimedBlueprintExerciseIds = useMemo(() => {
    if (!activeBlueprint) return new Set<ExerciseId>();
    return new Set(Object.values(resolvedSlotSelections));
  }, [activeBlueprint, resolvedSlotSelections]);

  const displayedStandaloneExercises = useMemo(() => {
    if (!activeBlueprint) return currentSession.exercises;
    return currentSession.exercises.filter(
      (ex) => !claimedBlueprintExerciseIds.has(ex.exerciseId)
    );
  }, [activeBlueprint, currentSession.exercises, claimedBlueprintExerciseIds]);

  const renderSetRows = (loggedEx: LoggedExercise) => {
    const def = exerciseMap[loggedEx.exerciseId];
    const prevSets = getPreviousSets(loggedEx.exerciseId);
    const repCeiling = def?.repCeiling ?? 12;
    const readyToBumpWeight =
      prevSets.length >= 2 &&
      prevSets.every((s) => s.weight > 0 && s.reps >= repCeiling);

    return (
      <div className="space-y-2.5">
        {readyToBumpWeight && (
          <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            <TrendingUp className="w-3 h-3" />
            Hit {repCeiling}+ reps last time — ready to bump +5–10 lbs!
          </div>
        )}

        <div className="grid grid-cols-12 gap-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
          <div className="col-span-1 text-center">#</div>
          <div className="col-span-4">Weight (lbs)</div>
          <div className="col-span-3">Reps</div>
          <div className="col-span-4 text-right">Done</div>
        </div>

        {loggedEx.sets.map((set, idx) => {
          const prev = prevSets[idx] ?? prevSets[prevSets.length - 1];
          const currentVol = set.weight * set.reps;
          const prevVol = prev ? prev.weight * prev.reps : 0;
          const beatPrev =
            Boolean(prev) &&
            set.reps > 0 &&
            (set.weight > prev.weight || currentVol > prevVol);

          return (
            <div
              key={set.id}
              className={`rounded-xl p-2 border transition-colors ${
                beatPrev
                  ? 'bg-emerald-500/10 border-emerald-500/45'
                  : set.completed
                    ? 'bg-cyan-500/5 border-cyan-500/30'
                    : 'bg-[#09090b] border-[#27272a]'
              }`}
            >
              <div className="grid grid-cols-12 gap-2 items-center">
                <div className="col-span-1 text-center text-xs font-bold text-zinc-400 tabular-nums">
                  {idx + 1}
                </div>

                <div className="col-span-4">
                  <input
                    type="number"
                    min={0}
                    max={2000}
                    step="2.5"
                    inputMode="decimal"
                    aria-label={`Set ${idx + 1} weight in pounds`}
                    value={set.weight === 0 ? '' : set.weight}
                    placeholder="0"
                    onChange={(e) => {
                      const raw = e.target.value;
                      const val = raw === '' ? 0 : Math.max(0, Number(raw));
                      if (!Number.isNaN(val)) {
                        handleUpdateSet(loggedEx.id, set.id, { weight: val });
                      }
                    }}
                    className="w-full px-2.5 py-2 rounded-lg bg-[#18181b] border border-[#27272a] text-sm font-semibold text-white tabular-nums focus:outline-none focus:border-cyan-500"
                  />
                </div>

                <div className="col-span-3">
                  <input
                    type="number"
                    min={0}
                    max={200}
                    inputMode="numeric"
                    aria-label={`Set ${idx + 1} reps`}
                    value={set.reps === 0 ? '' : set.reps}
                    placeholder="0"
                    onChange={(e) => {
                      const raw = e.target.value;
                      const val = raw === '' ? 0 : Math.max(0, parseInt(raw, 10));
                      if (!Number.isNaN(val)) {
                        handleUpdateSet(loggedEx.id, set.id, { reps: val });
                      }
                    }}
                    className="w-full px-2.5 py-2 rounded-lg bg-[#18181b] border border-[#27272a] text-sm font-semibold text-white tabular-nums focus:outline-none focus:border-cyan-500"
                  />
                </div>

                <div className="col-span-4 flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      handleUpdateSet(loggedEx.id, set.id, {
                        completed: !set.completed,
                      });
                    }}
                    aria-label={
                      set.completed
                        ? `Mark set ${idx + 1} incomplete`
                        : `Mark set ${idx + 1} complete`
                    }
                    className={`h-9 w-9 rounded-lg flex items-center justify-center border transition active:scale-95 ${
                      set.completed
                        ? 'bg-emerald-500 border-emerald-400 text-zinc-950'
                        : 'bg-[#18181b] border-[#27272a] text-zinc-400 hover:border-zinc-500'
                    }`}
                  >
                    <Check className="w-4 h-4 stroke-[2.75]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRemoveSet(loggedEx.id, set.id)}
                    disabled={loggedEx.sets.length <= 1}
                    aria-label={`Remove set ${idx + 1}`}
                    className="h-9 w-8 rounded-lg flex items-center justify-center text-zinc-500 hover:text-red-400 hover:bg-red-500/10 disabled:opacity-25 disabled:pointer-events-none transition"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="mt-1.5 pl-1 flex items-center justify-between gap-2 text-[11px]">
                {prev ? (
                  <span
                    className={`font-medium tabular-nums ${
                      beatPrev ? 'text-emerald-300' : 'text-zinc-400'
                    }`}
                  >
                    Last: {prev.weight} lbs × {prev.reps}
                  </span>
                ) : (
                  <span className="text-zinc-500">First recorded session</span>
                )}

                {beatPrev && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-semibold">
                    <TrendingUp className="w-3 h-3" />
                    Beat Previous!
                  </span>
                )}
              </div>
            </div>
          );
        })}

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => handleAddSet(loggedEx.id)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#09090b] hover:bg-zinc-800 border border-[#27272a] text-xs font-semibold text-zinc-200 transition"
          >
            <Plus className="w-3.5 h-3.5 text-cyan-400" />
            Add Set
          </button>

          <button
            type="button"
            onClick={onStartRestTimer}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-xs font-semibold text-cyan-300 transition"
          >
            <Timer className="w-3.5 h-3.5" />
            Start Rest Timer
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5 pb-16">
      {/* Header + Date Picker */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Workout Logger
          </h1>
          <p className="text-sm text-zinc-400 mt-0.5">
            {formatFullDate(selectedDate)}
            {selectedDate === today && (
              <span className="ml-2 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                Today
              </span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:flex-initial">
            <Calendar className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) setSelectedDate(e.target.value);
              }}
              aria-label="Select workout date"
              className="w-full sm:w-auto pl-9 pr-3 py-2 rounded-xl bg-[#18181b] border border-[#27272a] text-sm text-white focus:outline-none focus:border-cyan-500"
            />
          </div>
          {selectedDate !== today && (
            <button
              type="button"
              onClick={() => setSelectedDate(today)}
              className="px-3 py-2 rounded-xl bg-cyan-500/15 border border-cyan-500/40 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/25 transition shrink-0"
            >
              Today
            </button>
          )}
        </div>
      </div>

      {/* Visual Calendar Strip */}
      <div className="bg-[#18181b] border border-[#27272a] rounded-2xl p-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedDate(addDays(selectedDate, -7))}
            aria-label="Previous week"
            className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800 transition shrink-0"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="grid grid-cols-7 gap-1.5 flex-1 min-w-0">
            {weekDays.map((dateStr) => {
              const { weekday, dayNum } = getDayLabel(dateStr);
              const isSelected = dateStr === selectedDate;
              const isToday = dateStr === today;
              const session = workouts[dateStr];
              const hasLoggedWorkout =
                session &&
                session.exercises.some((ex) =>
                  ex.sets.some((s) => s.completed || (s.weight > 0 && s.reps > 0))
                );

              return (
                <button
                  key={dateStr}
                  type="button"
                  onClick={() => setSelectedDate(dateStr)}
                  className={`flex flex-col items-center justify-center py-2 rounded-xl border transition min-w-0 ${
                    isSelected
                      ? 'bg-cyan-500/15 border-cyan-500/60 text-white'
                      : isToday
                        ? 'bg-[#09090b] border-zinc-700 text-zinc-200'
                        : 'bg-[#09090b]/60 border-transparent text-zinc-400 hover:border-[#27272a] hover:text-zinc-200'
                  }`}
                >
                  <span className="text-[10px] uppercase tracking-wider font-medium opacity-75">
                    {weekday.slice(0, 2)}
                  </span>
                  <span className="text-sm font-bold tabular-nums mt-0.5">
                    {dayNum}
                  </span>
                  <span
                    className={`w-1.5 h-1.5 rounded-full mt-1 ${
                      hasLoggedWorkout ? 'bg-emerald-400' : 'bg-transparent'
                    }`}
                  />
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setSelectedDate(addDays(selectedDate, 7))}
            aria-label="Next week"
            className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800 transition shrink-0"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Session KPI Summary */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
        <div className="rounded-xl bg-[#18181b] border border-[#27272a] p-3">
          <div className="text-[11px] text-zinc-400 font-medium">Completed Sets</div>
          <div className="text-lg font-bold text-white tabular-nums mt-0.5">
            {sessionStats.completedSets}
            <span className="text-xs text-zinc-500 font-normal">
              /{sessionStats.totalSets}
            </span>
          </div>
        </div>
        <div className="rounded-xl bg-[#18181b] border border-[#27272a] p-3">
          <div className="text-[11px] text-zinc-400 font-medium">Total Volume</div>
          <div className="text-lg font-bold text-cyan-300 tabular-nums mt-0.5">
            {sessionStats.totalVolume.toLocaleString()}
            <span className="text-xs text-zinc-500 font-normal ml-1">lbs</span>
          </div>
        </div>
        <div className="rounded-xl bg-[#18181b] border border-[#27272a] p-3">
          <div className="text-[11px] text-zinc-400 font-medium">Overload Wins</div>
          <div className="text-lg font-bold text-emerald-400 tabular-nums mt-0.5 flex items-center gap-1">
            <TrendingUp className="w-4 h-4 shrink-0" />
            {sessionStats.prsBeaten}
          </div>
        </div>
      </div>

      {/* Guided Workout Plans & Custom Routines */}
      <div className="bg-[#18181b] border border-[#27272a] rounded-2xl p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-white">
              Guided Workout Plans
            </h2>
            <button
              type="button"
              onClick={onOpenEquipment}
              className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#09090b] border border-[#27272a] hover:border-cyan-500/40 text-[10px] font-medium text-zinc-400 hover:text-cyan-300 transition"
            >
              <Wrench className="w-2.5 h-2.5" />
              Options match My Gym
            </button>
          </div>
          {currentSession.exercises.length > 0 && (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowSaveTemplateModal(true)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-400 hover:text-cyan-300 transition"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                Save as Routine
              </button>
              <button
                type="button"
                onClick={() => {
                  commitSession([]);
                  setActiveTemplateId(null);
                  setSlotSelections({});
                  setPendingTemplate(null);
                }}
                className="text-xs font-medium text-zinc-500 hover:text-rose-400 transition"
              >
                Clear
              </button>
            </div>
          )}
        </div>

        {/* Blueprint Chips (Opens focus slots — NEVER pre-selects exercises for you) */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {WORKOUT_BLUEPRINTS.map((bp) => {
            const isSelected = activeBlueprintId === bp.id;
            const reqCount = bp.slots.filter((s) => s.required).length;
            return (
              <button
                key={bp.id}
                type="button"
                onClick={() => handleOpenBlueprint(bp.id)}
                className={`shrink-0 px-3.5 py-2 rounded-xl border text-left transition ${
                  isSelected
                    ? 'bg-cyan-500/15 border-cyan-500/60 shadow-[0_0_12px_rgba(6,182,212,0.15)]'
                    : 'bg-[#09090b] border-[#27272a] hover:border-cyan-500/40'
                }`}
              >
                <div
                  className={`text-xs font-semibold ${
                    isSelected ? 'text-cyan-200' : 'text-zinc-100'
                  }`}
                >
                  {bp.name}
                </div>
                <div className="text-[10px] text-zinc-400">
                  {bp.setsPerExercise} sets · {reqCount} focus areas
                </div>
              </button>
            );
          })}

          {/* User-saved Custom Routines */}
          {customTemplates.map((tpl) => {
            const isSelected =
              activeTemplateId === tpl.id && currentSession.exercises.length > 0;
            return (
              <div
                key={tpl.id}
                className={`shrink-0 flex items-center rounded-xl border transition overflow-hidden ${
                  isSelected
                    ? 'bg-emerald-500/15 border-emerald-500/60'
                    : 'bg-[#09090b] border-[#27272a] hover:border-emerald-500/40'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleLoadTemplate(tpl)}
                  className="px-3.5 py-2 text-left"
                >
                  <div
                    className={`text-xs font-semibold ${
                      isSelected ? 'text-emerald-200' : 'text-zinc-100'
                    }`}
                  >
                    {tpl.name}
                  </div>
                  <div className="text-[10px] text-zinc-400">
                    Custom · {tpl.exerciseIds.length} exercises
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteCustomTemplate(tpl.id)}
                  aria-label={`Delete ${tpl.name} routine`}
                  className="px-2 py-2 text-zinc-500 hover:text-red-400 border-l border-[#27272a] transition"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Interactive Focus-Area Slot Picker */}
        {activeBlueprint && (
          <div className="rounded-2xl bg-[#09090b] border border-cyan-500/30 overflow-hidden">
            {/* Blueprint Header & Coverage Meter */}
            <div className="px-4 py-3 border-b border-[#27272a] flex flex-wrap items-center justify-between gap-2 bg-zinc-900/60">
              <button
                type="button"
                onClick={() => setBlueprintExpanded((e) => !e)}
                className="flex items-center gap-2 text-left min-w-0"
              >
                {blueprintCoverage.requiredCovered >=
                blueprintCoverage.requiredTotal ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <Layers className="w-4 h-4 text-cyan-400 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-white flex items-center gap-2 flex-wrap">
                    <span>{activeBlueprint.name} — Pick Your Exercises</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold tabular-nums ${
                        blueprintCoverage.requiredCovered >=
                        blueprintCoverage.requiredTotal
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                      }`}
                    >
                      {blueprintCoverage.requiredCovered}/
                      {blueprintCoverage.requiredTotal} Required Covered
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    {blueprintCoverage.requiredCovered >=
                    blueprintCoverage.requiredTotal
                      ? 'All mandatory muscle heads & areas covered — ready to train!'
                      : 'Choose 1 option in each required area below. Multi-head muscles require distinct movements.'}
                  </p>
                </div>
              </button>

              <div className="flex items-center gap-1.5 shrink-0">
                {blueprintCoverage.requiredCovered <
                  blueprintCoverage.requiredTotal && (
                  <button
                    type="button"
                    onClick={handleAutoFillBlueprint}
                    title="Optional shortcut to auto-pick remaining required areas"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-semibold transition"
                  >
                    <Wand2 className="w-3 h-3 text-cyan-400" />
                    Auto-Pick Remaining
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setBlueprintExpanded((e) => !e)}
                  aria-label={blueprintExpanded ? 'Collapse plan' : 'Expand plan'}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
                >
                  {blueprintExpanded ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Progress Bar */}
            <div className="h-1 w-full bg-zinc-800">
              <div
                className="h-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all duration-300"
                style={{
                  width: `${
                    blueprintCoverage.requiredTotal > 0
                      ? Math.round(
                          (blueprintCoverage.requiredCovered /
                            blueprintCoverage.requiredTotal) *
                            100
                        )
                      : 0
                  }%`,
                }}
              />
            </div>

            {blueprintExpanded && (
              <div className="p-3 sm:p-4 space-y-2.5">
                {/* Step 0: Pre-Workout Warm-Up Checklist */}
                {activeBlueprint.warmup.length > 0 && (() => {
                  const doneCount = activeBlueprint.warmup.filter(
                    (w) => warmupDoneIds[w.id]
                  ).length;
                  const allWarmupDone = doneCount === activeBlueprint.warmup.length;
                  return (
                    <div
                      className={`rounded-xl border overflow-hidden transition ${
                        allWarmupDone
                          ? 'bg-emerald-500/5 border-emerald-500/35'
                          : 'bg-amber-500/5 border-amber-500/30'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setWarmupExpanded((v) => !v)}
                        className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Flame
                            className={`w-4 h-4 shrink-0 ${
                              allWarmupDone ? 'text-emerald-400' : 'text-amber-400'
                            }`}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs sm:text-sm font-bold text-white">
                                Pre-Workout Warm-Up (5–8 min)
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold tabular-nums ${
                                  allWarmupDone
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : 'bg-amber-500/20 text-amber-300'
                                }`}
                              >
                                {doneCount}/{activeBlueprint.warmup.length} Done
                              </span>
                            </div>
                            <p className="text-[11px] text-zinc-400">
                              {allWarmupDone
                                ? 'Joints warmed up & primed — time to lift!'
                                : 'Complete before your first working set to protect joints & boost strength.'}
                            </p>
                          </div>
                        </div>
                        {warmupExpanded ? (
                          <ChevronUp className="w-4 h-4 text-zinc-400 shrink-0" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0" />
                        )}
                      </button>

                      {warmupExpanded && (
                        <div className="px-3 pb-3 pt-1 space-y-1.5 border-t border-[#27272a]/70">
                          {activeBlueprint.warmup.map((step) => {
                            const checked = Boolean(warmupDoneIds[step.id]);
                            return (
                              <div
                                key={step.id}
                                className={`flex items-start justify-between gap-2.5 p-2.5 rounded-lg border transition ${
                                  checked
                                    ? 'bg-[#09090b]/50 border-emerald-500/25 opacity-75'
                                    : 'bg-[#09090b] border-[#27272a]'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    setWarmupDoneIds((prev) => ({
                                      ...prev,
                                      [step.id]: !prev[step.id],
                                    }))
                                  }
                                  className="flex items-start gap-2.5 text-left flex-1 min-w-0"
                                >
                                  <span
                                    className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border shrink-0 transition ${
                                      checked
                                        ? 'bg-emerald-500 border-emerald-400 text-zinc-950'
                                        : 'border-zinc-600 text-transparent'
                                    }`}
                                  >
                                    <Check className="w-3 h-3 stroke-[3]" />
                                  </span>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span
                                        className={`text-xs font-semibold ${
                                          checked
                                            ? 'line-through text-zinc-500'
                                            : 'text-zinc-100'
                                        }`}
                                      >
                                        {step.title}
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-zinc-800 text-cyan-300">
                                        {step.durationOrReps}
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                                      {step.cue}
                                    </p>
                                  </div>
                                </button>

                                {step.previewExerciseId &&
                                  exerciseMap[step.previewExerciseId] && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setDemoExerciseId(
                                          step.previewExerciseId ?? null
                                        );
                                        setDemoPlaying(true);
                                        setDemoSpeed(1);
                                      }}
                                      aria-label={`Preview ${step.title}`}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-300 text-[10px] font-semibold shrink-0"
                                    >
                                      <Video className="w-3 h-3" />
                                      Demo
                                    </button>
                                  )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {activeBlueprint.slots.map((slot) => {
                  const selectedId = resolvedSlotSelections[slot.id];
                  const options = getAvailableSlotOptions(
                    slot,
                    exercises,
                    exerciseMap,
                    availableEquipmentIds
                  );
                  const claimedByOtherSlots = new Set(
                    Object.entries(resolvedSlotSelections)
                      .filter(([sId]) => sId !== slot.id)
                      .map(([, exId]) => exId)
                  );

                  return (
                    <div
                      key={slot.id}
                      className={`rounded-xl p-3 border transition ${
                        selectedId
                          ? 'bg-emerald-500/5 border-emerald-500/35'
                          : slot.required
                            ? 'bg-[#18181b] border-[#27272a]'
                            : 'bg-[#18181b]/60 border-[#27272a]/70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="flex items-start gap-2 min-w-0">
                          {selectedId ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                          ) : (
                            <Circle
                              className={`w-4 h-4 shrink-0 mt-0.5 ${
                                slot.required ? 'text-cyan-400/70' : 'text-zinc-600'
                              }`}
                            />
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs sm:text-sm font-semibold text-white">
                                {slot.title}
                              </span>
                              {slot.partLabel && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                                  {slot.partLabel}
                                </span>
                              )}
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                  selectedId
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : slot.required
                                      ? 'bg-amber-500/15 text-amber-300'
                                      : 'bg-zinc-800 text-zinc-400'
                                }`}
                              >
                                {selectedId
                                  ? 'Covered'
                                  : slot.required
                                    ? 'Required'
                                    : 'Optional'}
                              </span>
                            </div>
                            <p className="text-[11px] text-zinc-400 mt-0.5">
                              {slot.subFocus}
                            </p>
                          </div>
                        </div>
                      </div>

                      {options.length === 0 ? (
                        <div className="pl-6 text-[11px] text-amber-300 flex items-center gap-2">
                          <span>No enabled gear for this area.</span>
                          <button
                            type="button"
                            onClick={onOpenEquipment}
                            className="underline font-semibold"
                          >
                            Update My Gym
                          </button>
                        </div>
                      ) : (
                        <div className="pl-6 flex flex-wrap gap-1.5">
                          {options.map((opt) => {
                            const isPicked = selectedId === opt.id;
                            const usedElsewhere = claimedByOtherSlots.has(opt.id);
                            return (
                              <div
                                key={opt.id}
                                className={`inline-flex items-center rounded-xl border transition overflow-hidden ${
                                  isPicked
                                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                                    : usedElsewhere
                                      ? 'bg-[#09090b] border-[#27272a] opacity-40'
                                      : 'bg-[#09090b] border-[#27272a] hover:border-cyan-500/50 text-zinc-200'
                                }`}
                              >
                                <button
                                  type="button"
                                  disabled={usedElsewhere}
                                  onClick={() => handlePickSlotOption(slot, opt.id)}
                                  title={
                                    usedElsewhere
                                      ? 'Already chosen in another slot — pick a different variation to cover both areas'
                                      : opt.equipment
                                  }
                                  className="px-2.5 py-1.5 text-left flex items-center gap-1.5 disabled:cursor-not-allowed"
                                >
                                  {isPicked && (
                                    <Check className="w-3 h-3 text-emerald-300 stroke-[3] shrink-0" />
                                  )}
                                  <span className="text-xs font-semibold">
                                    {opt.shortName}
                                  </span>
                                  <span className="text-[10px] text-zinc-500 hidden sm:inline">
                                    · {opt.brand === 'Nautilus Instinct' ? 'Nautilus' : opt.brand === 'Matrix Functional Trainer' ? 'Cable' : opt.brand}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDemoExerciseId(opt.id);
                                    setDemoPlaying(true);
                                    setDemoSpeed(1);
                                  }}
                                  aria-label={`Preview ${opt.name}`}
                                  title="Preview form video"
                                  className="px-1.5 py-1.5 border-l border-[#27272a]/80 text-zinc-500 hover:text-cyan-300 transition"
                                >
                                  <Video className="w-3 h-3" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Inline Set Logger right inside this Focus Slot once picked (zero duplicate list below!) */}
                      {selectedId && (() => {
                        const matchedLogged = currentSession.exercises.find(
                          (ex) => ex.exerciseId === selectedId
                        );
                        if (!matchedLogged) return null;
                        const selectedDef = exerciseMap[selectedId];
                        return (
                          <div className="mt-3 pt-3 border-t border-[#27272a] space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <span className="text-xs font-semibold text-emerald-300">
                                  Logging: {selectedDef?.name ?? selectedId}
                                </span>
                                <span className="text-[11px] text-zinc-500 ml-2 hidden sm:inline">
                                  {selectedDef?.equipment}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setDemoExerciseId(selectedId);
                                  setDemoPlaying(true);
                                  setDemoSpeed(1);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-300 text-[11px] font-semibold shrink-0"
                              >
                                <Video className="w-3 h-3" />
                                Video
                              </button>
                            </div>
                            {renderSetRows(matchedLogged)}
                          </div>
                        );
                      })()}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {adaptationSwaps.length > 0 && (
          <div className="rounded-xl bg-cyan-500/10 border border-cyan-500/35 px-3 py-2.5 flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 text-xs text-cyan-200">
              <Sparkles className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold">Adapted to your gym equipment: </span>
                {adaptationSwaps
                  .map((s) =>
                    s.toName
                      ? `${s.fromName} → ${s.toName}`
                      : `Skipped ${s.fromName} (no substitute)`
                  )
                  .join(' · ')}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAdaptationSwaps([])}
              aria-label="Dismiss adaptation note"
              className="text-cyan-400 hover:text-white shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {unavailableInSessionCount > 0 && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p className="text-xs text-amber-200">
              <strong>{unavailableInSessionCount}</strong>{' '}
              {unavailableInSessionCount === 1 ? 'exercise uses' : 'exercises use'}{' '}
              equipment currently marked unavailable in <strong>My Gym</strong>.
            </p>
            <button
              type="button"
              onClick={handleAdaptCurrentSession}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-semibold shrink-0 transition"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Auto-Swap to Available Gear
            </button>
          </div>
        )}

        {pendingTemplate && (
          <div className="rounded-xl bg-[#09090b] border border-cyan-500/40 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <p className="text-xs text-zinc-200">
              You have completed sets today. Load{' '}
              <strong className="text-cyan-300">{pendingTemplate.name}</strong>?
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => applyTemplate(pendingTemplate, 'replace')}
                className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-zinc-950 text-xs font-semibold transition"
              >
                Replace Workout
              </button>
              <button
                type="button"
                onClick={() => applyTemplate(pendingTemplate, 'append')}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold transition"
              >
                Add Missing
              </button>
              <button
                type="button"
                onClick={() => setPendingTemplate(null)}
                className="px-2.5 py-1.5 rounded-lg text-zinc-400 hover:text-white text-xs"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Standalone / Extra Exercises List (Zero duplicates when a Guided Plan is open) */}
      {!activeBlueprint && currentSession.exercises.length === 0 ? (
        <div className="rounded-2xl bg-[#18181b] border border-dashed border-[#27272a] p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center mx-auto">
            <Dumbbell className="w-6 h-6 text-cyan-400" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-white">
              No exercises logged for this date
            </h3>
            <p className="text-sm text-zinc-400 mt-1 max-w-sm mx-auto">
              Tap a Guided Workout Plan above to pick options for each focus area, or add any individual exercise below.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowExercisePicker(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-zinc-950 font-semibold text-sm transition"
          >
            <Plus className="w-4 h-4" />
            Add Exercise
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {activeBlueprint && displayedStandaloneExercises.length > 0 && (
            <div className="flex items-center justify-between px-1">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Extra Exercises Added ({displayedStandaloneExercises.length})
              </h3>
            </div>
          )}

          {displayedStandaloneExercises.map((loggedEx) => {
            const def = exerciseMap[loggedEx.exerciseId];

            return (
              <div
                key={loggedEx.id}
                className="rounded-2xl bg-[#18181b] border border-[#27272a] overflow-hidden"
              >
                {/* Exercise Card Header */}
                <div className="flex items-start justify-between gap-3 px-4 py-3.5 border-b border-[#27272a] bg-zinc-900/80">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-semibold text-white text-base">
                        {def?.name ?? loggedEx.exerciseId}
                      </h3>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-zinc-800 text-zinc-300">
                        {def?.muscleArea ?? def?.category}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 mt-0.5 truncate">
                      {def?.equipment}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setDemoExerciseId(loggedEx.exerciseId);
                        setDemoPlaying(true);
                        setDemoSpeed(1);
                      }}
                      aria-label={`Watch how to do ${def?.name ?? 'exercise'}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-300 text-xs font-semibold active:scale-95 transition"
                    >
                      <Video className="w-3.5 h-3.5" />
                      <span>Video</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveExercise(loggedEx.id)}
                      aria-label={`Remove ${def?.name ?? 'exercise'}`}
                      className="p-2 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10 transition"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Sets Table */}
                <div className="p-3 sm:p-4">{renderSetRows(loggedEx)}</div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => setShowExercisePicker(true)}
            className="w-full py-3.5 rounded-2xl bg-[#18181b] hover:bg-zinc-800/80 border border-dashed border-cyan-500/40 text-cyan-300 font-semibold text-sm inline-flex items-center justify-center gap-2 transition"
          >
            <Plus className="w-4 h-4" />
            Add Extra Exercise from Library
          </button>
        </div>
      )}

      {/* Exercise Picker Modal */}
      {showExercisePicker && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setShowExercisePicker(false)}
        >
          <div
            className="w-full sm:max-w-lg max-h-[82vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#18181b] border border-[#27272a] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#27272a]">
              <h3 className="font-bold text-white">Add Exercise</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowExercisePicker(false);
                    onOpenAddExercise();
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 text-xs font-semibold transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Exercise
                </button>
                <button
                  type="button"
                  onClick={() => setShowExercisePicker(false)}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 px-4 py-2.5 border-b border-[#27272a] overflow-x-auto no-scrollbar">
              {(['All', ...MUSCLE_AREAS] as const).map((area) => (
                <button
                  key={area}
                  type="button"
                  onClick={() => setPickerArea(area)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition ${
                    pickerArea === area
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                      : 'bg-[#09090b] text-zinc-400 border border-[#27272a]'
                  }`}
                >
                  {area}
                </button>
              ))}
            </div>

            <div className="overflow-y-auto p-3 space-y-2">
              {pickerExercises.length === 0 ? (
                <div className="p-6 text-center text-xs text-zinc-400">
                  No exercises available in this muscle area for your enabled equipment.
                </div>
              ) : (
                pickerExercises.map((ex) => {
                  const isOpt = optionalExerciseIds.has(ex.id);
                  return (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => handleAddExercise(ex.id)}
                      className="w-full flex items-center justify-between gap-3 p-3 rounded-xl bg-[#09090b] hover:bg-zinc-800/80 border border-[#27272a] hover:border-cyan-500/40 text-left transition"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-semibold text-white">
                            {ex.name}
                          </span>
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-zinc-800 text-zinc-300">
                            {ex.muscleArea}
                          </span>
                          {isOpt && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                              Optional
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-400 truncate mt-0.5">
                          {ex.equipment}
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-cyan-500/15 text-cyan-300 text-xs font-semibold shrink-0">
                        + Add
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Save Custom Template Modal */}
      {showSaveTemplateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setShowSaveTemplateModal(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[#18181b] border border-[#27272a] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-white">Save Custom Routine</h3>
              <button
                type="button"
                onClick={() => setShowSaveTemplateModal(false)}
                className="p-1 text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveTemplateSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Routine Name
                </label>
                <input
                  type="text"
                  value={templateName}
                  onChange={(e) => {
                    setTemplateName(e.target.value);
                    setTemplateError('');
                  }}
                  placeholder="e.g. Push Focus A"
                  maxLength={40}
                  className="w-full px-3 py-2 rounded-xl bg-[#09090b] border border-[#27272a] text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-cyan-500"
                />
                {templateError && (
                  <p className="text-xs text-red-400 mt-1">{templateError}</p>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSaveTemplateModal(false)}
                  className="px-3.5 py-2 rounded-xl bg-zinc-800 text-xs font-semibold text-zinc-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-xs font-semibold text-zinc-950"
                >
                  Save Routine
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* How-To Animated Demo & Video Tutorial Modal */}
      {demoExercise && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setDemoExerciseId(null)}
        >
          <div
            className="w-full sm:max-w-lg max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#18181b] border border-[#27272a] overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 px-4 py-3.5 border-b border-[#27272a]">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-bold text-white text-base">
                    {demoExercise.name}
                  </h3>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                    {demoExercise.posture}
                  </span>
                </div>
                <p className="text-xs text-zinc-400 mt-0.5 truncate">
                  {demoExercise.equipment}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDemoExerciseId(null)}
                aria-label="Close form demo"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="overflow-y-auto p-4 space-y-4">
              {/* 60fps Animated Demo */}
              <ExerciseCanvas
                exercise={demoExercise}
                isPlaying={demoPlaying}
                speed={demoSpeed}
                onPhaseUpdate={setDemoBreathing}
              />

              {/* Live Breathing Cue */}
              <div className="rounded-xl bg-[#09090b] border border-[#27272a] p-2.5">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-1.5">
                    <Wind
                      className={`w-3.5 h-3.5 ${
                        demoBreathing.phase === 'exertion'
                          ? 'text-cyan-400'
                          : 'text-emerald-400'
                      }`}
                    />
                    <span
                      className={`text-xs font-semibold ${
                        demoBreathing.phase === 'exertion'
                          ? 'text-cyan-300'
                          : 'text-emerald-300'
                      }`}
                    >
                      {demoBreathing.phase === 'exertion'
                        ? 'Exhale (Push/Pull)'
                        : 'Inhale (Controlled Return)'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setDemoPlaying((p) => !p)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500 text-zinc-950 text-[11px] font-semibold"
                    >
                      {demoPlaying ? (
                        <>
                          <Pause className="w-3 h-3 fill-current" />
                          Pause
                        </>
                      ) : (
                        <>
                          <Play className="w-3 h-3 fill-current" />
                          Play
                        </>
                      )}
                    </button>
                    {([0.5, 1, 1.5] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setDemoSpeed(s)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-semibold tabular-nums ${
                          demoSpeed === s
                            ? 'bg-zinc-800 text-cyan-300 border border-cyan-500/40'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {s}x
                      </button>
                    ))}
                  </div>
                </div>
                <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      demoBreathing.phase === 'exertion'
                        ? 'bg-gradient-to-r from-cyan-500 to-emerald-400'
                        : 'bg-gradient-to-r from-emerald-500/80 to-cyan-500/60'
                    }`}
                    style={{
                      width: `${Math.max(4, Math.min(100, demoBreathing.phaseProgress * 100))}%`,
                    }}
                  />
                </div>
              </div>

              {/* Target Muscles */}
              <div className="flex flex-wrap gap-1.5">
                {demoExercise.primaryMuscles.map((m) => (
                  <span
                    key={m}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                  >
                    {m}
                  </span>
                ))}
                {demoExercise.secondaryMuscles.map((m) => (
                  <span
                    key={m}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium bg-cyan-500/10 text-cyan-300 border border-cyan-500/25"
                  >
                    {m}
                  </span>
                ))}
              </div>

              {/* Form Cues */}
              <ul className="space-y-2">
                {demoExercise.cues.map((cue, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2 text-xs sm:text-sm text-zinc-300 leading-relaxed"
                  >
                    <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                    <span>{cue}</span>
                  </li>
                ))}
              </ul>

              {/* Watch Real Video Tutorial on YouTube */}
              <a
                href={getExerciseVideoUrl(demoExercise)}
                target="_blank"
                rel="noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 font-semibold text-sm transition"
              >
                <Video className="w-4 h-4" />
                Watch Real Video Tutorial on YouTube
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
