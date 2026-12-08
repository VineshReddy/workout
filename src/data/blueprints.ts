import { ExerciseDefinition, ExerciseId, MuscleArea } from '../types';
import { isExerciseAvailable } from './equipment';

export interface BlueprintSlot {
  id: string;
  area: MuscleArea;
  /** Short focus title, e.g. "Triceps — Pushdown (Lateral & Medial)" */
  title: string;
  /** Why this slot matters / which head or movement plane it covers */
  subFocus: string;
  required: boolean;
  /** Curated exercise IDs that specifically target this head/angle */
  optionIds: ExerciseId[];
  /** Optional part badge when multiple mandatory slots cover one muscle (e.g. "1 of 2") */
  partLabel?: string;
}

export interface WorkoutBlueprint {
  id: string;
  name: string;
  subtitle: string;
  setsPerExercise: number;
  slots: BlueprintSlot[];
}

const FULL_BODY_A_SLOTS: BlueprintSlot[] = [
  {
    id: 'fba-quad-compound',
    area: 'Quads & Glutes',
    title: 'Quads & Glutes — Compound Press / Squat',
    subFocus: 'Heavy lower-body base movement',
    required: true,
    optionIds: ['leg-press', 'db-goblet-squat', 'db-bulgarian-split-squat', 'db-step-ups'],
  },
  {
    id: 'fba-chest-press',
    area: 'Chest',
    title: 'Chest — Compound Press',
    subFocus: 'Primary pressing mass builder',
    required: true,
    optionIds: ['seated-chest-press', 'incline-db-press', 'power-tower-chest-dips'],
  },
  {
    id: 'fba-lats-vertical',
    area: 'Lats & Back',
    title: 'Lats — Vertical Pull',
    subFocus: 'Builds upper-back V-taper width',
    required: true,
    optionIds: ['lat-pulldown', 'pull-ups'],
  },
  {
    id: 'fba-hamstrings',
    area: 'Hamstrings',
    title: 'Hamstrings — Curl or Hip Hinge',
    subFocus: 'Posterior thigh strength & balance',
    required: true,
    optionIds: ['seated-leg-curl', 'db-rdl'],
  },
  {
    id: 'fba-side-delts',
    area: 'Shoulders',
    title: 'Shoulders — Side Delts',
    subFocus: 'Caps & widens shoulder silhouette',
    required: true,
    optionIds: ['cable-lateral-raise', 'db-lateral-raise', 'band-lateral-raise'],
  },
  {
    id: 'fba-triceps-pushdown',
    area: 'Triceps',
    title: 'Triceps — Lateral & Medial Heads',
    subFocus: 'Arms at sides (pushdown / dip plane)',
    required: true,
    partLabel: 'Triceps 1 of 2',
    optionIds: ['rope-tricep-pushdown', 'power-tower-chest-dips'],
  },
  {
    id: 'fba-triceps-overhead',
    area: 'Triceps',
    title: 'Triceps — Long Head (Overhead Stretch)',
    subFocus: 'Overhead angle required to hit the largest tricep head',
    required: true,
    partLabel: 'Triceps 2 of 2',
    optionIds: ['overhead-cable-tricep-ext', 'db-overhead-tricep-ext'],
  },
  {
    id: 'fba-conditioning',
    area: 'Cardio & Conditioning',
    title: 'Optional Light Finisher / Warm-Up',
    subFocus: '5–10 min easy blood flow (keep brief while lean-bulking)',
    required: false,
    optionIds: [
      'incline-treadmill-walk',
      'spin-bike-ride',
      'nexersys-boxing',
      'battle-rope-waves',
      'climbmill-intervals',
    ],
  },
];

const FULL_BODY_B_SLOTS: BlueprintSlot[] = [
  {
    id: 'fbb-quad-iso',
    area: 'Quads & Glutes',
    title: 'Quads — Knee Extension / Focused Quad',
    subFocus: 'Direct rectus femoris & quad sweep',
    required: true,
    optionIds: ['leg-extension', 'supported-sissy-squat', 'db-goblet-squat', 'db-bulgarian-split-squat'],
  },
  {
    id: 'fbb-shoulders-press',
    area: 'Shoulders',
    title: 'Shoulders — Overhead Press',
    subFocus: 'Front & side delt compound strength',
    required: true,
    optionIds: ['seated-shoulder-press', 'seated-db-shoulder-press'],
  },
  {
    id: 'fbb-back-row',
    area: 'Lats & Back',
    title: 'Mid-Back & Lats — Horizontal Row',
    subFocus: 'Builds back thickness & rhomboids',
    required: true,
    optionIds: ['cable-row', 'one-arm-db-row', 'trx-inverted-row'],
  },
  {
    id: 'fbb-chest-fly',
    area: 'Chest',
    title: 'Chest — Fly / Horizontal Squeeze',
    subFocus: 'Full pectoral stretch & peak contraction',
    required: true,
    optionIds: ['pec-fly', 'cable-chest-fly', 'incline-db-press'],
  },
  {
    id: 'fbb-rear-delts',
    area: 'Shoulders',
    title: 'Shoulders — Rear Delts',
    subFocus: '3D shoulder balance & upright posture',
    required: true,
    optionIds: ['rear-delt-fly', 'cable-face-pull'],
  },
  {
    id: 'fbb-biceps-supinated',
    area: 'Biceps',
    title: 'Biceps — Main Curl (Short & Long Head)',
    subFocus: 'Palms-up supinated curl for bicep peak',
    required: true,
    partLabel: 'Biceps 1 of 2',
    optionIds: ['cable-bicep-curl', 'db-bicep-curl'],
  },
  {
    id: 'fbb-biceps-brachialis',
    area: 'Biceps',
    title: 'Biceps — Brachialis / Long-Head Stretch',
    subFocus: 'Neutral hammer or behind-torso stretch for full arm thickness',
    required: true,
    partLabel: 'Biceps 2 of 2',
    optionIds: ['db-hammer-curl', 'incline-db-curl'],
  },
  {
    id: 'fbb-calves',
    area: 'Calves',
    title: 'Calves — Plantar Flexion',
    subFocus: 'Full stretch & squeeze at top',
    required: true,
    optionIds: ['calf-raise', 'standing-db-calf-raise'],
  },
];

export const WORKOUT_BLUEPRINTS: WorkoutBlueprint[] = [
  {
    id: 'ramp-up-a',
    name: 'Workout A (Wk 1–2)',
    subtitle: '2 sets/exercise · Pick your choices per focus area',
    setsPerExercise: 2,
    slots: FULL_BODY_A_SLOTS,
  },
  {
    id: 'ramp-up-b',
    name: 'Workout B (Wk 1–2)',
    subtitle: '2 sets/exercise · Alternate with A, 3×/week',
    setsPerExercise: 2,
    slots: FULL_BODY_B_SLOTS,
  },
  {
    id: 'full-body-a',
    name: 'Workout A (Wk 3+)',
    subtitle: '3 sets/exercise · Full growth volume',
    setsPerExercise: 3,
    slots: FULL_BODY_A_SLOTS,
  },
  {
    id: 'full-body-b',
    name: 'Workout B (Wk 3+)',
    subtitle: '3 sets/exercise · Full growth volume',
    setsPerExercise: 3,
    slots: FULL_BODY_B_SLOTS,
  },
  {
    id: 'upper',
    name: 'Upper Body',
    subtitle: '3 sets · Complete Chest, Back, Shoulders, Biceps (2) & Triceps (2)',
    setsPerExercise: 3,
    slots: [
      {
        id: 'up-chest-press',
        area: 'Chest',
        title: 'Chest — Compound Press',
        subFocus: 'Primary pressing strength',
        required: true,
        partLabel: 'Chest 1 of 2',
        optionIds: ['seated-chest-press', 'incline-db-press', 'power-tower-chest-dips'],
      },
      {
        id: 'up-chest-fly',
        area: 'Chest',
        title: 'Chest — Isolation Fly',
        subFocus: 'Peak pectoral squeeze',
        required: true,
        partLabel: 'Chest 2 of 2',
        optionIds: ['pec-fly', 'cable-chest-fly'],
      },
      {
        id: 'up-back-vertical',
        area: 'Lats & Back',
        title: 'Lats — Vertical Pull',
        subFocus: 'Back width',
        required: true,
        partLabel: 'Back 1 of 2',
        optionIds: ['lat-pulldown', 'pull-ups'],
      },
      {
        id: 'up-back-row',
        area: 'Lats & Back',
        title: 'Mid-Back — Horizontal Row',
        subFocus: 'Back thickness & posture',
        required: true,
        partLabel: 'Back 2 of 2',
        optionIds: ['cable-row', 'one-arm-db-row', 'trx-inverted-row'],
      },
      {
        id: 'up-shoulders-side',
        area: 'Shoulders',
        title: 'Shoulders — Overhead or Lateral Raise',
        subFocus: 'Front & side delt width',
        required: true,
        partLabel: 'Shoulders 1 of 2',
        optionIds: [
          'seated-shoulder-press',
          'seated-db-shoulder-press',
          'cable-lateral-raise',
          'db-lateral-raise',
        ],
      },
      {
        id: 'up-shoulders-rear',
        area: 'Shoulders',
        title: 'Shoulders — Rear Delts',
        subFocus: 'Posterior delts & shoulder health',
        required: true,
        partLabel: 'Shoulders 2 of 2',
        optionIds: ['rear-delt-fly', 'cable-face-pull'],
      },
      {
        id: 'up-biceps-1',
        area: 'Biceps',
        title: 'Biceps — Supinated Curl',
        subFocus: 'Main bicep peak',
        required: true,
        partLabel: 'Biceps 1 of 2',
        optionIds: ['cable-bicep-curl', 'db-bicep-curl'],
      },
      {
        id: 'up-biceps-2',
        area: 'Biceps',
        title: 'Biceps — Hammer / Incline Stretch',
        subFocus: 'Brachialis & long-head thickness',
        required: true,
        partLabel: 'Biceps 2 of 2',
        optionIds: ['db-hammer-curl', 'incline-db-curl'],
      },
      {
        id: 'up-triceps-1',
        area: 'Triceps',
        title: 'Triceps — Pushdown (Lateral & Medial)',
        subFocus: 'Arms at sides',
        required: true,
        partLabel: 'Triceps 1 of 2',
        optionIds: ['rope-tricep-pushdown', 'power-tower-chest-dips'],
      },
      {
        id: 'up-triceps-2',
        area: 'Triceps',
        title: 'Triceps — Overhead Stretch (Long Head)',
        subFocus: 'Full overhead stretch for tricep mass',
        required: true,
        partLabel: 'Triceps 2 of 2',
        optionIds: ['overhead-cable-tricep-ext', 'db-overhead-tricep-ext'],
      },
    ],
  },
  {
    id: 'lower',
    name: 'Lower & Posterior',
    subtitle: '3 sets · Quads (2), Hamstrings (2), Calves & Posterior Chain',
    setsPerExercise: 3,
    slots: [
      {
        id: 'lo-quad-compound',
        area: 'Quads & Glutes',
        title: 'Quads & Glutes — Heavy Compound',
        subFocus: 'Primary leg mass builder',
        required: true,
        partLabel: 'Quads 1 of 2',
        optionIds: ['leg-press', 'db-goblet-squat', 'db-bulgarian-split-squat', 'db-step-ups'],
      },
      {
        id: 'lo-quad-iso',
        area: 'Quads & Glutes',
        title: 'Quads — Direct Knee Extension',
        subFocus: 'Isolates rectus femoris & quad sweep',
        required: true,
        partLabel: 'Quads 2 of 2',
        optionIds: ['leg-extension', 'supported-sissy-squat'],
      },
      {
        id: 'lo-ham-curl',
        area: 'Hamstrings',
        title: 'Hamstrings — Knee Flexion (Curl)',
        subFocus: 'Hits lower & short-head hamstrings',
        required: true,
        partLabel: 'Hamstrings 1 of 2',
        optionIds: ['seated-leg-curl'],
      },
      {
        id: 'lo-ham-hinge',
        area: 'Hamstrings',
        title: 'Hamstrings & Glutes — Hip Hinge',
        subFocus: 'Hits upper hamstrings & glutes under stretch',
        required: true,
        partLabel: 'Hamstrings 2 of 2',
        optionIds: ['db-rdl'],
      },
      {
        id: 'lo-calves',
        area: 'Calves',
        title: 'Calves — Plantar Flexion',
        subFocus: 'Gastrocnemius & soleus',
        required: true,
        optionIds: ['calf-raise', 'standing-db-calf-raise'],
      },
      {
        id: 'lo-glute-opt',
        area: 'Quads & Glutes',
        title: 'Glutes — Isolation Finisher',
        subFocus: 'Optional glute isolation',
        required: false,
        optionIds: ['cable-glute-kickback', 'db-bulgarian-split-squat', 'db-step-ups'],
      },
      {
        id: 'lo-back-opt',
        area: 'Lats & Back',
        title: 'Lower Back — Erector Spinae',
        subFocus: 'Optional upright spinal stability',
        required: false,
        optionIds: ['lower-back-extension'],
      },
    ],
  },
];

/**
 * Resolves available exercise options for a given blueprint slot based on the user's
 * currently enabled gym equipment. Also includes matching custom exercises added by the user.
 */
export function getAvailableSlotOptions(
  slot: BlueprintSlot,
  allExercises: ExerciseDefinition[],
  exerciseMap: Record<string, ExerciseDefinition>,
  availableEquipmentIds: Set<string>
): ExerciseDefinition[] {
  const result: ExerciseDefinition[] = [];
  const seen = new Set<string>();

  // 1. Curated head/angle-specific options that are available on current equipment
  for (const id of slot.optionIds) {
    const ex = exerciseMap[id];
    if (ex && !seen.has(ex.id) && isExerciseAvailable(ex, availableEquipmentIds)) {
      result.push(ex);
      seen.add(ex.id);
    }
  }

  // 2. Include any custom exercises the user added for the same muscle area
  for (const ex of allExercises) {
    if (
      ex.isCustom &&
      ex.muscleArea === slot.area &&
      !seen.has(ex.id) &&
      isExerciseAvailable(ex, availableEquipmentIds)
    ) {
      result.push(ex);
      seen.add(ex.id);
    }
  }

  // 3. Fallback: if user turned off all equipment for the curated options (e.g., travel mode),
  //    automatically offer any OTHER available exercise in the exact same muscleArea!
  if (result.length === 0) {
    for (const ex of allExercises) {
      if (
        ex.muscleArea === slot.area &&
        !seen.has(ex.id) &&
        isExerciseAvailable(ex, availableEquipmentIds)
      ) {
        result.push(ex);
        seen.add(ex.id);
      }
    }
  }

  return result;
}
