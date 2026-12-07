import React, { useMemo, useState } from 'react';
import {
  Plus,
  Check,
  Pencil,
  Trash2,
  Calendar,
  Repeat,
  Flag,
  X,
  Save,
  CheckCircle2,
} from 'lucide-react';
import { TaskCategory, TaskItem, TaskPriority, TaskRepeat } from '../types';
import { formatShortDate, generateId, getTodayDateString } from '../utils/dates';

interface TaskManagerProps {
  tasks: TaskItem[];
  onAddTask: (task: TaskItem) => void;
  onUpdateTask: (id: string, patch: Partial<TaskItem>) => void;
  onDeleteTask: (id: string) => void;
  onToggleTask: (id: string) => void;
}

type StatusFilter = 'Today' | 'Upcoming' | 'Completed' | 'All';

const CATEGORIES: TaskCategory[] = ['Gym', 'Nutrition', 'Quick Sets', 'Personal'];
const PRIORITIES: TaskPriority[] = ['Low', 'Medium', 'High'];
const REPEATS: TaskRepeat[] = ['Once', 'Daily', 'Weekly'];

const PRIORITY_STYLES: Record<TaskPriority, string> = {
  High: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  Medium: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  Low: 'bg-zinc-800 text-zinc-300 border-zinc-700',
};

const CATEGORY_STYLES: Record<TaskCategory, string> = {
  Gym: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  Nutrition: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  'Quick Sets': 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  Personal: 'bg-zinc-800 text-zinc-300 border-zinc-700',
};

export const TaskManager: React.FC<TaskManagerProps> = ({
  tasks,
  onAddTask,
  onUpdateTask,
  onDeleteTask,
  onToggleTask,
}) => {
  const today = getTodayDateString();

  // Creation form state
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState(today);
  const [category, setCategory] = useState<TaskCategory>('Gym');
  const [priority, setPriority] = useState<TaskPriority>('Medium');
  const [repeat, setRepeat] = useState<TaskRepeat>('Once');
  const [formError, setFormError] = useState('');

  // Filter state
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('Today');
  const [categoryFilter, setCategoryFilter] = useState<'All' | TaskCategory>('All');

  // Inline editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    title: string;
    dueDate: string;
    category: TaskCategory;
    priority: TaskPriority;
    repeat: TaskRepeat;
  } | null>(null);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setFormError('Please enter a task title.');
      return;
    }
    if (!dueDate) {
      setFormError('Please pick a due date.');
      return;
    }

    onAddTask({
      id: generateId('task'),
      title: trimmed,
      dueDate,
      category,
      priority,
      repeat,
      completed: false,
      createdAt: new Date().toISOString(),
    });

    setTitle('');
    setFormError('');
  };

  const startEditing = (task: TaskItem) => {
    setEditingId(task.id);
    setEditDraft({
      title: task.title,
      dueDate: task.dueDate,
      category: task.category,
      priority: task.priority,
      repeat: task.repeat,
    });
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditDraft(null);
  };

  const saveEditing = (id: string) => {
    if (!editDraft || !editDraft.title.trim()) return;
    onUpdateTask(id, {
      title: editDraft.title.trim(),
      dueDate: editDraft.dueDate || today,
      category: editDraft.category,
      priority: editDraft.priority,
      repeat: editDraft.repeat,
    });
    cancelEditing();
  };

  const filteredTasks = useMemo(() => {
    const priorityRank: Record<TaskPriority, number> = {
      High: 0,
      Medium: 1,
      Low: 2,
    };

    return tasks
      .filter((t) => {
        if (categoryFilter !== 'All' && t.category !== categoryFilter) {
          return false;
        }
        switch (statusFilter) {
          case 'Today':
            return (
              t.dueDate <= today &&
              (!t.completed || t.completedDate === today)
            );
          case 'Upcoming':
            return !t.completed && t.dueDate > today;
          case 'Completed':
            return t.completed;
          case 'All':
          default:
            return true;
        }
      })
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
        return priorityRank[a.priority] - priorityRank[b.priority];
      });
  }, [tasks, statusFilter, categoryFilter, today]);

  const counts = useMemo(() => {
    const todayTasks = tasks.filter(
      (t) => t.dueDate <= today && (!t.completed || t.completedDate === today)
    );
    const completedToday = todayTasks.filter((t) => t.completed).length;
    const upcoming = tasks.filter((t) => !t.completed && t.dueDate > today).length;
    const completed = tasks.filter((t) => t.completed).length;
    return {
      todayTotal: todayTasks.length,
      completedToday,
      upcoming,
      completed,
    };
  }, [tasks, today]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Tasks &amp; Daily Habits
          </h1>
          <p className="text-sm text-zinc-400 mt-0.5">
            Track gym routines, protein targets, quick sets, and daily to-dos
          </p>
        </div>
        <div className="inline-flex items-center gap-2 self-start sm:self-auto px-3.5 py-2 rounded-xl bg-[#18181b] border border-[#27272a] text-xs font-semibold">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span className="text-zinc-300">Today:</span>
          <span className="text-emerald-300 tabular-nums">
            {counts.completedToday} / {counts.todayTotal}
          </span>
        </div>
      </div>

      {/* Add Task Form */}
      <form
        onSubmit={handleCreate}
        className="rounded-2xl bg-[#18181b] border border-[#27272a] p-4 space-y-3"
      >
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (formError) setFormError('');
            }}
            placeholder="Add a task (e.g., Prep post-workout shake)..."
            maxLength={120}
            className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-[#09090b] border border-[#27272a] text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-cyan-500"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-zinc-950 font-semibold text-sm active:scale-[0.98] transition shrink-0"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            Add Task
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div>
            <label className="block text-[11px] font-medium text-zinc-500 mb-1">
              Due Date
            </label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl bg-[#09090b] border border-[#27272a] text-xs text-zinc-200 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-zinc-500 mb-1">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as TaskCategory)}
              className="w-full px-2.5 py-2 rounded-xl bg-[#09090b] border border-[#27272a] text-xs text-zinc-200 focus:outline-none focus:border-cyan-500"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-zinc-500 mb-1">
              Priority
            </label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              className="w-full px-2.5 py-2 rounded-xl bg-[#09090b] border border-[#27272a] text-xs text-zinc-200 focus:outline-none focus:border-cyan-500"
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-zinc-500 mb-1">
              Repeat
            </label>
            <select
              value={repeat}
              onChange={(e) => setRepeat(e.target.value as TaskRepeat)}
              className="w-full px-2.5 py-2 rounded-xl bg-[#09090b] border border-[#27272a] text-xs text-zinc-200 focus:outline-none focus:border-cyan-500"
            >
              {REPEATS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
        </div>

        {formError && (
          <p className="text-xs text-rose-400 font-medium">{formError}</p>
        )}
      </form>

      {/* Filter Bar */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {(
            [
              { id: 'Today', label: 'Today', count: counts.todayTotal },
              { id: 'Upcoming', label: 'Upcoming', count: counts.upcoming },
              { id: 'Completed', label: 'Completed', count: counts.completed },
              { id: 'All', label: 'All', count: tasks.length },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
                statusFilter === tab.id
                  ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-300'
                  : 'bg-[#18181b] border-[#27272a] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {tab.label}
              <span className="ml-1.5 opacity-70 tabular-nums">{tab.count}</span>
            </button>
          ))}
        </div>

        {/* Category Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          {(['All', ...CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`shrink-0 px-3 py-1 rounded-lg text-[11px] font-semibold border transition ${
                categoryFilter === cat
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-[#09090b] border-[#27272a] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {cat === 'All' ? 'All Categories' : cat}
            </button>
          ))}
        </div>
      </div>

      {/* Task List */}
      {filteredTasks.length === 0 ? (
        <div className="rounded-2xl bg-[#18181b] border border-dashed border-[#27272a] p-8 text-center">
          <p className="text-sm font-medium text-zinc-300">
            No tasks match this filter
          </p>
          <p className="text-xs text-zinc-500 mt-1">
            Add a new task above or switch filters to view other items.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredTasks.map((task) => {
            const isEditing = editingId === task.id && editDraft !== null;
            const isOverdue = !task.completed && task.dueDate < today;

            if (isEditing && editDraft) {
              return (
                <div
                  key={task.id}
                  className="rounded-2xl bg-[#18181b] border border-cyan-500/50 p-3.5 space-y-3"
                >
                  <input
                    type="text"
                    value={editDraft.title}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, title: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-[#09090b] border border-[#27272a] text-sm text-white focus:outline-none focus:border-cyan-500"
                  />
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <input
                      type="date"
                      value={editDraft.dueDate}
                      onChange={(e) =>
                        setEditDraft({ ...editDraft, dueDate: e.target.value })
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-[#09090b] border border-[#27272a] text-xs text-zinc-200"
                    />
                    <select
                      value={editDraft.category}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          category: e.target.value as TaskCategory,
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-[#09090b] border border-[#27272a] text-xs text-zinc-200"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <select
                      value={editDraft.priority}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          priority: e.target.value as TaskPriority,
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-[#09090b] border border-[#27272a] text-xs text-zinc-200"
                    >
                      {PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                    <select
                      value={editDraft.repeat}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          repeat: e.target.value as TaskRepeat,
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-[#09090b] border border-[#27272a] text-xs text-zinc-200"
                    >
                      {REPEATS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={cancelEditing}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-zinc-800 text-xs font-semibold text-zinc-300"
                    >
                      <X className="w-3.5 h-3.5" />
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => saveEditing(task.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 text-xs font-semibold text-zinc-950"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Save
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={task.id}
                className={`flex items-start gap-3 p-3.5 rounded-2xl border transition ${
                  task.completed
                    ? 'bg-[#18181b]/60 border-[#27272a]/70'
                    : 'bg-[#18181b] border-[#27272a] hover:border-zinc-700'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onToggleTask(task.id)}
                  aria-label={
                    task.completed ? 'Mark task incomplete' : 'Mark task complete'
                  }
                  className={`mt-0.5 w-6 h-6 rounded-lg flex items-center justify-center border shrink-0 transition active:scale-95 ${
                    task.completed
                      ? 'bg-emerald-500 border-emerald-400 text-zinc-950'
                      : 'bg-[#09090b] border-zinc-600 hover:border-cyan-400 text-transparent'
                  }`}
                >
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                </button>

                <div className="flex-1 min-w-0 space-y-1.5">
                  <p
                    className={`text-sm font-medium leading-snug break-words ${
                      task.completed
                        ? 'line-through text-zinc-500'
                        : 'text-zinc-100'
                    }`}
                  >
                    {task.title}
                  </p>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${CATEGORY_STYLES[task.category]}`}
                    >
                      {task.category}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${PRIORITY_STYLES[task.priority]}`}
                    >
                      <Flag className="w-2.5 h-2.5" />
                      {task.priority}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium border ${
                        isOverdue
                          ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                          : 'bg-[#09090b] border-[#27272a] text-zinc-400'
                      }`}
                    >
                      <Calendar className="w-2.5 h-2.5" />
                      {task.dueDate === today ? 'Today' : formatShortDate(task.dueDate)}
                    </span>
                    {task.repeat !== 'Once' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-[#09090b] border border-[#27272a] text-cyan-400">
                        <Repeat className="w-2.5 h-2.5" />
                        {task.repeat}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => startEditing(task)}
                    aria-label="Edit task"
                    className="p-2 rounded-lg text-zinc-500 hover:text-cyan-300 hover:bg-zinc-800 transition"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteTask(task.id)}
                    aria-label="Delete task"
                    className="p-2 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
