import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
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
} from 'lucide-react';
import { EXERCISES } from '../data/exercises';
import {
  BodyWeightEntry,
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
  workouts: Record<string, WorkoutSession>;
  bodyWeights: BodyWeightEntry[];
  tasks: TaskItem[];
  onAddBodyWeight: (entry: BodyWeightEntry) => void;
  onDeleteBodyWeight: (id: string) => void;
  onQuickNavigate: (tab: 'exercises' | 'workout' | 'tasks') => void;
}

type DateRangeOption = '30D' | '90D' | 'All';
type StrengthMetric = 'maxWeight' | 'totalVolume';

export const Dashboard: React.FC<DashboardProps> = ({
  workouts,
  bodyWeights,
  tasks,
  onAddBodyWeight,
  onDeleteBodyWeight,
  onQuickNavigate,
}) => {
  const today = getTodayDateString();

  // Body weight quick input state
  const [weightInput, setWeightInput] = useState('');
  const [weightDate, setWeightDate] = useState(today);
  const [weightNote, setWeightNote] = useState('');
  const [weightError, setWeightError] = useState('');

  // Chart controls
  const [weightRange, setWeightRange] = useState<DateRangeOption>('30D');
  const [selectedExerciseId, setSelectedExerciseId] =
    useState<ExerciseId>('seated-chest-press');
  const [strengthMetric, setStrengthMetric] =
    useState<StrengthMetric>('maxWeight');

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
      workoutsThisWeek,
      tasksDoneToday,
      tasksTodayTotal: todayDueTasks.length,
    };
  }, [sortedWeights, workouts, tasks, today]);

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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Progress Dashboard
          </h1>
          <p className="text-sm text-zinc-400 mt-0.5">
            Body weight trends, progressive overload analytics &amp; daily consistency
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
            {stats.latestWeight
              ? `Logged ${formatShortDate(stats.latestWeight.date)}`
              : 'Log your first weigh-in'}
          </div>
        </div>

        {/* Total Weight Change */}
        <div className="rounded-2xl bg-[#18181b] border border-[#27272a] p-4 space-y-1.5">
          <div className="flex items-center justify-between text-zinc-400">
            <span className="text-xs font-medium">Total Change</span>
            {stats.totalChange !== null && stats.totalChange < 0 ? (
              <TrendingDown className="w-4 h-4 text-emerald-400" />
            ) : (
              <TrendingUp className="w-4 h-4 text-cyan-400" />
            )}
          </div>
          <div
            className={`text-2xl font-bold tabular-nums ${
              stats.totalChange === null
                ? 'text-zinc-500 text-lg'
                : stats.totalChange === 0
                  ? 'text-zinc-200'
                  : 'text-emerald-400'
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
              : 'Needs 2+ weigh-ins'}
          </div>
        </div>

        {/* Workouts This Week */}
        <div className="rounded-2xl bg-[#18181b] border border-[#27272a] p-4 space-y-1.5">
          <div className="flex items-center justify-between text-zinc-400">
            <span className="text-xs font-medium">Workouts (7d)</span>
            <Dumbbell className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-white tabular-nums">
            {stats.workoutsThisWeek}
          </div>
          <div className="text-[11px] text-zinc-500">Sessions logged this week</div>
        </div>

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

      {/* Quick Body Weight Input + Recent Entries */}
      <div className="rounded-2xl bg-[#18181b] border border-[#27272a] p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Scale className="w-4 h-4 text-cyan-400" />
          <h2 className="text-base font-bold text-white">Log Body Weight</h2>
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
                placeholder="e.g. 178.4"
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
                placeholder="Morning fasted, post-gym..."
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

      {/* Interactive Recharts Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Chart 1: Body Weight Trend */}
        <div className="rounded-2xl bg-[#18181b] border border-[#27272a] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-white">
                Body Weight Trend
              </h2>
              <p className="text-xs text-zinc-400">Weight over time (lbs)</p>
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
                Log your body weight above to see your trend curve.
              </p>
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={weightChartData}
                  margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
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
                    domain={['dataMin - 2', 'dataMax + 2']}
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
            {EXERCISES.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name} ({ex.category})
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
