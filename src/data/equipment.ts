import {
  EquipmentCategory,
  EquipmentItem,
  ExerciseDefinition,
  ExerciseId,
} from '../types';

export const EQUIPMENT_CATEGORIES: EquipmentCategory[] = [
  'Weight Machines',
  'Cable',
  'Free Weights & Benches',
  'Bodyweight & Other',
  'Cardio',
  'Studio / Functional',
];

export const DEFAULT_EQUIPMENT: EquipmentItem[] = [
  // Weight machines (Nautilus Instinct line)
  {
    id: 'nautilus-pec-rear',
    name: 'Nautilus Pec Fly / Rear Delt',
    category: 'Weight Machines',
    details: 'Nautilus Instinct dual pec fly & rear delt machine',
    available: true,
  },
  {
    id: 'nautilus-back',
    name: 'Nautilus Ab Crunch / Lower Back',
    category: 'Weight Machines',
    details: 'Nautilus Instinct selectorized lower back extension (crunches excluded)',
    available: true,
  },
  {
    id: 'nautilus-multi-press',
    name: 'Nautilus Chest / Shoulder Multi-Press',
    category: 'Weight Machines',
    details: 'Nautilus Instinct adjustable seated chest & overhead press',
    available: true,
  },
  {
    id: 'nautilus-leg-ext-curl',
    name: 'Nautilus Leg Extension / Leg Curl',
    category: 'Weight Machines',
    details: 'Nautilus Instinct dual seated quad extension & hamstring curl',
    available: true,
  },
  {
    id: 'nautilus-leg-press',
    name: 'Nautilus Leg Press / Calf Raise',
    category: 'Weight Machines',
    details: 'Nautilus Instinct seated leg press & calf raise sled',
    available: true,
  },

  // Cable
  {
    id: 'matrix-cable',
    name: 'Matrix Functional Trainer',
    category: 'Cable',
    details:
      'Dual adjustable pulleys, pull-up bar with climbing grips, rope, D-handles, V-bar, curl bar, ankle strap',
    available: true,
  },

  // Free weights and benches
  {
    id: 'dumbbells',
    name: 'Dumbbell Rack (Rubber & Hex)',
    category: 'Free Weights & Benches',
    details: 'Round rubber dumbbells plus small hex dumbbells',
    available: true,
  },
  {
    id: 'adjustable-benches',
    name: 'Matrix Adjustable Benches (×2)',
    category: 'Free Weights & Benches',
    details: 'Flat, incline & upright seated positions',
    available: true,
  },

  // Bodyweight and other
  {
    id: 'tag-power-tower',
    name: 'TAG Power Tower',
    category: 'Bodyweight & Other',
    details: 'Pull-ups, dips, and upright knee raises station',
    available: true,
  },
  {
    id: 'sissy-squat-station',
    name: 'TAG Sissy Squat Station',
    category: 'Bodyweight & Other',
    details: 'Wheeled TAG station with shin pads, foot plates & handles',
    available: true,
  },
  {
    id: 'nexersys-boxing',
    name: 'Nexersys Interactive Boxing Trainer',
    category: 'Bodyweight & Other',
    details: 'Interactive strike pads & conditioning rounds',
    available: true,
  },

  // Cardio
  {
    id: 'matrix-treadmill',
    name: 'Matrix Treadmills (×2)',
    category: 'Cardio',
    details: 'Touchscreen commercial treadmills with incline',
    available: true,
  },
  {
    id: 'matrix-elliptical',
    name: 'Matrix Elliptical',
    category: 'Cardio',
    details: 'Low-impact full-body elliptical trainer',
    available: true,
  },
  {
    id: 'matrix-climbmill',
    name: 'Matrix ClimbMill Stair Climber',
    category: 'Cardio',
    details: 'Revolving staircase climber',
    available: true,
  },
  {
    id: 'proform-spin-bike',
    name: 'ProForm "Le Tour de France" Spin Bikes (×2+)',
    category: 'Cardio',
    details: 'iFit interactive spin bikes',
    available: true,
  },
  {
    id: 'schwinn-spin-bike',
    name: 'Schwinn Spin Bikes (Main + Studio)',
    category: 'Cardio',
    details: '1 on main floor + ~4 in studio',
    available: true,
  },

  // Studio / functional area
  {
    id: 'stability-balls',
    name: 'Stability Balls (3 Sizes)',
    category: 'Studio / Functional',
    available: true,
  },
  {
    id: 'medicine-balls',
    name: 'Medicine Balls (Multi-Weight)',
    category: 'Studio / Functional',
    available: true,
  },
  {
    id: 'bosu',
    name: 'BOSU Balance Trainer',
    category: 'Studio / Functional',
    available: true,
  },
  {
    id: 'trx',
    name: 'TRX Suspension Trainer',
    category: 'Studio / Functional',
    available: true,
  },
  {
    id: 'foam-roller',
    name: 'Foam Roller',
    category: 'Studio / Functional',
    available: true,
  },
  {
    id: 'resistance-bands',
    name: 'Resistance Bands',
    category: 'Studio / Functional',
    available: true,
  },
  {
    id: 'battle-rope',
    name: 'Battle Rope',
    category: 'Studio / Functional',
    available: true,
  },
  {
    id: 'cones',
    name: 'Orange Cone Markers',
    category: 'Studio / Functional',
    available: true,
  },
  {
    id: 'exercise-mats',
    name: 'Exercise Mats',
    category: 'Studio / Functional',
    available: true,
  },
  {
    id: 'step-platforms',
    name: 'Step Platforms',
    category: 'Studio / Functional',
    available: true,
  },
];

export function getAvailableEquipmentSet(equipment: EquipmentItem[]): Set<string> {
  return new Set(equipment.filter((item) => item.available).map((item) => item.id));
}

export function isExerciseAvailable(
  exercise: ExerciseDefinition,
  availableEquipmentIds: Set<string>
): boolean {
  if (!exercise.requiredEquipmentIds || exercise.requiredEquipmentIds.length === 0) {
    return true;
  }
  return exercise.requiredEquipmentIds.every((id) => availableEquipmentIds.has(id));
}

export interface RoutineAdaptationSwap {
  fromName: string;
  toName: string | null;
}

/**
 * Adapts a list of template or session exercise IDs to the user's currently available gym equipment.
 * Any exercise whose required equipment is unavailable is automatically replaced with the best
 * available same-muscle-area alternative (preferring non-optional Core exercises first).
 */
export function adaptExerciseIdsToEquipment(
  exerciseIds: ExerciseId[],
  allExercises: ExerciseDefinition[],
  exerciseMap: Record<string, ExerciseDefinition>,
  availableEquipmentIds: Set<string>,
  optionalExerciseIds: Set<string>
): { adaptedIds: ExerciseId[]; swaps: RoutineAdaptationSwap[] } {
  const adaptedIds: ExerciseId[] = [];
  const usedIds = new Set<ExerciseId>();
  const swaps: RoutineAdaptationSwap[] = [];

  for (const id of exerciseIds) {
    const original = exerciseMap[id];
    if (!original) continue;

    if (isExerciseAvailable(original, availableEquipmentIds)) {
      if (!usedIds.has(id)) {
        adaptedIds.push(id);
        usedIds.add(id);
      }
      continue;
    }

    // Find best available substitute for the exact same muscleArea first, then same Push/Pull/Legs category
    const sameAreaCandidates = allExercises.filter(
      (ex) =>
        ex.id !== id &&
        !usedIds.has(ex.id) &&
        ex.muscleArea === original.muscleArea &&
        isExerciseAvailable(ex, availableEquipmentIds)
    );

    const sameCategoryCandidates =
      sameAreaCandidates.length > 0
        ? sameAreaCandidates
        : allExercises.filter(
            (ex) =>
              ex.id !== id &&
              !usedIds.has(ex.id) &&
              ex.category === original.category &&
              ex.muscleArea !== 'Cardio & Conditioning' &&
              isExerciseAvailable(ex, availableEquipmentIds)
          );

    // Prefer non-optional (Core) exercises over optional ones
    const sorted = [...sameCategoryCandidates].sort((a, b) => {
      const aOpt = optionalExerciseIds.has(a.id) ? 1 : 0;
      const bOpt = optionalExerciseIds.has(b.id) ? 1 : 0;
      return aOpt - bOpt;
    });

    const replacement = sorted[0] ?? null;
    if (replacement) {
      adaptedIds.push(replacement.id);
      usedIds.add(replacement.id);
      swaps.push({ fromName: original.shortName, toName: replacement.shortName });
    } else {
      swaps.push({ fromName: original.shortName, toName: null });
    }
  }

  return { adaptedIds, swaps };
}
