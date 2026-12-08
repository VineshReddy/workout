import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import {
  Scale,
  TrendingUp,
  TrendingDown,
  Dumbbell,
  CheckSquare,
  Plus,
  Trash2,
  Activity,
  Flame,
  Target,
  ChevronDown,
  ChevronUp,
  RotateCcw,
} from 'lucide-react';
import {
  AppSettings,
  BodyWeightEntry,
  DailyNutritionLog,
  ExerciseDefinition,
  ExerciseId,
  TaskItem,
  WorkoutSession,
} from '../types';
import {
  addDays,
  formatShortDate,
  generateId,
  getTodayDateString,
  isWithinLast7Days,
} from '../utils/dates';

interface DashboardProps {
  exercises: ExerciseDefinition[];
  workouts: Record<string, WorkoutSession>;
  bodyWeights: BodyWeightEntry[];
  tasks: TaskItem[];
  nutritionLogs: Record<string, DailyNutritionLog>;
  settings: AppSettings;
  onAddBodyWeight: (entry: BodyWeightEntry) => void;
  onDeleteBodyWeight: (id: string) => void;
  onUpdateNutrition: (date: string, log: DailyNutritionLog) => void;
  onQuickNavigate: (tab: 'exercises' | 'workout' | 'tasks') => void;
}

type DateRangeOption = '30D' | '90D' | 'All';
type StrengthMetric = 'maxWeight' | 'totalVolume';

const QUICK_FUEL_PRESETS = [
  { label: '+Growth Shake', calories: 580, protein: 38 },
  { label: '+Protein Meal', calories: 500, protein: 35 },
  { label: '+Quick Snack', calories: 250, protein: 15 },
] as const;

export const Dashboard: React.FC<DashboardProps> = ({
  exercises,
  workouts,
  bodyWeights,
  tasks,
  nutritionLogs,
  settings,
  onAddBodyWeight,
  onDeleteBodyWeight,
  onUpdateNutrition,
  onQuickNavigate,
}) => {
  const today = getTodayDateString();

  // Body weight quick input state
  const [weightInput, setWeightInput] = useState('');
  const [weightDate, setWeightDate] = useState(today);
  const [weightNote, setWeightNote] = useState('');
  const [weightError, setWeightError] = useState('');

  // Custom nutrition quick add
  const [calInput, setCalInput] = useState('');
  const [proteinInput, setProteinInput] = useState('');

  // Roadmap collapsible
  const [roadmapOpen, setRoadmapOpen] = useState(false);

  // Chart controls
  const [weightRange, setWeightRange] = useState<DateRangeOption>('30D');
  const [selectedExerciseId, setSelectedExerciseId] =
    useState<ExerciseId>('seated-chest-press');
  const [strengthMetric, setStrengthMetric] =
    useState<StrengthMetric>('maxWeight');

  const todayFuel: DailyNutritionLog = nutritionLogs[today] ?? {
    date: today,
    calories: 0,
    protein: 0,
  };

  // Sort body weights chronologically
  const sortedWeights = useMemo(
    () => [...bodyWeights].sort((a, b) => a.date.localeCompare(b.date)),
    [bodyWeights]
  );

  // Stats Card Metrics
  const stats = useMemo(() => {
    const latestWeight = sortedWeights[sortedWeights.length - 1] ?? null;
    const firstWeight = sortedWeights[0] ?? null;
    const totalChange =
      latestWeight && firstWeight && sortedWeights.length >= 2
        ? Number((latestWeight.weight - firstWeight.weight).toFixed(1))
        : null;

    const lbsToGoal =
      latestWeight && settings.targetWeightLbs > 0
        ? Number((settings.targetWeightLbs - latestWeight.weight).toFixed(1))
        : null;

    const workoutsThisWeek = Object.values(workouts).filter(
      (session) =>
        isWithinLast7Days(session.date, today) &&
        session.exercises.some((ex) =>
          ex.sets.some((s) => s.completed || (s.weight > 0 && s.reps > 0))
        )
    ).length;

    const todayDueTasks = tasks.filter(
      (t) => t.dueDate <= today && (!t.completed || t.completedDate === today)
    );
    const tasksDoneToday = todayDueTasks.filter((t) => t.completed).length;

    return {
      latestWeight,
      totalChange,
      lbsToGoal,
      workoutsThisWeek,
      tasksDoneToday,
      tasksTodayTotal: todayDueTasks.length,
    };
  }, [sortedWeights, workouts, tasks, today, settings.targetWeightLbs]);

  // Body Weight Trend Chart Data
  const weightChartData = useMemo(() => {
    const cutoff =
      weightRange === '30D'
        ? addDays(today, -30)
        : weightRange === '90D'
          ? addDays(today, -90)
          : '';

    return sortedWeights
      .filter((entry) => (!cutoff ? true : entry.date >= cutoff))
      .map((entry) => ({
        date: entry.date,
        label: formatShortDate(entry.date),
        weight: entry.weight,
        note: entry.note ?? '',
      }));
  }, [sortedWeights, weightRange, today]);

  // Compute Y-axis bounds that comfortably show both weight points and goal line
  const weightYDomain = useMemo<[number, number]>(() => {
    if (weightChartData.length === 0) {
      return [125, Math.max(155, settings.targetWeightLbs + 5)];
    }
    const weights = weightChartData.map((d) => d.weight);
    const minVal = Math.min(...weights);
    const maxVal = Math.max(...weights, settings.targetWeightLbs);
    return [Math.floor(minVal - 3), Math.ceil(maxVal + 3)];
  }, [weightChartData, settings.targetWeightLbs]);

  // Strength Progression Chart Data for selected exercise
  const strengthChartData = useMemo(() => {
    const points: Array<{
      date: string;
      label: string;
      maxWeight: number;
      totalVolume: number;
      bestSet: string;
    }> = [];

    Object.values(workouts)
      .sort((a, b) => a.date.localeCompare(b.date))
      .forEach((session) => {
        const matches = session.exercises.filter(
          (ex) => ex.exerciseId === selectedExerciseId
        );
        if (matches.length === 0) return;

        let maxWeight = 0;
        let totalVolume = 0;
        let bestSet = '';

        matches.forEach((ex) => {
          ex.sets.forEach((s) => {
            if (s.weight <= 0 && s.reps <= 0) return;
            totalVolume += s.weight * s.reps;
            if (s.weight >= maxWeight) {
              maxWeight = s.weight;
              bestSet = `${s.weight} lbs × ${s.reps}`;
            }
          });
        });

        if (maxWeight > 0 || totalVolume > 0) {
          points.push({
            date: session.date,
            label: formatShortDate(session.date),
            maxWeight,
            totalVolume,
            bestSet,
          });
        }
      });

    return points;
  }, [workouts, selectedExerciseId]);

  const handleLogWeight = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseFloat(weightInput);
    if (!Number.isFinite(parsed) || parsed < 40 || parsed > 700) {
      setWeightError('Enter a valid body weight between 40 and 700 lbs.');
      return;
    }
    if (!weightDate) {
      setWeightError('Select a date.');
      return;
    }
    onAddBodyWeight({
      id: generateId('bw'),
      date: weightDate,
      weight: Number(parsed.toFixed(1)),
      note: weightNote.trim() || undefined,
    });
    setWeightInput('');
    setWeightNote('');
    setWeightError('');
  };

  const handleQuickAddFuel = (calories: number, protein: number) => {
    onUpdateNutrition(today, {
      date: today,
      calories: Math.max(0, todayFuel.calories + calories),
      protein: Math.max(0, todayFuel.protein + protein),
    });
  };

  const handleCustomFuelSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cals = calInput === '' ? 0 : Math.max(0, parseInt(calInput, 10));
    const prot = proteinInput === '' ? 0 : Math.max(0, parseInt(proteinInput, 10));
    if ((Number.isNaN(cals) && Number.isNaN(prot)) || (cals === 0 && prot === 0)) {
      return;
    }
    handleQuickAddFuel(Number.isNaN(cals) ? 0 : cals, Number.isNaN(prot) ? 0 : prot);
    setCalInput('');
    setProteinInput('');
  };

  const calPct = Math.min(
    100,
    Math.round((todayFuel.calories / Math.max(1, settings.dailyCalorieGoal)) * 100)
  );
  const protPct = Math.min(
    100,
    Math.round((todayFuel.protein / Math.max(1, settings.dailyProteinGoal)) * 100)
  );
  const weeklyPct = Math.min(
    100,
    Math.round(
      (stats.workoutsThisWeek / Math.max(1, settings.weeklyWorkoutGoal)) * 100
    )
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Progress Dashboard
          </h1>
          <p className="text-sm text-zinc-400 mt-0.5">
            Lean-bulk fuel, progressive overload analytics &amp; {settings.weeklyWorkoutGoal}×/week consistency
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onQuickNavigate('workout')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-zinc-950 font-semibold text-xs transition"
          >
            <Dumbbell className="w-3.5 h-3.5" />
            Log Workout
          </button>
          <button
            type="button"
            onClick={() => onQuickNavigate('exercises')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#18181b] hover:bg-zinc-800 border border-[#27272a] text-zinc-200 font-semibold text-xs transition"
          >
            <Activity className="w-3.5 h-3.5 text-emerald-400" />
            Visualizer
          </button>
        </div>
      </div>

      {/* Collapsible Beginner Lean-Bulk Roadmap */}
      <div className="rounded-2xl bg-gradient-to-r from-cyan-500/10 via-[#18181b] to-emerald-500/10 border border-cyan-500/30 overflow-hidden">
        <button
          type="button"
          onClick={() => setRoadmapOpen((o) => !o)}
          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Target className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white truncate">
                Lean-Bulk Roadmap · Target {settings.targetWeightLbs} lbs (+0.5–0.75 lb/wk)
              </div>
              <div className="text-xs text-zinc-400 truncate">
                {settings.weeklyWorkoutGoal}×/week A/B split · {settings.dailyProteinGoal}g protein · {settings.dailyCalorieGoal.toLocaleString()} kcal/day
              </div>
            </div>
          </div>
          {roadmapOpen ? (
            <ChevronUp className="w-4 h-4 text-zinc-400 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0" />
          )}
        </button>

        {roadmapOpen && (
          <div className="px-4 pb-4 pt-1 border-t border-[#27272a]/80 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-zinc-300">
            <div className="rounded-xl bg-[#09090b]/80 border border-[#27272a] p-3 space-y-1">
              <div className="font-semibold text-cyan-300">
                1. Weeks 1–2: Ramp-Up
              </div>
              <p className="text-zinc-400 leading-relaxed">
                Use <strong>Ramp-Up A / B</strong> (2 sets/exercise) 3×/week (Mon/Wed/Fri). Stop 2–3 reps shy of failure to build the habit without crippling soreness.
              </p>
            </div>
            <div className="rounded-xl bg-[#09090b]/80 border border-[#27272a] p-3 space-y-1">
              <div className="font-semibold text-emerald-300">
                2. Week 3+: Double Progression
              </div>
              <p className="text-zinc-400 leading-relaxed">
                Switch to <strong>Full Body A / B</strong> (3 sets). Add 1–2 reps each session until you hit 12 reps on all sets, then bump the pin up +5–10 lbs.
              </p>
            </div>
            <div className="rounded-xl bg-[#09090b]/80 border border-[#27272a] p-3 space-y-1">
              <div className="font-semibold text-cyan-300">
                3. Eat &amp; Never Miss Twice
              </div>
              <p className="text-zinc-400 leading-relaxed">
                Hit <strong>{settings.dailyProteinGoal}g protein</strong> and{' '}
                <strong>{settings.dailyCalorieGoal.toLocaleString()} kcal</strong> daily across 4–5 meals + 1 growth shake. If weight stalls 2 weeks, add +200 kcal.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* 4 Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Current Weight */}
        <div className="rounded-2xl bg-[#18181b] border border-[#27272a] p-4 space-y-1.5">
          <div className="flex items-center justify-between text-zinc-400">
            <span className="text-xs font-medium">Current Weight</span>
            <Scale className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-bold text-white tabular-nums">
            {stats.latestWeight ? (
              <>
                {stats.latestWeight.weight}
                <span className="text-xs font-normal text-zinc-500 ml-1">lbs</span>
              </>
            ) : (
              <span className="text-zinc-500 text-lg">—</span>
            )}
          </div>
          <div className="text-[11px] text-zinc-500">
            {stats.lbsToGoal !== null
              ? stats.lbsToGoal > 0
                ? `${stats.lbsToGoal} lbs to ${settings.targetWeightLbs} lb goal`
                : `Reached ${settings.targetWeightLbs} lb goal!`
              : `Goal: ${settings.targetWeightLbs} lbs`}
          </div>
        </div>

        {/* Total Weight Change */}
        <div className="rounded-2xl bg-[#18181b] border border-[#27272a] p-4 space-y-1.5">
          <div className="flex items-center justify-between text-zinc-400">
            <span className="text-xs font-medium">Total Change</span>
            {stats.totalChange !== null && stats.totalChange < 0 ? (
              <TrendingDown className="w-4 h-4 text-amber-400" />
            ) : (
              <TrendingUp className="w-4 h-4 text-emerald-400" />
            )}
          </div>
          <div
            className={`text-2xl font-bold tabular-nums ${
              stats.totalChange === null
                ? 'text-zinc-500 text-lg'
                : stats.totalChange >= 0
                  ? 'text-emerald-400'
                  : 'text-amber-300'
            }`}
          >
            {stats.totalChange !== null ? (
              <>
                {stats.totalChange > 0 ? `+${stats.totalChange}` : stats.totalChange}
                <span className="text-xs font-normal text-zinc-500 ml-1">lbs</span>
              </>
            ) : (
              '—'
            )}
          </div>
          <div className="text-[11px] text-zinc-500">
            {sortedWeights.length >= 2
              ? `Since ${formatShortDate(sortedWeights[0].date)}`
              : 'Target +0.5–0.75 lb/wk'}
          </div>
        </div>

        {/* Workouts This Week */}
        <button
          type="button"
          onClick={() => onQuickNavigate('workout')}
          className="rounded-2xl bg-[#18181b] hover:border-emerald-500/40 border border-[#27272a] p-4 space-y-1.5 text-left transition"
        >
          <div className="flex items-center justify-between text-zinc-400">
            <span className="text-xs font-medium">Workouts (7d)</span>
            <Dumbbell className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-white tabular-nums">
            {stats.workoutsThisWeek}
            <span className="text-sm font-normal text-zinc-500">
              /{settings.weeklyWorkoutGoal}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-400 transition-all"
              style={{ width: `${weeklyPct}%` }}
            />
          </div>
        </button>

        {/* Tasks Completed Today */}
        <button
          type="button"
          onClick={() => onQuickNavigate('tasks')}
          className="rounded-2xl bg-[#18181b] hover:border-cyan-500/40 border border-[#27272a] p-4 space-y-1.5 text-left transition"
        >
          <div className="flex items-center justify-between text-zinc-400">
            <span className="text-xs font-medium">Tasks Today</span>
            <CheckSquare className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-bold text-white tabular-nums">
            {stats.tasksDoneToday}
            <span className="text-sm font-normal text-zinc-500">
              /{stats.tasksTodayTotal}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all"
              style={{
                width: `${
                  stats.tasksTodayTotal > 0
                    ? Math.round(
                        (stats.tasksDoneToday / stats.tasksTodayTotal) * 100
                      )
                    : 0
                }%`,
              }}
            />
          </div>
        </button>
      </div>

      {/* Daily Lean-Bulk Fuel Tracker + Body Weight Input */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Daily Fuel Tracker */}
        <div className="xl:col-span-5 rounded-2xl bg-[#18181b] border border-[#27272a] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Flame className="w-4 h-4 text-emerald-400" />
              <h2 className="text-base font-bold text-white">Today&apos;s Fuel</h2>
            </div>
            {(todayFuel.calories > 0 || todayFuel.protein > 0) && (
              <button
                type="button"
                onClick={() =>
                  onUpdateNutrition(today, { date: today, calories: 0, protein: 0 })
                }
                aria-label="Reset today's calories and protein"
                className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-300 transition"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            )}
          </div>

          {/* Progress Bars */}
          <div className="space-y-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-zinc-300">Calories</span>
                <span className="font-semibold tabular-nums text-white">
                  {todayFuel.calories.toLocaleString()}{' '}
                  <span className="text-zinc-500 font-normal">
                    / {settings.dailyCalorieGoal.toLocaleString()} kcal
                  </span>
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-zinc-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-cyan-500 transition-all"
                  style={{ width: `${calPct}%` }}
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-zinc-300">Protein</span>
                <span className="font-semibold tabular-nums text-emerald-300">
                  {todayFuel.protein}g{' '}
                  <span className="text-zinc-500 font-normal">
                    / {settings.dailyProteinGoal}g
                  </span>
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-zinc-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-400 transition-all"
                  style={{ width: `${protPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* One-Tap Quick Add Chips */}
          <div className="grid grid-cols-3 gap-1.5">
            {QUICK_FUEL_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => handleQuickAddFuel(preset.calories, preset.protein)}
                className="p-2 rounded-xl bg-[#09090b] hover:bg-zinc-800 border border-[#27272a] hover:border-emerald-500/40 text-left transition active:scale-[0.98]"
              >
                <div className="text-[11px] font-semibold text-zinc-100 truncate">
                  {preset.label}
                </div>
                <div className="text-[10px] text-zinc-500 tabular-nums">
                  {preset.calories} · {preset.protein}g P
                </div>
              </button>
            ))}
          </div>

          {/* Custom Add */}
          <form onSubmit={handleCustomFuelSubmit} className="flex items-center gap-2">
            <input
              type="number"
              min={0}
              max={5000}
              inputMode="numeric"
              placeholder="+kcal"
              value={calInput}
              onChange={(e) => setCalInput(e.target.value)}
              className="flex-1 min-w-0 px-2.5 py-2 rounded-xl bg-[#09090b] border border-[#27272a] text-xs text-white placeholder-zinc-500 tabular-nums focus:outline-none focus:border-cyan-500"
            />
            <input
              type="number"
              min={0}
              max={400}
              inputMode="numeric"
              placeholder="+protein (g)"
              value={proteinInput}
              onChange={(e) => setProteinInput(e.target.value)}
              className="flex-1 min-w-0 px-2.5 py-2 rounded-xl bg-[#09090b] border border-[#27272a] text-xs text-white placeholder-zinc-500 tabular-nums focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-100 transition shrink-0"
            >
              Add
            </button>
          </form>
        </div>

        {/* Body Weight Logger */}
        <div className="xl:col-span-7 rounded-2xl bg-[#18181b] border border-[#27272a] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Scale className="w-4 h-4 text-cyan-400" />
              <h2 className="text-base font-bold text-white">Log Body Weight</h2>
            </div>
            <span className="text-[11px] text-zinc-500">
              Morning weigh-in works best
            </span>
          </div>

          <form onSubmit={handleLogWeight} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                  Weight (lbs)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={40}
                  max={700}
                  inputMode="decimal"
                  placeholder="e.g. 135.4"
                  value={weightInput}
                  onChange={(e) => {
                    setWeightInput(e.target.value);
                    if (weightError) setWeightError('');
                  }}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#09090b] border border-[#27272a] text-sm font-semibold text-white tabular-nums placeholder-zinc-500 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                  Date
                </label>
                <input
                  type="date"
                  value={weightDate}
                  onChange={(e) => setWeightDate(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#09090b] border border-[#27272a] text-sm text-zinc-200 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-[11px] font-medium text-zinc-500 mb-1">
                  Note (optional)
                </label>
                <input
                  type="text"
                  maxLength={60}
                  placeholder="Morning fasted..."
                  value={weightNote}
                  onChange={(e) => setWeightNote(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#09090b] border border-[#27272a] text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="sm:col-span-2 flex items-end">
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm active:scale-[0.98] transition"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                  Log
                </button>
              </div>
            </div>

            {weightError && (
              <p className="text-xs text-rose-400 font-medium">{weightError}</p>
            )}
          </form>

          {sortedWeights.length > 0 && (
            <div className="pt-2 border-t border-[#27272a]">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-2">
                Recent Weigh-Ins
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                {[...sortedWeights]
                  .reverse()
                  .slice(0, 8)
                  .map((entry) => (
                    <div
                      key={entry.id}
                      className="shrink-0 flex items-center gap-2.5 px-3 py-2 rounded-xl bg-[#09090b] border border-[#27272a]"
                    >
                      <div>
                        <div className="text-sm font-bold text-white tabular-nums">
                          {entry.weight}{' '}
                          <span className="text-[10px] font-normal text-zinc-500">
                            lbs
                          </span>
                        </div>
                        <div className="text-[10px] text-zinc-500">
                          {formatShortDate(entry.date)}
                          {entry.note ? ` · ${entry.note}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteBodyWeight(entry.id)}
                        aria-label={`Delete weigh-in on ${entry.date}`}
                        className="p-1 text-zinc-600 hover:text-rose-400 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Interactive Recharts Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Chart 1: Body Weight Trend with Target Goal Line */}
        <div className="rounded-2xl bg-[#18181b] border border-[#27272a] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-white">
                Body Weight Trend
              </h2>
              <p className="text-xs text-zinc-400">
                Weight over time vs {settings.targetWeightLbs} lb goal
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#09090b] border border-[#27272a]">
              {(['30D', '90D', 'All'] as const).map((range) => (
                <button
                  key={range}
                  type="button"
                  onClick={() => setWeightRange(range)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                    weightRange === range
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {range}
                </button>
              ))}
            </div>
          </div>

          {weightChartData.length === 0 ? (
            <div className="h-60 flex flex-col items-center justify-center rounded-xl bg-[#09090b] border border-dashed border-[#27272a] text-center px-4">
              <Scale className="w-7 h-7 text-zinc-600 mb-2" />
              <p className="text-sm font-medium text-zinc-400">
                No weigh-ins in this range yet
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                Log your starting weight (e.g., 135 lbs) above to chart your climb toward {settings.targetWeightLbs} lbs.
              </p>
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={weightChartData}
                  margin={{ top: 12, right: 12, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                  <XAxis
                    dataKey="label"
                    stroke="#71717a"
                    tick={{ fill: '#a1a1aa', fontSize: 11 }}
                  />
                  <YAxis
                    stroke="#71717a"
                    tick={{ fill: '#a1a1aa', fontSize: 11 }}
                    domain={weightYDomain}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#09090b',
                      border: '1px solid #27272a',
                      borderRadius: '12px',
                      color: '#f4f4f5',
                      fontSize: '12px',
                    }}
                    formatter={(value) => [`${value} lbs`, 'Body Weight']}
                  />
                  {settings.targetWeightLbs > 0 && (
                    <ReferenceLine
                      y={settings.targetWeightLbs}
                      stroke="#10b981"
                      strokeDasharray="5 5"
                      strokeOpacity={0.75}
                      label={{
                        value: `Goal ${settings.targetWeightLbs} lbs`,
                        position: 'insideTopRight',
                        fill: '#34d399',
                        fontSize: 11,
                      }}
                    />
                  )}
                  <Line
                    type="monotone"
                    dataKey="weight"
                    stroke="#06b6d4"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: '#06b6d4', stroke: '#09090b', strokeWidth: 2 }}
                    activeDot={{ r: 6, fill: '#10b981' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Chart 2: Strength Progression */}
        <div className="rounded-2xl bg-[#18181b] border border-[#27272a] p-4 sm:p-5 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-white">
                Strength Progression
              </h2>
              <p className="text-xs text-zinc-400">
                Progressive overload across sessions
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#09090b] border border-[#27272a] self-start">
              <button
                type="button"
                onClick={() => setStrengthMetric('maxWeight')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                  strengthMetric === 'maxWeight'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Max Weight
              </button>
              <button
                type="button"
                onClick={() => setStrengthMetric('totalVolume')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                  strengthMetric === 'totalVolume'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Volume
              </button>
            </div>
          </div>

          <select
            value={selectedExerciseId}
            onChange={(e) =>
              setSelectedExerciseId(e.target.value as ExerciseId)
            }
            aria-label="Select exercise for strength progression chart"
            className="w-full px-3 py-2 rounded-xl bg-[#09090b] border border-[#27272a] text-sm text-zinc-100 focus:outline-none focus:border-cyan-500"
          >
            {exercises.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name} ({ex.muscleArea}{ex.isCustom ? ' · Custom' : ''})
              </option>
            ))}
          </select>

          {strengthChartData.length === 0 ? (
            <div className="h-52 flex flex-col items-center justify-center rounded-xl bg-[#09090b] border border-dashed border-[#27272a] text-center px-4">
              <Dumbbell className="w-7 h-7 text-zinc-600 mb-2" />
              <p className="text-sm font-medium text-zinc-400">
                No logged sessions for this exercise yet
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                Log sets in the Workout Logger to chart strength gains over time.
              </p>
            </div>
          ) : (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={strengthChartData}
                  margin={{ top: 8, right: 12, left: -8, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                  <XAxis
                    dataKey="label"
                    stroke="#71717a"
                    tick={{ fill: '#a1a1aa', fontSize: 11 }}
                  />
                  <YAxis
                    stroke="#71717a"
                    tick={{ fill: '#a1a1aa', fontSize: 11 }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#09090b',
                      border: '1px solid #27272a',
                      borderRadius: '12px',
                      color: '#f4f4f5',
                      fontSize: '12px',
                    }}
                    formatter={(value) => [
                      `${Number(value).toLocaleString()} lbs`,
                      strengthMetric === 'maxWeight'
                        ? 'Max Weight'
                        : 'Session Volume',
                    ]}
                  />
                  <Line
                    type="monotone"
                    dataKey={strengthMetric}
                    stroke="#10b981"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: '#10b981', stroke: '#09090b', strokeWidth: 2 }}
                    activeDot={{ r: 6, fill: '#06b6d4' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
