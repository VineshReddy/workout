import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Activity,
  Dumbbell,
  CheckSquare,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  Zap,
  Cloud,
  CloudOff,
  RefreshCw,
  Wrench,
} from 'lucide-react';
import {
  AppSettings,
  BackupPayload,
  BodyWeightEntry,
  DailyNutritionLog,
  EquipmentItem,
  ExerciseDefinition,
  ExerciseId,
  NavTab,
  TaskItem,
  WorkoutSession,
  WorkoutTemplate,
} from './types';
import { useLocalStorage } from './hooks/useLocalStorage';
import { useCloudSync } from './hooks/useCloudSync';
import { createStarterTasks, DEFAULT_SETTINGS } from './data/defaults';
import {
  buildExerciseMap,
  DEFAULT_OPTIONAL_EXERCISE_IDS,
  EXERCISES,
} from './data/exercises';
import {
  DEFAULT_EQUIPMENT,
  getAvailableEquipmentSet,
} from './data/equipment';
import { addDays, getTodayDateString } from './utils/dates';
import { Dashboard } from './components/Dashboard';
import { ExerciseLibrary } from './components/ExerciseLibrary';
import { WorkoutLogger } from './components/WorkoutLogger';
import { EquipmentManager } from './components/EquipmentManager';
import { TaskManager } from './components/TaskManager';
import { RestTimer } from './components/RestTimer';
import { SettingsModal } from './components/SettingsModal';
import { AddExerciseModal } from './components/AddExerciseModal';

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Progress Dashboard', shortLabel: 'Progress', icon: LayoutDashboard },
  { id: 'exercises', label: 'Exercise Visualizer', shortLabel: 'Exercises', icon: Activity },
  { id: 'workout', label: 'Workout Logger', shortLabel: 'Workout', icon: Dumbbell },
  { id: 'equipment', label: 'My Gym Equipment', shortLabel: 'My Gym', icon: Wrench },
  { id: 'tasks', label: 'Tasks & Habits', shortLabel: 'Tasks', icon: CheckSquare },
];

function getInitialTabFromHash(): NavTab {
  const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  if (
    hash === 'dashboard' ||
    hash === 'exercises' ||
    hash === 'workout' ||
    hash === 'equipment' ||
    hash === 'tasks'
  ) {
    return hash;
  }
  return 'dashboard';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>(getInitialTabFromHash);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [addExerciseOpen, setAddExerciseOpen] = useState(false);
  const [pendingExerciseId, setPendingExerciseId] = useState<ExerciseId | null>(
    null
  );
  const [restStartSignal, setRestStartSignal] = useState(0);

  // Persistent state in localStorage
  const [workouts, setWorkouts] = useLocalStorage<Record<string, WorkoutSession>>(
    'ironpulse_workouts_v1',
    {}
  );
  const [bodyWeights, setBodyWeights] = useLocalStorage<BodyWeightEntry[]>(
    'ironpulse_bodyweights_v1',
    []
  );
  const [tasks, setTasks] = useLocalStorage<TaskItem[]>(
    'ironpulse_tasks_v1',
    createStarterTasks
  );
  const [customTemplates, setCustomTemplates] = useLocalStorage<
    WorkoutTemplate[]
  >('ironpulse_templates_v1', []);
  const [customExercises, setCustomExercises] = useLocalStorage<
    ExerciseDefinition[]
  >('ironpulse_custom_exercises_v1', []);
  const [equipment, setEquipment] = useLocalStorage<EquipmentItem[]>(
    'ironpulse_equipment_v1',
    DEFAULT_EQUIPMENT
  );
  const [optionalExerciseIdsList, setOptionalExerciseIdsList] =
    useLocalStorage<string[]>(
      'ironpulse_optional_exercises_v1',
      DEFAULT_OPTIONAL_EXERCISE_IDS
    );
  const [nutritionLogs, setNutritionLogs] = useLocalStorage<
    Record<string, DailyNutritionLog>
  >('ironpulse_nutrition_v1', {});

  const allExercises = useMemo<ExerciseDefinition[]>(
    () => [...EXERCISES, ...customExercises],
    [customExercises]
  );

  const exerciseMap = useMemo(
    () => buildExerciseMap(allExercises),
    [allExercises]
  );

  const availableEquipmentIds = useMemo(
    () => getAvailableEquipmentSet(equipment),
    [equipment]
  );

  const optionalExerciseIds = useMemo(
    () => new Set(optionalExerciseIdsList),
    [optionalExerciseIdsList]
  );
  const [rawSettings, setSettings] = useLocalStorage<AppSettings>(
    'ironpulse_settings_v1',
    DEFAULT_SETTINGS
  );

  // Merge with defaults so existing browsers seamlessly gain new goal settings
  const settings = useMemo<AppSettings>(
    () => ({ ...DEFAULT_SETTINGS, ...rawSettings }),
    [rawSettings]
  );

  // Keep URL hash cleanly synced (GitHub Pages refresh-safe, zero BrowserRouter paths)
  useEffect(() => {
    const onHashChange = () => setActiveTab(getInitialTabFromHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigateTo = useCallback((tab: NavTab) => {
    setActiveTab(tab);
    if (window.location.hash !== `#${tab}`) {
      window.history.replaceState(null, '', `#${tab}`);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Automatically refresh Daily / Weekly repeating tasks that were completed on an earlier day
  useEffect(() => {
    const today = getTodayDateString();
    let changed = false;
    const refreshed = tasks.map((task) => {
      if (!task.completed || !task.completedDate || task.repeat === 'Once') {
        return task;
      }
      if (task.repeat === 'Daily' && task.completedDate < today) {
        changed = true;
        return {
          ...task,
          completed: false,
          dueDate: today,
        };
      }
      if (task.repeat === 'Weekly') {
        const nextDue = addDays(task.completedDate, 7);
        if (nextDue <= today) {
          changed = true;
          return {
            ...task,
            completed: false,
            dueDate: today,
          };
        }
      }
      return task;
    });
    if (changed) {
      setTasks(refreshed);
    }
    // Run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Handlers
  const handleUpdateWorkout = useCallback(
    (date: string, session: WorkoutSession) => {
      setWorkouts((prev) => ({ ...prev, [date]: session }));
    },
    [setWorkouts]
  );

  const handleLogExerciseFromLibrary = useCallback(
    (exerciseId: ExerciseId) => {
      setPendingExerciseId(exerciseId);
      navigateTo('workout');
    },
    [navigateTo]
  );

  const handleSaveCustomTemplate = useCallback(
    (tpl: WorkoutTemplate) => {
      setCustomTemplates((prev) => [...prev, tpl]);
    },
    [setCustomTemplates]
  );

  const handleDeleteCustomTemplate = useCallback(
    (tplId: string) => {
      setCustomTemplates((prev) => prev.filter((t) => t.id !== tplId));
    },
    [setCustomTemplates]
  );

  const handleAddBodyWeight = useCallback(
    (entry: BodyWeightEntry) => {
      setBodyWeights((prev) => [...prev, entry]);
    },
    [setBodyWeights]
  );

  const handleDeleteBodyWeight = useCallback(
    (id: string) => {
      setBodyWeights((prev) => prev.filter((e) => e.id !== id));
    },
    [setBodyWeights]
  );

  const handleAddTask = useCallback(
    (task: TaskItem) => {
      setTasks((prev) => [task, ...prev]);
    },
    [setTasks]
  );

  const handleUpdateTask = useCallback(
    (id: string, patch: Partial<TaskItem>) => {
      setTasks((prev) =>
        prev.map((t) => (t.id === id ? { ...t, ...patch } : t))
      );
    },
    [setTasks]
  );

  const handleDeleteTask = useCallback(
    (id: string) => {
      setTasks((prev) => prev.filter((t) => t.id !== id));
    },
    [setTasks]
  );

  const handleToggleTask = useCallback(
    (id: string) => {
      const today = getTodayDateString();
      setTasks((prev) =>
        prev.map((t) => {
          if (t.id !== id) return t;
          const nextDone = !t.completed;
          return {
            ...t,
            completed: nextDone,
            completedDate: nextDone ? today : undefined,
          };
        })
      );
    },
    [setTasks]
  );

  const handleUpdateNutrition = useCallback(
    (date: string, log: DailyNutritionLog) => {
      setNutritionLogs((prev) => ({ ...prev, [date]: log }));
    },
    [setNutritionLogs]
  );

  const handleUpdateSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      setSettings((prev) => ({ ...DEFAULT_SETTINGS, ...prev, ...patch }));
    },
    [setSettings]
  );

  const handleAddCustomExercise = useCallback(
    (exercise: ExerciseDefinition) => {
      setCustomExercises((prev) => [...prev, exercise]);
      if (exercise.optional) {
        setOptionalExerciseIdsList((prev) =>
          prev.includes(exercise.id) ? prev : [...prev, exercise.id]
        );
      }
      if (activeTab === 'workout') {
        setPendingExerciseId(exercise.id);
      }
    },
    [setCustomExercises, setOptionalExerciseIdsList, activeTab]
  );

  const handleDeleteCustomExercise = useCallback(
    (id: ExerciseId) => {
      setCustomExercises((prev) => prev.filter((ex) => ex.id !== id));
      setOptionalExerciseIdsList((prev) => prev.filter((x) => x !== id));
    },
    [setCustomExercises, setOptionalExerciseIdsList]
  );

  const handleToggleOptionalExercise = useCallback(
    (id: ExerciseId) => {
      setOptionalExerciseIdsList((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      );
    },
    [setOptionalExerciseIdsList]
  );

  const handleToggleEquipment = useCallback(
    (id: string) => {
      setEquipment((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, available: !item.available } : item
        )
      );
    },
    [setEquipment]
  );

  const handleAddCustomEquipment = useCallback(
    (item: EquipmentItem) => {
      setEquipment((prev) => [...prev, item]);
    },
    [setEquipment]
  );

  const handleDeleteCustomEquipment = useCallback(
    (id: string) => {
      setEquipment((prev) => prev.filter((item) => item.id !== id));
    },
    [setEquipment]
  );

  const handleExportBackup = useCallback((): BackupPayload => {
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      workouts,
      bodyWeights,
      tasks,
      customTemplates,
      customExercises,
      equipment,
      optionalExerciseIds: optionalExerciseIdsList,
      nutritionLogs,
      settings,
    };
  }, [
    workouts,
    bodyWeights,
    tasks,
    customTemplates,
    customExercises,
    equipment,
    optionalExerciseIdsList,
    nutritionLogs,
    settings,
  ]);

  const handleImportBackup = useCallback(
    (payload: BackupPayload) => {
      setWorkouts(payload.workouts);
      setBodyWeights(payload.bodyWeights);
      setTasks(payload.tasks);
      setCustomTemplates(payload.customTemplates);
      if (Array.isArray(payload.customExercises)) {
        setCustomExercises(payload.customExercises);
      }
      if (Array.isArray(payload.equipment) && payload.equipment.length > 0) {
        setEquipment(payload.equipment);
      }
      if (Array.isArray(payload.optionalExerciseIds)) {
        setOptionalExerciseIdsList(payload.optionalExerciseIds);
      }
      if (payload.nutritionLogs) {
        setNutritionLogs(payload.nutritionLogs);
      }
      setSettings((prev) => ({
        ...DEFAULT_SETTINGS,
        ...prev,
        ...(payload.settings ?? {}),
      }));
    },
    [
      setWorkouts,
      setBodyWeights,
      setTasks,
      setCustomTemplates,
      setCustomExercises,
      setEquipment,
      setOptionalExerciseIdsList,
      setNutritionLogs,
      setSettings,
    ]
  );

  const currentPayload = useMemo<BackupPayload>(
    () => ({
      version: 1,
      exportedAt: new Date().toISOString(),
      workouts,
      bodyWeights,
      tasks,
      customTemplates,
      customExercises,
      equipment,
      optionalExerciseIds: optionalExerciseIdsList,
      nutritionLogs,
      settings,
    }),
    [
      workouts,
      bodyWeights,
      tasks,
      customTemplates,
      customExercises,
      equipment,
      optionalExerciseIdsList,
      nutritionLogs,
      settings,
    ]
  );

  const cloudSync = useCloudSync({
    currentPayload,
    onApplyPayload: handleImportBackup,
  });

  const handleResetAllData = useCallback(() => {
    setWorkouts({});
    setBodyWeights([]);
    setTasks(createStarterTasks());
    setCustomTemplates([]);
    setCustomExercises([]);
    setEquipment(DEFAULT_EQUIPMENT);
    setOptionalExerciseIdsList(DEFAULT_OPTIONAL_EXERCISE_IDS);
    setNutritionLogs({});
    setSettings(DEFAULT_SETTINGS);
  }, [
    setWorkouts,
    setBodyWeights,
    setTasks,
    setCustomTemplates,
    setCustomExercises,
    setEquipment,
    setOptionalExerciseIdsList,
    setNutritionLogs,
    setSettings,
  ]);

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[#09090b] text-zinc-100 flex flex-col md:flex-row">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden md:flex flex-col shrink-0 sticky top-0 h-screen bg-[#18181b]/90 border-r border-[#27272a] transition-all duration-200 ${
          sidebarCollapsed ? 'w-[76px]' : 'w-64'
        }`}
      >
        {/* Brand */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-[#27272a]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-500 to-emerald-500 flex items-center justify-center shrink-0 shadow-[0_0_16px_rgba(6,182,212,0.3)]">
              <Zap className="w-5 h-5 text-zinc-950 fill-zinc-950" />
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="font-bold text-white tracking-tight truncate">
                  IronPulse
                </div>
                <div className="text-[10px] uppercase tracking-wider text-cyan-400 font-semibold">
                  Gym &amp; Progress
                </div>
              </div>
            )}
          </div>
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              aria-label="Collapse sidebar"
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 p-3 space-y-1.5">
          {sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              aria-label="Expand sidebar"
              className="w-full flex items-center justify-center p-2.5 mb-2 rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          )}

          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                  sidebarCollapsed ? 'justify-center' : ''
                } ${
                  active
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/40 shadow-[0_0_16px_rgba(6,182,212,0.12)]'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70 border border-transparent'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Cloud Sync & Settings Footer */}
        <div className="p-3 border-t border-[#27272a] space-y-1.5">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            title={
              cloudSync.status === 'synced'
                ? 'Cloud Synced via Secret Gist'
                : 'Setup Cross-Device Cloud Sync'
            }
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold border transition ${
              sidebarCollapsed ? 'justify-center' : ''
            } ${
              cloudSync.status === 'synced'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : cloudSync.status === 'syncing'
                  ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300'
                  : cloudSync.status === 'error'
                    ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                    : 'bg-[#09090b] border-[#27272a] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {cloudSync.status === 'syncing' ? (
              <RefreshCw className="w-4 h-4 shrink-0 animate-spin" />
            ) : cloudSync.status === 'synced' ? (
              <Cloud className="w-4 h-4 shrink-0" />
            ) : (
              <CloudOff className="w-4 h-4 shrink-0" />
            )}
            {!sidebarCollapsed && (
              <span className="truncate">
                {cloudSync.status === 'synced'
                  ? 'Cloud Synced'
                  : cloudSync.status === 'syncing'
                    ? 'Syncing...'
                    : cloudSync.status === 'offline'
                      ? 'Offline (Queued)'
                      : cloudSync.status === 'error'
                        ? 'Sync Error'
                        : 'Enable Cloud Sync'}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            title={sidebarCollapsed ? 'Settings & Backups' : undefined}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70 transition ${
              sidebarCollapsed ? 'justify-center' : ''
            }`}
          >
            <Settings className="w-5 h-5 shrink-0" />
            {!sidebarCollapsed && <span>Settings &amp; JSON</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="md:hidden sticky top-0 z-30 h-14 px-4 flex items-center justify-between bg-[#09090b]/90 backdrop-blur-md border-b border-[#27272a]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-cyan-500 to-emerald-500 flex items-center justify-center">
            <Zap className="w-4 h-4 text-zinc-950 fill-zinc-950" />
          </div>
          <span className="font-bold text-white tracking-tight">IronPulse</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Cloud sync status"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold active:scale-95 transition ${
              cloudSync.status === 'synced'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : cloudSync.status === 'syncing'
                  ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300'
                  : cloudSync.status === 'error'
                    ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                    : 'bg-[#18181b] border-[#27272a] text-zinc-400'
            }`}
          >
            {cloudSync.status === 'syncing' ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : cloudSync.status === 'synced' ? (
              <Cloud className="w-3.5 h-3.5" />
            ) : (
              <CloudOff className="w-3.5 h-3.5" />
            )}
            <span>
              {cloudSync.status === 'synced'
                ? 'Synced'
                : cloudSync.status === 'syncing'
                  ? 'Syncing'
                  : 'Sync'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Open settings and backups"
            className="p-2 rounded-xl bg-[#18181b] border border-[#27272a] text-zinc-300 hover:text-white active:scale-95 transition"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 pb-28 md:pb-12">
        {activeTab === 'dashboard' && (
          <Dashboard
            exercises={allExercises}
            workouts={workouts}
            bodyWeights={bodyWeights}
            tasks={tasks}
            nutritionLogs={nutritionLogs}
            settings={settings}
            onAddBodyWeight={handleAddBodyWeight}
            onDeleteBodyWeight={handleDeleteBodyWeight}
            onUpdateNutrition={handleUpdateNutrition}
            onQuickNavigate={navigateTo}
          />
        )}

        {activeTab === 'exercises' && (
          <ExerciseLibrary
            exercises={allExercises}
            availableEquipmentIds={availableEquipmentIds}
            optionalExerciseIds={optionalExerciseIds}
            onToggleOptionalExercise={handleToggleOptionalExercise}
            onLogExercise={handleLogExerciseFromLibrary}
            onOpenAddExercise={() => setAddExerciseOpen(true)}
            onDeleteCustomExercise={handleDeleteCustomExercise}
            onOpenEquipment={() => navigateTo('equipment')}
          />
        )}

        {activeTab === 'workout' && (
          <WorkoutLogger
            exercises={allExercises}
            exerciseMap={exerciseMap}
            availableEquipmentIds={availableEquipmentIds}
            optionalExerciseIds={optionalExerciseIds}
            workouts={workouts}
            onUpdateWorkout={handleUpdateWorkout}
            customTemplates={customTemplates}
            onSaveCustomTemplate={handleSaveCustomTemplate}
            onDeleteCustomTemplate={handleDeleteCustomTemplate}
            pendingExerciseId={pendingExerciseId}
            onConsumePendingExercise={() => setPendingExerciseId(null)}
            onStartRestTimer={() => setRestStartSignal((s) => s + 1)}
            onOpenAddExercise={() => setAddExerciseOpen(true)}
            onOpenEquipment={() => navigateTo('equipment')}
          />
        )}

        {activeTab === 'equipment' && (
          <EquipmentManager
            equipment={equipment}
            exercises={allExercises}
            onToggleEquipment={handleToggleEquipment}
            onSetEquipmentList={setEquipment}
            onAddCustomEquipment={handleAddCustomEquipment}
            onDeleteCustomEquipment={handleDeleteCustomEquipment}
            onGoToWorkout={() => navigateTo('workout')}
          />
        )}

        {activeTab === 'tasks' && (
          <TaskManager
            tasks={tasks}
            onAddTask={handleAddTask}
            onUpdateTask={handleUpdateTask}
            onDeleteTask={handleDeleteTask}
            onToggleTask={handleToggleTask}
          />
        )}
      </main>

      {/* Built-In Floating Rest Timer (stays active even if user checks Exercise Visualizer mid-rest) */}
      <RestTimer
        defaultSeconds={settings.defaultRestSeconds}
        soundEnabled={settings.soundEnabled}
        onToggleSound={() =>
          handleUpdateSettings({ soundEnabled: !settings.soundEnabled })
        }
        autoStartSignal={restStartSignal}
      />

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Primary navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#18181b]/95 backdrop-blur-md border-t border-[#27272a] safe-pb"
      >
        <div className="grid grid-cols-5 h-16 max-w-md mx-auto px-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`flex flex-col items-center justify-center gap-1 rounded-xl transition ${
                  active ? 'text-cyan-400' : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                <div
                  className={`p-1.5 rounded-xl transition ${
                    active ? 'bg-cyan-500/15' : ''
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <span className="text-[10px] font-semibold leading-none">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Settings & Backup Modal */}
      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
        onResetAllData={handleResetAllData}
        cloudSync={cloudSync}
      />

      {/* Add New Custom Exercise Modal */}
      <AddExerciseModal
        isOpen={addExerciseOpen}
        onClose={() => setAddExerciseOpen(false)}
        equipmentList={equipment}
        onAddExercise={handleAddCustomExercise}
      />
    </div>
  );
}
