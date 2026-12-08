import React, { useMemo, useState } from 'react';
import {
  Wrench,
  Plus,
  Trash2,
  CheckCircle2,
  Circle,
  Sparkles,
  RotateCcw,
  Dumbbell,
} from 'lucide-react';
import {
  EquipmentCategory,
  EquipmentItem,
  ExerciseDefinition,
} from '../types';
import {
  DEFAULT_EQUIPMENT,
  EQUIPMENT_CATEGORIES,
  getAvailableEquipmentSet,
  isExerciseAvailable,
} from '../data/equipment';
import { generateId } from '../utils/dates';

interface EquipmentManagerProps {
  equipment: EquipmentItem[];
  exercises: ExerciseDefinition[];
  onToggleEquipment: (id: string) => void;
  onSetEquipmentList: (next: EquipmentItem[]) => void;
  onAddCustomEquipment: (item: EquipmentItem) => void;
  onDeleteCustomEquipment: (id: string) => void;
  onGoToWorkout: () => void;
}

export const EquipmentManager: React.FC<EquipmentManagerProps> = ({
  equipment,
  exercises,
  onToggleEquipment,
  onSetEquipmentList,
  onAddCustomEquipment,
  onDeleteCustomEquipment,
  onGoToWorkout,
}) => {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<EquipmentCategory>('Free Weights & Benches');
  const [details, setDetails] = useState('');
  const [error, setError] = useState('');

  const availableSet = useMemo(() => getAvailableEquipmentSet(equipment), [equipment]);

  const unlockedCount = useMemo(
    () => exercises.filter((ex) => isExerciseAvailable(ex, availableSet)).length,
    [exercises, availableSet]
  );

  const availableEquipmentCount = useMemo(
    () => equipment.filter((e) => e.available).length,
    [equipment]
  );

  const handleApplyPreset = (preset: 'all' | 'free-weights' | 'machines-cable') => {
    const next = equipment.map((item) => {
      if (preset === 'all') return { ...item, available: true };
      if (preset === 'free-weights') {
        return {
          ...item,
          available:
            item.category === 'Free Weights & Benches' ||
            item.id === 'resistance-bands' ||
            item.id === 'step-platforms',
        };
      }
      return {
        ...item,
        available:
          item.category === 'Weight Machines' || item.category === 'Cable',
      };
    });
    onSetEquipmentList(next);
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter an equipment name.');
      return;
    }
    onAddCustomEquipment({
      id: `eq-${generateId('custom')}`,
      name: trimmed,
      category,
      details: details.trim() || undefined,
      available: true,
      isCustom: true,
    });
    setName('');
    setDetails('');
    setError('');
  };

  const handleResetDefaults = () => {
    onSetEquipmentList(DEFAULT_EQUIPMENT);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            My Gym Equipment
          </h1>
          <p className="text-sm text-zinc-400 mt-0.5">
            Toggle what&apos;s available — your Exercise Library &amp; Workout Templates adapt automatically
          </p>
        </div>

        <button
          type="button"
          onClick={onGoToWorkout}
          className="inline-flex items-center gap-2 self-start sm:self-auto px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-zinc-950 font-semibold text-xs transition"
        >
          <Dumbbell className="w-4 h-4" />
          Open Adapted Workout
        </button>
      </div>

      {/* Live Impact Banner + Quick Gym Profiles */}
      <div className="rounded-2xl bg-[#18181b] border border-[#27272a] p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-emerald-400" />
            </div>
            <div>
              <div className="text-sm font-bold text-white tabular-nums">
                {availableEquipmentCount} / {equipment.length} Equipment Active ·{' '}
                <span className="text-emerald-400">
                  {unlockedCount} / {exercises.length} Exercises Unlocked
                </span>
              </div>
              <div className="text-xs text-zinc-400">
                Disabled machine? Templates automatically swap in same-muscle alternatives.
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-200 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Gym Defaults
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#27272a]">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mr-1">
            Quick Gym Mode:
          </span>
          <button
            type="button"
            onClick={() => handleApplyPreset('all')}
            className="px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-xs font-semibold text-cyan-300 transition"
          >
            Full Gym (All)
          </button>
          <button
            type="button"
            onClick={() => handleApplyPreset('machines-cable')}
            className="px-3 py-1.5 rounded-lg bg-[#09090b] hover:bg-zinc-800 border border-[#27272a] text-xs font-semibold text-zinc-300 transition"
          >
            Machines &amp; Cable Only
          </button>
          <button
            type="button"
            onClick={() => handleApplyPreset('free-weights')}
            className="px-3 py-1.5 rounded-lg bg-[#09090b] hover:bg-zinc-800 border border-[#27272a] text-xs font-semibold text-zinc-300 transition"
          >
            Dumbbells / Travel Mode
          </button>
        </div>
      </div>

      {/* Add Custom Equipment Form */}
      <form
        onSubmit={handleAdd}
        className="rounded-2xl bg-[#18181b] border border-[#27272a] p-4 space-y-3"
      >
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
          <Wrench className="w-3.5 h-3.5 text-cyan-400" />
          Add New Equipment to Your Gym
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError('');
            }}
            placeholder="Equipment name (e.g. Smith Machine, EZ Curl Bar)"
            maxLength={60}
            className="sm:col-span-4 px-3 py-2 rounded-xl bg-[#09090b] border border-[#27272a] text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-cyan-500"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as EquipmentCategory)}
            className="sm:col-span-3 px-3 py-2 rounded-xl bg-[#09090b] border border-[#27272a] text-xs text-zinc-200 focus:outline-none focus:border-cyan-500"
          >
            {EQUIPMENT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder="Notes (optional)"
            maxLength={80}
            className="sm:col-span-3 px-3 py-2 rounded-xl bg-[#09090b] border border-[#27272a] text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-cyan-500"
          />
          <button
            type="submit"
            className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold transition"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            Add
          </button>
        </div>
        {error && <p className="text-xs text-rose-400">{error}</p>}
      </form>

      {/* Equipment Categories Grid */}
      <div className="space-y-5">
        {EQUIPMENT_CATEGORIES.map((cat) => {
          const items = equipment.filter((item) => item.category === cat);
          if (items.length === 0) return null;
          const activeInCat = items.filter((i) => i.available).length;

          return (
            <section key={cat} className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-200">
                  {cat}
                </h2>
                <span className="text-xs text-zinc-500 tabular-nums">
                  {activeInCat}/{items.length} active
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {items.map((item) => {
                  const linkedExercisesCount = exercises.filter((ex) =>
                    ex.requiredEquipmentIds?.includes(item.id)
                  ).length;

                  return (
                    <div
                      key={item.id}
                      onClick={() => onToggleEquipment(item.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onToggleEquipment(item.id);
                        }
                      }}
                      className={`flex items-start justify-between gap-3 p-3.5 rounded-2xl border text-left cursor-pointer transition ${
                        item.available
                          ? 'bg-[#18181b] border-emerald-500/35 hover:border-emerald-400/60'
                          : 'bg-[#09090b] border-[#27272a] opacity-60 hover:opacity-90'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        {item.available ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        ) : (
                          <Circle className="w-4 h-4 text-zinc-600 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white leading-snug">
                            {item.name}
                          </div>
                          {item.details && (
                            <p className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                              {item.details}
                            </p>
                          )}
                          {linkedExercisesCount > 0 && (
                            <span className="inline-block mt-1.5 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">
                              Powers {linkedExercisesCount}{' '}
                              {linkedExercisesCount === 1 ? 'exercise' : 'exercises'}
                            </span>
                          )}
                        </div>
                      </div>

                      {item.isCustom && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteCustomEquipment(item.id);
                          }}
                          aria-label={`Delete ${item.name}`}
                          className="p-1 rounded-lg text-zinc-500 hover:text-rose-400 shrink-0 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
