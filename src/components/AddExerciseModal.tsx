import React, { useState } from 'react';
import { X, Plus, Sparkles } from 'lucide-react';
import {
  BuiltInExerciseId,
  EquipmentBrand,
  ExerciseCategory,
  ExerciseDefinition,
} from '../types';
import { generateId } from '../utils/dates';

interface AddExerciseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddExercise: (exercise: ExerciseDefinition) => void;
}

const CATEGORIES: ExerciseCategory[] = ['Push', 'Pull', 'Legs'];

const BRAND_OPTIONS: EquipmentBrand[] = [
  'Nautilus Instinct',
  'Matrix Functional Trainer',
  'Free Weights',
  'Cable / Machine',
  'Bands / Bodyweight',
];

const ANIMATION_PRESETS: Array<{
  id: BuiltInExerciseId;
  label: string;
  category: ExerciseCategory;
}> = [
  { id: 'seated-chest-press', label: 'Horizontal Push / Press', category: 'Push' },
  { id: 'seated-shoulder-press', label: 'Overhead Press', category: 'Push' },
  { id: 'pec-fly', label: 'Chest Fly / Squeeze', category: 'Push' },
  { id: 'cable-lateral-raise', label: 'Standing Raise / Lateral', category: 'Push' },
  { id: 'lat-pulldown', label: 'Overhead Vertical Pull', category: 'Pull' },
  { id: 'cable-row', label: 'Horizontal Row / Pull', category: 'Pull' },
  { id: 'rear-delt-fly', label: 'Reverse Fly / Upper Back', category: 'Pull' },
  { id: 'cable-bicep-curl', label: 'Standing Arm Curl', category: 'Pull' },
  { id: 'rope-tricep-pushdown', label: 'Cable Pushdown / Extension', category: 'Pull' },
  { id: 'leg-press', label: 'Lower-Body Press / Squat Pattern', category: 'Legs' },
  { id: 'leg-extension', label: 'Seated Knee Extension', category: 'Legs' },
  { id: 'seated-leg-curl', label: 'Seated Hamstring Curl', category: 'Legs' },
  { id: 'calf-raise', label: 'Calf Raise / Ankle Press', category: 'Legs' },
  { id: 'lower-back-extension', label: 'Hip Hinge / Back Extension', category: 'Legs' },
];

export const AddExerciseModal: React.FC<AddExerciseModalProps> = ({
  isOpen,
  onClose,
  onAddExercise,
}) => {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ExerciseCategory>('Push');
  const [brand, setBrand] = useState<EquipmentBrand>('Free Weights');
  const [equipment, setEquipment] = useState('');
  const [posture, setPosture] = useState<'Seated' | 'Standing' | 'Seated / Standing'>('Standing');
  const [primaryMuscles, setPrimaryMuscles] = useState('');
  const [secondaryMuscles, setSecondaryMuscles] = useState('');
  const [defaultSets, setDefaultSets] = useState(3);
  const [defaultReps, setDefaultReps] = useState(10);
  const [repCeiling, setRepCeiling] = useState(12);
  const [animationPreset, setAnimationPreset] =
    useState<BuiltInExerciseId>('seated-chest-press');
  const [cuesText, setCuesText] = useState('');
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleCategoryChange = (next: ExerciseCategory) => {
    setCategory(next);
    const defaultPreset = ANIMATION_PRESETS.find((p) => p.category === next);
    if (defaultPreset) {
      setAnimationPreset(defaultPreset.id);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Enter an exercise name.');
      return;
    }

    const primaries = primaryMuscles
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const secondaries = secondaryMuscles
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const cues = cuesText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    const slug = trimmedName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 28);

    const newExercise: ExerciseDefinition = {
      id: `${slug || 'custom'}-${generateId('ex').slice(-5)}`,
      name: trimmedName,
      shortName: trimmedName.slice(0, 22),
      category,
      brand,
      equipment: equipment.trim() || String(brand),
      posture,
      primaryMuscles: primaries.length > 0 ? primaries : [category],
      secondaryMuscles: secondaries,
      exertionVerb:
        category === 'Push' ? 'Push' : category === 'Pull' ? 'Pull' : 'Press',
      cycleDurationSec: 4.0,
      exertionRatio: 0.42,
      cues:
        cues.length > 0
          ? cues
          : [
              'Maintain tall upright posture and brace smoothly before each rep.',
              'Exhale during the effort phase and control the eccentric return for 2–3 seconds.',
            ],
      defaultSets: Math.max(1, Math.min(8, defaultSets)),
      defaultReps: Math.max(1, Math.min(50, defaultReps)),
      repCeiling: Math.max(5, Math.min(50, repCeiling)),
      animationPreset,
      isCustom: true,
    };

    onAddExercise(newExercise);
    setName('');
    setEquipment('');
    setPrimaryMuscles('');
    setSecondaryMuscles('');
    setCuesText('');
    setError('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#18181b] border border-[#27272a] overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#27272a]">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-cyan-400" />
            <h2 className="text-base font-bold text-white">Add New Exercise</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">
              Exercise Name *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
              placeholder="e.g. Incline Dumbbell Press, Face Pull, Hack Squat"
              maxLength={60}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#09090b] border border-[#27272a] text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) =>
                  handleCategoryChange(e.target.value as ExerciseCategory)
                }
                className="w-full px-3 py-2.5 rounded-xl bg-[#09090b] border border-[#27272a] text-xs text-zinc-100 focus:outline-none focus:border-cyan-500"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Posture
              </label>
              <select
                value={posture}
                onChange={(e) =>
                  setPosture(
                    e.target.value as 'Seated' | 'Standing' | 'Seated / Standing'
                  )
                }
                className="w-full px-3 py-2.5 rounded-xl bg-[#09090b] border border-[#27272a] text-xs text-zinc-100 focus:outline-none focus:border-cyan-500"
              >
                <option value="Standing">Standing</option>
                <option value="Seated">Seated</option>
                <option value="Seated / Standing">Seated / Standing</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Equipment Type
              </label>
              <select
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#09090b] border border-[#27272a] text-xs text-zinc-100 focus:outline-none focus:border-cyan-500"
              >
                {BRAND_OPTIONS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Specific Machine / Attachment
              </label>
              <input
                type="text"
                value={equipment}
                onChange={(e) => setEquipment(e.target.value)}
                placeholder="e.g. Dumbbells, Matrix Rope"
                maxLength={60}
                className="w-full px-3 py-2.5 rounded-xl bg-[#09090b] border border-[#27272a] text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">
              60fps Visualizer Motion Pattern
            </label>
            <select
              value={animationPreset}
              onChange={(e) =>
                setAnimationPreset(e.target.value as BuiltInExerciseId)
              }
              className="w-full px-3 py-2.5 rounded-xl bg-[#09090b] border border-[#27272a] text-xs text-zinc-100 focus:outline-none focus:border-cyan-500"
            >
              {ANIMATION_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.category} — {p.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Primary Muscles (comma-separated)
              </label>
              <input
                type="text"
                value={primaryMuscles}
                onChange={(e) => setPrimaryMuscles(e.target.value)}
                placeholder="e.g. Upper Chest, Front Delts"
                className="w-full px-3 py-2 rounded-xl bg-[#09090b] border border-[#27272a] text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Secondary Muscles (optional)
              </label>
              <input
                type="text"
                value={secondaryMuscles}
                onChange={(e) => setSecondaryMuscles(e.target.value)}
                placeholder="e.g. Triceps"
                className="w-full px-3 py-2 rounded-xl bg-[#09090b] border border-[#27272a] text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                Default Sets
              </label>
              <input
                type="number"
                min={1}
                max={8}
                value={defaultSets}
                onChange={(e) => setDefaultSets(Number(e.target.value) || 3)}
                className="w-full px-3 py-2 rounded-xl bg-[#09090b] border border-[#27272a] text-xs font-semibold text-white tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                Target Reps
              </label>
              <input
                type="number"
                min={1}
                max={50}
                value={defaultReps}
                onChange={(e) => setDefaultReps(Number(e.target.value) || 10)}
                className="w-full px-3 py-2 rounded-xl bg-[#09090b] border border-[#27272a] text-xs font-semibold text-white tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                Bump At Reps
              </label>
              <input
                type="number"
                min={5}
                max={50}
                value={repCeiling}
                onChange={(e) => setRepCeiling(Number(e.target.value) || 12)}
                className="w-full px-3 py-2 rounded-xl bg-[#09090b] border border-[#27272a] text-xs font-semibold text-white tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">
              Form Cues (one per line, optional)
            </label>
            <textarea
              rows={2}
              value={cuesText}
              onChange={(e) => setCuesText(e.target.value)}
              placeholder="Keep chest tall&#10;Control the lowering phase for 2 seconds"
              className="w-full px-3 py-2 rounded-xl bg-[#09090b] border border-[#27272a] text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-cyan-500"
            />
          </div>

          {error && <p className="text-xs text-rose-400 font-medium">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#27272a]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-zinc-800 text-xs font-semibold text-zinc-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-zinc-950 text-xs font-semibold transition"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              Add to Library
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
