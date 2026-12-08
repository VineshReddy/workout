import React, { useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Wind,
  Dumbbell,
  Sparkles,
  CheckCircle2,
  Eye,
  EyeOff,
  Video,
  ExternalLink,
  Plus,
  Trash2,
  Wrench,
  Bookmark,
} from 'lucide-react';
import { getExerciseVideoUrl, MUSCLE_AREAS } from '../data/exercises';
import { isExerciseAvailable } from '../data/equipment';
import {
  ExerciseDefinition,
  ExerciseId,
  MuscleArea,
} from '../types';
import { BreathingState, ExerciseCanvas } from './ExerciseCanvas';

interface ExerciseLibraryProps {
  exercises: ExerciseDefinition[];
  availableEquipmentIds: Set<string>;
  optionalExerciseIds: Set<string>;
  onToggleOptionalExercise: (id: ExerciseId) => void;
  onLogExercise: (exerciseId: ExerciseId) => void;
  onOpenAddExercise: () => void;
  onDeleteCustomExercise: (id: ExerciseId) => void;
  onOpenEquipment: () => void;
}

type AreaFilter = 'All' | MuscleArea;
const SPEEDS = [0.5, 1, 1.5] as const;

export const ExerciseLibrary: React.FC<ExerciseLibraryProps> = ({
  exercises,
  availableEquipmentIds,
  optionalExerciseIds,
  onToggleOptionalExercise,
  onLogExercise,
  onOpenAddExercise,
  onDeleteCustomExercise,
  onOpenEquipment,
}) => {
  const [areaFilter, setAreaFilter] = useState<AreaFilter>('All');
  const [showOptional, setShowOptional] = useState(true);
  const [availableOnly, setAvailableOnly] = useState(true);
  const [selectedId, setSelectedId] = useState<ExerciseId>(
    exercises[0]?.id ?? 'seated-chest-press'
  );
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState<number>(1);
  const [breathing, setBreathing] = useState<BreathingState>({
    phase: 'exertion',
    phaseProgress: 0,
    effort: 0,
  });

  const visualizerRef = useRef<HTMLDivElement | null>(null);

  const visibleExercises = useMemo(() => {
    return exercises.filter((ex) => {
      const isOpt = optionalExerciseIds.has(ex.id);
      const isAvail = isExerciseAvailable(ex, availableEquipmentIds);
      if (!showOptional && isOpt) return false;
      if (availableOnly && !isAvail) return false;
      if (areaFilter !== 'All' && ex.muscleArea !== areaFilter) return false;
      return true;
    });
  }, [
    exercises,
    areaFilter,
    showOptional,
    availableOnly,
    optionalExerciseIds,
    availableEquipmentIds,
  ]);

  const groupedByArea = useMemo(() => {
    const groups: Array<{ area: MuscleArea; items: ExerciseDefinition[] }> = [];
    for (const area of MUSCLE_AREAS) {
      const items = visibleExercises.filter((ex) => ex.muscleArea === area);
      if (items.length > 0) {
        groups.push({ area, items });
      }
    }
    return groups;
  }, [visibleExercises]);

  const activeIndex = useMemo(() => {
    const idx = visibleExercises.findIndex((ex) => ex.id === selectedId);
    return idx >= 0 ? idx : 0;
  }, [visibleExercises, selectedId]);

  const activeExercise = visibleExercises[activeIndex] ?? exercises[0];
  const activeIsOptional = optionalExerciseIds.has(activeExercise.id);

  const handlePrev = () => {
    if (visibleExercises.length === 0) return;
    const nextIdx =
      (activeIndex - 1 + visibleExercises.length) % visibleExercises.length;
    setSelectedId(visibleExercises[nextIdx].id);
  };

  const handleNext = () => {
    if (visibleExercises.length === 0) return;
    const nextIdx = (activeIndex + 1) % visibleExercises.length;
    setSelectedId(visibleExercises[nextIdx].id);
  };

  const handleSelectCard = (id: ExerciseId) => {
    setSelectedId(id);
    setIsPlaying(true);
    if (window.innerWidth < 1024 && visualizerRef.current) {
      visualizerRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const isExertion = breathing.phase === 'exertion';

  return (
    <div className="space-y-6">
      {/* Header + Action Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Animated Exercise Library
          </h1>
          <p className="text-sm text-zinc-400 mt-0.5">
            Grouped by muscle area · Filtered to your active gym equipment
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={onOpenAddExercise}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-zinc-950 text-xs font-semibold transition"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            New Exercise
          </button>

          <button
            type="button"
            onClick={() => setShowOptional((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
              showOptional
                ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                : 'bg-[#18181b] border-[#27272a] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {showOptional ? (
              <Eye className="w-3.5 h-3.5" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" />
            )}
            {showOptional ? 'Showing Optional' : 'Core Only'}
          </button>

          <button
            type="button"
            onClick={() => setAvailableOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
              availableOnly
                ? 'bg-cyan-500/10 border-cyan-500/40 text-cyan-300'
                : 'bg-[#18181b] border-[#27272a] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            {availableOnly ? 'My Gym Only' : 'All Equipment'}
          </button>
        </div>
      </div>

      {/* Muscle Area Filter Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {(['All', ...MUSCLE_AREAS] as const).map((area) => {
          const count = exercises.filter((ex) => {
            if (!showOptional && optionalExerciseIds.has(ex.id)) return false;
            if (availableOnly && !isExerciseAvailable(ex, availableEquipmentIds))
              return false;
            return area === 'All' ? true : ex.muscleArea === area;
          }).length;
          const active = areaFilter === area;
          return (
            <button
              key={area}
              type="button"
              onClick={() => setAreaFilter(area)}
              className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all ${
                active
                  ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-300 shadow-[0_0_16px_rgba(6,182,212,0.15)]'
                  : 'bg-[#18181b] border-[#27272a] text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
              }`}
            >
              {area}
              <span
                className={`ml-1.5 text-[11px] tabular-nums ${
                  active ? 'text-cyan-400' : 'text-zinc-500'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Spotlight 60fps Visualizer Panel */}
      {activeExercise && (
        <div
          ref={visualizerRef}
          className="grid grid-cols-1 lg:grid-cols-12 gap-5 bg-[#18181b] border border-[#27272a] rounded-2xl p-4 sm:p-5"
        >
          {/* Canvas + Breathing Cue + Playback Controls */}
          <div className="lg:col-span-7 space-y-3.5">
            <ExerciseCanvas
              exercise={activeExercise}
              isPlaying={isPlaying}
              speed={speed}
              onPhaseUpdate={setBreathing}
            />

            {/* Synchronized Live Breathing Cue Bar */}
            <div className="rounded-xl bg-[#09090b] border border-[#27272a] p-3">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Wind
                    className={`w-4 h-4 shrink-0 transition-colors ${
                      isExertion ? 'text-cyan-400' : 'text-emerald-400'
                    }`}
                  />
                  <span
                    className={`text-sm font-semibold truncate transition-colors ${
                      isExertion ? 'text-cyan-300' : 'text-emerald-300'
                    }`}
                  >
                    {isExertion
                      ? 'Exhale (Push/Pull)'
                      : 'Inhale (Controlled Return)'}
                  </span>
                </div>
                <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 shrink-0">
                  {isExertion ? activeExercise.exertionVerb : 'Eccentric'}
                </span>
              </div>

              <div className="h-2 w-full rounded-full bg-zinc-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-[background-color] duration-150 ${
                    isExertion
                      ? 'bg-gradient-to-r from-cyan-500 to-emerald-400'
                      : 'bg-gradient-to-r from-emerald-500/80 to-cyan-500/60'
                  }`}
                  style={{
                    width: `${Math.max(4, Math.min(100, breathing.phaseProgress * 100))}%`,
                  }}
                />
              </div>
            </div>

            {/* Playback Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrev}
                  aria-label="Previous exercise"
                  className="p-2.5 rounded-xl bg-[#09090b] border border-[#27272a] text-zinc-300 hover:text-white hover:border-zinc-600 active:scale-95 transition"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-zinc-950 font-semibold text-sm active:scale-95 transition"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="w-4 h-4 fill-current" />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-current" />
                      Play
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  aria-label="Next exercise"
                  className="p-2.5 rounded-xl bg-[#09090b] border border-[#27272a] text-zinc-300 hover:text-white hover:border-zinc-600 active:scale-95 transition"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
              </div>

              {/* Speed Toggles */}
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#09090b] border border-[#27272a]">
                {SPEEDS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSpeed(s)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold tabular-nums transition ${
                      speed === s
                        ? 'bg-zinc-800 text-cyan-300 border border-cyan-500/40'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {s}x
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Exercise Specs & Form Cues */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                      {activeExercise.muscleArea}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-zinc-800 text-zinc-300 border border-[#27272a]">
                      {activeExercise.posture}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onToggleOptionalExercise(activeExercise.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${
                      activeIsOptional
                        ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                        : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                    }`}
                  >
                    <Bookmark className="w-3 h-3" />
                    {activeIsOptional ? 'Optional' : 'Core Staple'}
                  </button>
                </div>

                <h2 className="text-xl font-bold text-white">
                  {activeExercise.name}
                </h2>
                <p className="text-sm text-cyan-400/90 font-medium mt-1">
                  {activeExercise.equipment}
                </p>
              </div>

              {/* Target Muscles */}
              <div className="rounded-xl bg-[#09090b] border border-[#27272a] p-3.5 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                  Active Target Muscles
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeExercise.primaryMuscles.map((m) => (
                    <span
                      key={m}
                      className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                    >
                      {m}
                    </span>
                  ))}
                  {activeExercise.secondaryMuscles.map((m) => (
                    <span
                      key={m}
                      className="px-2.5 py-1 rounded-lg text-xs font-medium bg-cyan-500/10 text-cyan-300 border border-cyan-500/25"
                    >
                      {m}
                    </span>
                  ))}
                </div>
              </div>

              {/* Form Cues */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Upright Form Cues
                </h3>
                <ul className="space-y-2">
                  {activeExercise.cues.map((cue, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 text-sm text-zinc-300 leading-relaxed"
                    >
                      <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                      <span>{cue}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => onLogExercise(activeExercise.id)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm active:scale-[0.99] transition shadow-[0_0_20px_rgba(16,185,129,0.2)]"
              >
                <Dumbbell className="w-4 h-4" />
                Log This Exercise
              </button>

              <a
                href={getExerciseVideoUrl(activeExercise)}
                target="_blank"
                rel="noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#09090b] hover:bg-zinc-800 border border-[#27272a] hover:border-rose-500/40 text-zinc-200 text-xs font-semibold transition"
              >
                <Video className="w-3.5 h-3.5 text-rose-400" />
                Watch Real Video Tutorial on YouTube
                <ExternalLink className="w-3 h-3 text-zinc-500" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Grouped Exercise Cards by Muscle Area */}
      {groupedByArea.length === 0 ? (
        <div className="rounded-2xl bg-[#18181b] border border-dashed border-[#27272a] p-8 text-center space-y-3">
          <p className="text-sm font-medium text-zinc-300">
            No exercises match your current filters &amp; equipment
          </p>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={onOpenEquipment}
              className="px-3.5 py-2 rounded-xl bg-cyan-500 text-zinc-950 text-xs font-semibold"
            >
              Manage Gym Equipment
            </button>
            <button
              type="button"
              onClick={() => {
                setShowOptional(true);
                setAvailableOnly(false);
                setAreaFilter('All');
              }}
              className="px-3.5 py-2 rounded-xl bg-zinc-800 text-zinc-200 text-xs font-semibold"
            >
              Show All Exercises
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {groupedByArea.map(({ area, items }) => (
            <section key={area} className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-sm font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-2">
                  <span>{area}</span>
                  <span className="text-xs font-normal text-zinc-500 tabular-nums">
                    ({items.length})
                  </span>
                </h2>
                <span className="text-[11px] text-zinc-500">
                  Tap Core/Optional to customize
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {items.map((ex) => {
                  const isSelected = ex.id === activeExercise?.id;
                  const isOpt = optionalExerciseIds.has(ex.id);
                  const isAvail = isExerciseAvailable(ex, availableEquipmentIds);

                  return (
                    <div
                      key={ex.id}
                      onClick={() => handleSelectCard(ex.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleSelectCard(ex.id);
                        }
                      }}
                      className={`group flex flex-col justify-between gap-3 p-4 rounded-2xl border text-left cursor-pointer transition-all ${
                        !isAvail ? 'opacity-60' : ''
                      } ${
                        isSelected
                          ? 'bg-cyan-500/10 border-cyan-500/50 shadow-[0_0_20px_rgba(6,182,212,0.12)]'
                          : 'bg-[#18181b] border-[#27272a] hover:border-zinc-600'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleOptionalExercise(ex.id);
                              }}
                              title="Toggle Core vs Optional"
                              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition ${
                                isOpt
                                  ? 'bg-amber-500/15 border-amber-500/35 text-amber-300 hover:bg-amber-500/25'
                                  : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300 hover:bg-emerald-500/20'
                              }`}
                            >
                              {isOpt ? 'Optional' : 'Core'}
                            </button>
                            {ex.isCustom && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                                Custom
                              </span>
                            )}
                            {!isAvail && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/30">
                                Gear Off
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1">
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-[#09090b] text-zinc-400 border border-[#27272a]">
                              {ex.posture}
                            </span>
                            {ex.isCustom && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteCustomExercise(ex.id);
                                }}
                                aria-label={`Delete custom exercise ${ex.name}`}
                                className="p-1 rounded text-zinc-500 hover:text-rose-400 transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div>
                          <h3 className="font-semibold text-white group-hover:text-cyan-300 transition-colors">
                            {ex.name}
                          </h3>
                          <p className="text-xs text-zinc-400 mt-0.5 line-clamp-1">
                            {ex.equipment}
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-1">
                          {ex.primaryMuscles.map((m) => (
                            <span
                              key={m}
                              className="text-[11px] px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-300 border border-emerald-500/20"
                            >
                              {m}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#27272a]">
                        <span className="text-xs text-zinc-400">
                          {isSelected ? 'Now Playing' : 'Tap to animate'}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onLogExercise(ex.id);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500 text-emerald-300 hover:text-zinc-950 border border-emerald-500/30 text-xs font-semibold transition"
                        >
                          <Dumbbell className="w-3.5 h-3.5" />
                          Log This
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
