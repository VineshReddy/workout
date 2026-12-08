import {
  AppSettings,
  BackupPayload,
  BodyWeightEntry,
  DailyNutritionLog,
  ExerciseDefinition,
  TaskItem,
  WorkoutSession,
  WorkoutTemplate,
} from '../types';

export const GIST_FILENAME = 'ironpulse-fitness-data.json';
export const GIST_DESCRIPTION =
  'IronPulse Fitness Tracker — Private Cloud Sync Data';

export interface CloudSyncConfig {
  token: string;
  gistId: string | null;
  username: string | null;
  lastSyncedAt: string | null;
}

export type SyncStatus = 'disconnected' | 'syncing' | 'synced' | 'offline' | 'error';

export const DEFAULT_CLOUD_CONFIG: CloudSyncConfig = {
  token: '',
  gistId: null,
  username: null,
  lastSyncedAt: null,
};

interface GitHubUserResponse {
  login: string;
}

interface GitHubGistFile {
  filename?: string;
  content?: string;
  truncated?: boolean;
  raw_url?: string;
}

interface GitHubGistResponse {
  id: string;
  html_url: string;
  updated_at: string;
  public: boolean;
  files: Record<string, GitHubGistFile>;
}

function authHeaders(token: string): HeadersInit {
  return {
    Authorization: `Bearer ${token.trim()}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

export async function validateGitHubToken(token: string): Promise<string> {
  const res = await fetch('https://api.github.com/user', {
    headers: authHeaders(token),
  });
  if (res.status === 401) {
    throw new Error('Invalid GitHub token. Please check and try again.');
  }
  if (!res.ok) {
    throw new Error(`GitHub API error (${res.status}).`);
  }
  const data = (await res.json()) as GitHubUserResponse;
  return data.login;
}

/**
 * Finds an existing IronPulse secret gist on the user's account so new devices
 * automatically discover and restore their data using only the token.
 */
export async function findIronPulseGist(
  token: string
): Promise<GitHubGistResponse | null> {
  const res = await fetch('https://api.github.com/gists?per_page=100', {
    headers: authHeaders(token),
  });
  if (!res.ok) {
    throw new Error(`Failed to list GitHub Gists (${res.status}).`);
  }
  const gists = (await res.json()) as GitHubGistResponse[];
  const found = gists.find((g) => Boolean(g.files && g.files[GIST_FILENAME]));
  return found ?? null;
}

export async function fetchGistPayload(
  token: string,
  gistId: string
): Promise<{ payload: BackupPayload; updatedAt: string }> {
  const res = await fetch(`https://api.github.com/gists/${gistId}`, {
    headers: authHeaders(token),
  });
  if (!res.ok) {
    throw new Error(`Failed to load cloud data (${res.status}).`);
  }
  const gist = (await res.json()) as GitHubGistResponse;
  const file = gist.files?.[GIST_FILENAME];
  if (!file) {
    throw new Error('Sync file missing in Gist.');
  }

  let content = file.content ?? '';
  if (file.truncated && file.raw_url) {
    const rawRes = await fetch(file.raw_url);
    content = await rawRes.text();
  }

  const parsed = JSON.parse(content) as Partial<BackupPayload>;
  const payload: BackupPayload = {
    version: parsed.version ?? 1,
    exportedAt: parsed.exportedAt ?? gist.updated_at,
    workouts: parsed.workouts && typeof parsed.workouts === 'object' ? parsed.workouts : {},
    bodyWeights: Array.isArray(parsed.bodyWeights) ? parsed.bodyWeights : [],
    tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
    customTemplates: Array.isArray(parsed.customTemplates) ? parsed.customTemplates : [],
    customExercises: Array.isArray(parsed.customExercises) ? parsed.customExercises : [],
    equipment: Array.isArray(parsed.equipment) ? parsed.equipment : undefined,
    optionalExerciseIds: Array.isArray(parsed.optionalExerciseIds)
      ? parsed.optionalExerciseIds
      : undefined,
    nutritionLogs:
      parsed.nutritionLogs && typeof parsed.nutritionLogs === 'object'
        ? parsed.nutritionLogs
        : {},
    settings: (parsed.settings ?? {}) as AppSettings,
  };

  return { payload, updatedAt: payload.exportedAt || gist.updated_at };
}

export async function createIronPulseGist(
  token: string,
  payload: BackupPayload
): Promise<{ gistId: string; updatedAt: string }> {
  const res = await fetch('https://api.github.com/gists', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({
      description: GIST_DESCRIPTION,
      public: false,
      files: {
        [GIST_FILENAME]: {
          content: JSON.stringify(payload, null, 2),
        },
      },
    }),
  });
  if (res.status === 403 || res.status === 404) {
    throw new Error(
      'Token lacks the "gist" permission. Create a token with the "gist" scope.'
    );
  }
  if (!res.ok) {
    throw new Error(`Failed to create private Gist (${res.status}).`);
  }
  const gist = (await res.json()) as GitHubGistResponse;
  return { gistId: gist.id, updatedAt: payload.exportedAt };
}

export async function updateIronPulseGist(
  token: string,
  gistId: string,
  payload: BackupPayload
): Promise<{ updatedAt: string }> {
  const res = await fetch(`https://api.github.com/gists/${gistId}`, {
    method: 'PATCH',
    headers: authHeaders(token),
    body: JSON.stringify({
      description: GIST_DESCRIPTION,
      files: {
        [GIST_FILENAME]: {
          content: JSON.stringify(payload, null, 2),
        },
      },
    }),
  });
  if (res.status === 404) {
    throw new Error('GIST_NOT_FOUND');
  }
  if (!res.ok) {
    throw new Error(`Failed to save to cloud (${res.status}).`);
  }
  return { updatedAt: payload.exportedAt };
}

/**
 * Conflict-safe merge used when connecting a new device or syncing after offline edits.
 * Preserves workouts, weigh-ins, tasks, and custom templates from both devices.
 */
export function mergePayloads(
  local: BackupPayload,
  remote: BackupPayload
): BackupPayload {
  // Workouts: union by date, keeping newer updatedAt
  const workouts: Record<string, WorkoutSession> = { ...remote.workouts };
  Object.entries(local.workouts).forEach(([date, localSession]) => {
    const remoteSession = workouts[date];
    if (!remoteSession) {
      if (localSession.exercises.length > 0) {
        workouts[date] = localSession;
      }
      return;
    }
    const localHasData = localSession.exercises.length > 0;
    const remoteHasData = remoteSession.exercises.length > 0;
    if (localHasData && !remoteHasData) {
      workouts[date] = localSession;
    } else if (localHasData && remoteHasData) {
      workouts[date] =
        localSession.updatedAt >= remoteSession.updatedAt
          ? localSession
          : remoteSession;
    }
  });

  // Body weights: union by id
  const bwMap = new Map<string, BodyWeightEntry>();
  remote.bodyWeights.forEach((e) => bwMap.set(e.id, e));
  local.bodyWeights.forEach((e) => {
    if (!bwMap.has(e.id)) bwMap.set(e.id, e);
  });

  // Tasks: union by id (if remote already has user tasks, don't duplicate untouched starter tasks)
  const taskMap = new Map<string, TaskItem>();
  remote.tasks.forEach((t) => taskMap.set(t.id, t));
  local.tasks.forEach((t) => {
    const existing = taskMap.get(t.id);
    if (!existing) {
      // Avoid re-adding untouched starter tasks if remote already has tasks
      const isStarter = t.id.startsWith('starter-');
      if (!isStarter || remote.tasks.length === 0) {
        taskMap.set(t.id, t);
      }
    }
  });

  // Custom templates: union by id
  const tplMap = new Map<string, WorkoutTemplate>();
  remote.customTemplates.forEach((tpl) => tplMap.set(tpl.id, tpl));
  local.customTemplates.forEach((tpl) => {
    if (!tplMap.has(tpl.id)) tplMap.set(tpl.id, tpl);
  });

  // Custom exercises: union by id
  const exMap = new Map<string, ExerciseDefinition>();
  (remote.customExercises ?? []).forEach((ex) => exMap.set(ex.id, ex));
  (local.customExercises ?? []).forEach((ex) => {
    if (!exMap.has(ex.id)) exMap.set(ex.id, ex);
  });

  // Nutrition logs: union by date, keeping higher intake if same date logged offline
  const nutritionLogs: Record<string, DailyNutritionLog> = {
    ...(remote.nutritionLogs ?? {}),
  };
  Object.entries(local.nutritionLogs ?? {}).forEach(([date, localLog]) => {
    const existing = nutritionLogs[date];
    if (!existing) {
      nutritionLogs[date] = localLog;
    } else {
      nutritionLogs[date] = {
        date,
        calories: Math.max(existing.calories, localLog.calories),
        protein: Math.max(existing.protein, localLog.protein),
      };
    }
  });

  return {
    version: Math.max(local.version, remote.version),
    exportedAt: new Date().toISOString(),
    workouts,
    bodyWeights: Array.from(bwMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    ),
    tasks: Array.from(taskMap.values()),
    customTemplates: Array.from(tplMap.values()),
    customExercises: Array.from(exMap.values()),
    equipment: remote.equipment ?? local.equipment,
    optionalExerciseIds: remote.optionalExerciseIds ?? local.optionalExerciseIds,
    nutritionLogs,
    settings: {
      ...local.settings,
      ...remote.settings,
    },
  };
}
