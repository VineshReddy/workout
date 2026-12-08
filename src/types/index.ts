export type NavTab = 'dashboard' | 'exercises' | 'workout' | 'equipment' | 'tasks';

export type ExerciseCategory = 'Push' | 'Pull' | 'Legs';

export type MuscleArea =
  | 'Chest'
  | 'Shoulders'
  | 'Lats & Back'
  | 'Biceps'
  | 'Triceps'
  | 'Quads & Glutes'
  | 'Hamstrings'
  | 'Calves'
  | 'Cardio & Conditioning';

export type EquipmentCategory =
  | 'Weight Machines'
  | 'Cable'
  | 'Free Weights & Benches'
  | 'Bodyweight & Other'
  | 'Cardio'
  | 'Studio / Functional';

export interface EquipmentItem {
  id: string;
  name: string;
  category: EquipmentCategory;
  details?: string;
  available: boolean;
  isCustom?: boolean;
}

export type EquipmentBrand =
  | 'Nautilus Instinct'
  | 'Matrix Functional Trainer'
  | 'Free Weights'
  | 'TAG Bodyweight'
  | 'Matrix Cardio'
  | 'Studio / Functional'
  | 'Cable / Machine'
  | 'Bands / Bodyweight'
  | (string & {});

export type BuiltInExerciseId =
  | 'seated-chest-press'
  | 'seated-shoulder-press'
  | 'pec-fly'
  | 'cable-lateral-raise'
  | 'lat-pulldown'
  | 'cable-row'
  | 'rear-delt-fly'
  | 'cable-bicep-curl'
  | 'rope-tricep-pushdown'
  | 'leg-press'
  | 'calf-raise'
  | 'leg-extension'
  | 'seated-leg-curl'
  | 'lower-back-extension'
  | 'incline-db-press'
  | 'seated-db-shoulder-press'
  | 'db-lateral-raise'
  | 'band-lateral-raise'
  | 'pull-ups'
  | 'power-tower-chest-dips'
  | 'one-arm-db-row'
  | 'trx-inverted-row'
  | 'cable-face-pull'
  | 'db-bicep-curl'
  | 'overhead-cable-tricep-ext'
  | 'db-overhead-tricep-ext'
  | 'db-goblet-squat'
  | 'supported-sissy-squat'
  | 'db-rdl'
  | 'cable-glute-kickback'
  | 'standing-db-calf-raise'
  | 'incline-treadmill-walk'
  | 'climbmill-intervals'
  | 'battle-rope-waves'
  | 'nexersys-boxing'
  | 'spin-bike-ride';

/** Open string type so built-in AND future/custom exercises work seamlessly everywhere */
export type ExerciseId = BuiltInExerciseId | (string & {});

export interface ExerciseDefinition {
  id: ExerciseId;
  name: string;
  shortName: string;
  category: ExerciseCategory;
  muscleArea: MuscleArea;
  equipment: string;
  brand: EquipmentBrand;
  /** Equipment IDs required to perform this exercise (empty = bodyweight/always available) */
  requiredEquipmentIds?: string[];
  posture: 'Seated' | 'Standing' | 'Seated / Standing';
  primaryMuscles: string[];
  secondaryMuscles: string[];
  exertionVerb: 'Push' | 'Pull' | 'Press' | 'Extend' | 'Curl' | 'Raise' | 'Squeeze';
  /** Cycle duration in seconds at 1x speed */
  cycleDurationSec: number;
  /** Fraction of cycle spent in concentric exertion (0..1) */
  exertionRatio: number;
  cues: string[];
  defaultSets: number;
  defaultReps: number;
  /** Top rep target before prompting a +5-10 lb weight bump (defaults to 12) */
  repCeiling?: number;
  /** Optional animation template ID for custom or newly added exercises */
  animationPreset?: BuiltInExerciseId;
  /** Optional explicit YouTube search override */
  videoQuery?: string;
  /** Default optional flag (user can toggle any exercise optional/core dynamically) */
  optional?: boolean;
  isCustom?: boolean;
}

export interface WorkoutSet {
  id: string;
  weight: number;
  reps: number;
  completed: boolean;
}

export interface LoggedExercise {
  id: string;
  exerciseId: ExerciseId;
  sets: WorkoutSet[];
  notes?: string;
}

export interface WorkoutSession {
  /** YYYY-MM-DD local date key */
  date: string;
  exercises: LoggedExercise[];
  notes?: string;
  updatedAt: string;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  description: string;
  exerciseIds: ExerciseId[];
  /** Optional override for initial sets per exercise (e.g. 2 for Weeks 1-2 ramp-up) */
  setsPerExercise?: number;
  isCustom?: boolean;
}

export interface DailyNutritionLog {
  /** YYYY-MM-DD */
  date: string;
  calories: number;
  protein: number;
}

export type TaskCategory = 'Gym' | 'Nutrition' | 'Quick Sets' | 'Personal';
export type TaskPriority = 'Low' | 'Medium' | 'High';
export type TaskRepeat = 'Once' | 'Daily' | 'Weekly';

export interface TaskItem {
  id: string;
  title: string;
  /** YYYY-MM-DD */
  dueDate: string;
  category: TaskCategory;
  priority: TaskPriority;
  repeat: TaskRepeat;
  completed: boolean;
  /** YYYY-MM-DD when most recently completed */
  completedDate?: string;
  createdAt: string;
}

export interface BodyWeightEntry {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  weight: number;
  note?: string;
}

export interface AppSettings {
  showLowerBackExtension: boolean;
  defaultRestSeconds: number;
  soundEnabled: boolean;
  targetWeightLbs: number;
  dailyCalorieGoal: number;
  dailyProteinGoal: number;
  weeklyWorkoutGoal: number;
}

export interface BackupPayload {
  version: number;
  exportedAt: string;
  workouts: Record<string, WorkoutSession>;
  bodyWeights: BodyWeightEntry[];
  tasks: TaskItem[];
  customTemplates: WorkoutTemplate[];
  customExercises?: ExerciseDefinition[];
  equipment?: EquipmentItem[];
  optionalExerciseIds?: string[];
  nutritionLogs?: Record<string, DailyNutritionLog>;
  settings: AppSettings;
}
