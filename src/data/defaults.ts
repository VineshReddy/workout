import { AppSettings, TaskItem, WorkoutTemplate } from '../types';
import { getTodayDateString } from '../utils/dates';

export const DEFAULT_SETTINGS: AppSettings = {
  showLowerBackExtension: true,
  defaultRestSeconds: 90,
  soundEnabled: true,
};

export const BUILTIN_TEMPLATES: WorkoutTemplate[] = [
  {
    id: 'full-body-a',
    name: 'Full Body A',
    description: 'Balanced push, pull & leg staples on Nautilus + Matrix.',
    exerciseIds: [
      'leg-press',
      'seated-chest-press',
      'lat-pulldown',
      'seated-leg-curl',
      'cable-lateral-raise',
      'rope-tricep-pushdown',
    ],
  },
  {
    id: 'full-body-b',
    name: 'Full Body B',
    description: 'Overhead press, rows, isolation legs & arms.',
    exerciseIds: [
      'leg-extension',
      'seated-shoulder-press',
      'cable-row',
      'pec-fly',
      'rear-delt-fly',
      'cable-bicep-curl',
      'calf-raise',
    ],
  },
  {
    id: 'upper',
    name: 'Upper Body',
    description: 'Complete chest, back, shoulder & arm session.',
    exerciseIds: [
      'seated-chest-press',
      'lat-pulldown',
      'seated-shoulder-press',
      'cable-row',
      'pec-fly',
      'rear-delt-fly',
      'cable-bicep-curl',
      'rope-tricep-pushdown',
    ],
  },
  {
    id: 'lower',
    name: 'Lower & Posterior',
    description: 'Nautilus Instinct lower-body & posterior chain focus.',
    exerciseIds: [
      'leg-press',
      'seated-leg-curl',
      'leg-extension',
      'calf-raise',
      'lower-back-extension',
    ],
  },
];

export function createStarterTasks(): TaskItem[] {
  const today = getTodayDateString();
  const now = new Date().toISOString();
  return [
    {
      id: 'starter-protein',
      title: 'Hit 4–6 smaller high-protein meals',
      dueDate: today,
      category: 'Nutrition',
      priority: 'High',
      repeat: 'Daily',
      completed: false,
      createdAt: now,
    },
    {
      id: 'starter-weighin',
      title: "Log today's body weight",
      dueDate: today,
      category: 'Gym',
      priority: 'Medium',
      repeat: 'Daily',
      completed: false,
      createdAt: now,
    },
    {
      id: 'starter-parking-lot',
      title: '5-min parking lot band lateral raises & hand gripper',
      dueDate: today,
      category: 'Quick Sets',
      priority: 'Medium',
      repeat: 'Daily',
      completed: false,
      createdAt: now,
    },
    {
      id: 'starter-sleep',
      title: 'Get 7–8 hours of sleep',
      dueDate: today,
      category: 'Personal',
      priority: 'High',
      repeat: 'Daily',
      completed: false,
      createdAt: now,
    },
  ];
}
