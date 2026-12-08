import React, { useMemo, useState, useRef } from 'react';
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
} from 'lucide-react';
import { getExerciseVideoUrl } from '../data/exercises';
import { ExerciseCategory, ExerciseDefinition, ExerciseId } from '../types';
import { BreathingState, ExerciseCanvas } from './ExerciseCanvas';

interface ExerciseLibraryProps {
  exercises: ExerciseDefinition[];
  showLowerBackExtension: boolean;
  onToggleLowerBackExtension: () => void;
  onLogExercise: (exerciseId: ExerciseId) => void;
  onOpenAddExercise: () => void;
  onDeleteCustomExercise: (id: ExerciseId) => void;
}

type CategoryFilter = 'All' | ExerciseCategory;

const CATEGORIES: CategoryFilter[] = ['All', 'Push', 'Pull', 'Legs'];
const SPEEDS = [0.5, 1, 1.5] as const;

export const ExerciseLibrary: React.FC<ExerciseLibraryProps> = ({
  exercises,
  showLowerBackExtension,
  onToggleLowerBackExtension,
  onLogExercise,
  onOpenAddExercise,
  onDeleteCustomExercise,
}) => {
  const [category, setCategory] = useState<CategoryFilter>('All');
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
      if (ex.optional && !showLowerBackExtension) return false;
      if (category !== 'All' && ex.category !== category) return false;
      return true;
    });
  }, [exercises, category, showLowerBackExtension]);

  const activeIndex = useMemo(() => {
    const idx = visibleExercises.findIndex((ex) => ex.id === selectedId);
    return idx >= 0 ? idx : 0;
  }, [visibleExercises, selectedId]);

  const activeExercise = visibleExercises[activeIndex] ?? exercises[0];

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
      {/* Header + Filters */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Animated Exercise Library
          </h1>
          <p className="text-sm text-zinc-400 mt-0.5">
            Upright Nautilus Instinct &amp; Matrix Functional Trainer visual guide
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
            onClick={onToggleLowerBackExtension}
            className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
              showLowerBackExtension
                ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                : 'bg-[#18181b] border-[#27272a] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {showLowerBackExtension ? (
              <Eye className="w-3.5 h-3.5" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" />
            )}
            Lower Back Ext.
          </button>
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {CATEGORIES.map((cat) => {
          const count = exercises.filter((e) => {
            if (e.optional && !showLowerBackExtension) return false;
            return cat === 'All' ? true : e.category === cat;
          }).length;
          const active = category === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`shrink-0 px-4 py-2 rounded-xl text-sm font-medium border transition-all ${
                active
                  ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-300 shadow-[0_0_16px_rgba(6,182,212,0.15)]'
                  : 'bg-[#18181b] border-[#27272a] text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
              }`}
            >
              {cat}
              <span
                className={`ml-1.5 text-xs ${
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
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                  {activeExercise.category}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-zinc-800 text-zinc-300 border border-[#27272a]">
                  {activeExercise.posture}
                </span>
                {activeExercise.optional && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    Optional
                  </span>
                )}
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

      {/* Exercise Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
        {visibleExercises.map((ex, idx) => {
          const isSelected = ex.id === activeExercise.id;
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
                isSelected
                  ? 'bg-cyan-500/10 border-cyan-500/50 shadow-[0_0_20px_rgba(6,182,212,0.12)]'
                  : 'bg-[#18181b] border-[#27272a] hover:border-zinc-600'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-mono text-zinc-500">
                      #{String(idx + 1).padStart(2, '0')}
                    </span>
                    {ex.isCustom && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                        Custom
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-zinc-800 text-zinc-300">
                      {ex.category}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#09090b] text-zinc-400 border border-[#27272a]">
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
                  Log This Exercise
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
