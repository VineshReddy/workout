import { useCallback, useEffect, useRef, useState } from 'react';
import { BackupPayload } from '../types';
import { useLocalStorage } from './useLocalStorage';
import {
  CloudSyncConfig,
  createIronPulseGist,
  DEFAULT_CLOUD_CONFIG,
  fetchGistPayload,
  findIronPulseGist,
  mergePayloads,
  SyncStatus,
  updateIronPulseGist,
  validateGitHubToken,
} from '../utils/gistSync';

interface UseCloudSyncOptions {
  /** Serialized fingerprint or snapshot of current data to watch for local edits */
  currentPayload: BackupPayload;
  onApplyPayload: (payload: BackupPayload) => void;
}

export interface CloudSyncController {
  config: CloudSyncConfig;
  status: SyncStatus;
  errorMessage: string | null;
  connectWithToken: (token: string) => Promise<void>;
  disconnect: () => void;
  syncNow: () => Promise<void>;
  pullFromCloud: () => Promise<void>;
  pushToCloud: () => Promise<void>;
}

export function useCloudSync({
  currentPayload,
  onApplyPayload,
}: UseCloudSyncOptions): CloudSyncController {
  const [config, setConfig] = useLocalStorage<CloudSyncConfig>(
    'ironpulse_cloud_sync_v1',
    DEFAULT_CLOUD_CONFIG
  );
  const [status, setStatus] = useState<SyncStatus>(() =>
    config.token ? 'synced' : 'disconnected'
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const payloadRef = useRef<BackupPayload>(currentPayload);
  payloadRef.current = currentPayload;

  const configRef = useRef<CloudSyncConfig>(config);
  configRef.current = config;

  const onApplyRef = useRef(onApplyPayload);
  onApplyRef.current = onApplyPayload;

  const isHydratedRef = useRef(false);
  const skipNextPushRef = useRef(false);
  const dirtyRef = useRef(false);
  const syncingRef = useRef(false);
  const lastPullTsRef = useRef(0);

  // Stable serialized key excluding exportedAt timestamp so we detect real data edits
  const dataFingerprint = JSON.stringify({
    workouts: currentPayload.workouts,
    bodyWeights: currentPayload.bodyWeights,
    tasks: currentPayload.tasks,
    customTemplates: currentPayload.customTemplates,
    customExercises: currentPayload.customExercises ?? [],
    equipment: currentPayload.equipment ?? [],
    optionalExerciseIds: currentPayload.optionalExerciseIds ?? [],
    nutritionLogs: currentPayload.nutritionLogs ?? {},
    settings: currentPayload.settings,
  });

  const applyRemoteSafely = useCallback((remotePayload: BackupPayload) => {
    skipNextPushRef.current = true;
    onApplyRef.current(remotePayload);
  }, []);

  const pushToCloud = useCallback(async () => {
    const cfg = configRef.current;
    if (!cfg.token) return;
    if (!navigator.onLine) {
      dirtyRef.current = true;
      setStatus('offline');
      return;
    }
    if (syncingRef.current) return;

    syncingRef.current = true;
    setStatus('syncing');
    setErrorMessage(null);

    try {
      const payloadToPush: BackupPayload = {
        ...payloadRef.current,
        exportedAt: new Date().toISOString(),
      };

      let gistId = cfg.gistId;
      if (!gistId) {
        const existing = await findIronPulseGist(cfg.token);
        if (existing) {
          gistId = existing.id;
        }
      }

      if (!gistId) {
        const created = await createIronPulseGist(cfg.token, payloadToPush);
        setConfig((prev) => ({
          ...prev,
          gistId: created.gistId,
          lastSyncedAt: created.updatedAt,
        }));
      } else {
        try {
          const updated = await updateIronPulseGist(
            cfg.token,
            gistId,
            payloadToPush
          );
          setConfig((prev) => ({
            ...prev,
            gistId,
            lastSyncedAt: updated.updatedAt,
          }));
        } catch (err) {
          if (err instanceof Error && err.message === 'GIST_NOT_FOUND') {
            const recreated = await createIronPulseGist(cfg.token, payloadToPush);
            setConfig((prev) => ({
              ...prev,
              gistId: recreated.gistId,
              lastSyncedAt: recreated.updatedAt,
            }));
          } else {
            throw err;
          }
        }
      }

      dirtyRef.current = false;
      setStatus('synced');
    } catch (err) {
      setStatus('error');
      setErrorMessage(
        err instanceof Error ? err.message : 'Cloud sync push failed.'
      );
    } finally {
      syncingRef.current = false;
    }
  }, [setConfig]);

  const pullFromCloud = useCallback(async () => {
    const cfg = configRef.current;
    if (!cfg.token) return;
    if (!navigator.onLine) {
      setStatus('offline');
      return;
    }
    if (syncingRef.current) return;

    syncingRef.current = true;
    setStatus('syncing');
    setErrorMessage(null);

    try {
      let gistId = cfg.gistId;
      if (!gistId) {
        const existing = await findIronPulseGist(cfg.token);
        gistId = existing?.id ?? null;
      }

      if (!gistId) {
        // Nothing in cloud yet — upload local state
        const payloadToPush: BackupPayload = {
          ...payloadRef.current,
          exportedAt: new Date().toISOString(),
        };
        const created = await createIronPulseGist(cfg.token, payloadToPush);
        setConfig((prev) => ({
          ...prev,
          gistId: created.gistId,
          lastSyncedAt: created.updatedAt,
        }));
        setStatus('synced');
        return;
      }

      const { payload: remotePayload, updatedAt } = await fetchGistPayload(
        cfg.token,
        gistId
      );

      applyRemoteSafely(remotePayload);
      dirtyRef.current = false;
      lastPullTsRef.current = Date.now();
      setConfig((prev) => ({
        ...prev,
        gistId,
        lastSyncedAt: updatedAt,
      }));
      setStatus('synced');
    } catch (err) {
      setStatus('error');
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to pull from cloud.'
      );
    } finally {
      syncingRef.current = false;
    }
  }, [applyRemoteSafely, setConfig]);

  const syncNow = useCallback(async () => {
    const cfg = configRef.current;
    if (!cfg.token) return;
    if (!navigator.onLine) {
      setStatus('offline');
      return;
    }
    if (syncingRef.current) return;

    syncingRef.current = true;
    setStatus('syncing');
    setErrorMessage(null);

    try {
      let gistId = cfg.gistId;
      if (!gistId) {
        const existing = await findIronPulseGist(cfg.token);
        gistId = existing?.id ?? null;
      }

      if (!gistId) {
        const payloadToPush: BackupPayload = {
          ...payloadRef.current,
          exportedAt: new Date().toISOString(),
        };
        const created = await createIronPulseGist(cfg.token, payloadToPush);
        setConfig((prev) => ({
          ...prev,
          gistId: created.gistId,
          lastSyncedAt: created.updatedAt,
        }));
        dirtyRef.current = false;
        setStatus('synced');
        return;
      }

      const { payload: remotePayload, updatedAt: remoteUpdatedAt } =
        await fetchGistPayload(cfg.token, gistId);

      const remoteIsNewer =
        !cfg.lastSyncedAt || remoteUpdatedAt > cfg.lastSyncedAt;

      if (dirtyRef.current && remoteIsNewer) {
        // Both devices edited: merge cleanly and push merged state
        const merged = mergePayloads(payloadRef.current, remotePayload);
        applyRemoteSafely(merged);
        const updated = await updateIronPulseGist(cfg.token, gistId, merged);
        setConfig((prev) => ({
          ...prev,
          gistId,
          lastSyncedAt: updated.updatedAt,
        }));
      } else if (dirtyRef.current) {
        // Local has edits, remote unchanged: push local
        const payloadToPush: BackupPayload = {
          ...payloadRef.current,
          exportedAt: new Date().toISOString(),
        };
        const updated = await updateIronPulseGist(
          cfg.token,
          gistId,
          payloadToPush
        );
        setConfig((prev) => ({
          ...prev,
          gistId,
          lastSyncedAt: updated.updatedAt,
        }));
      } else if (remoteIsNewer) {
        // Remote has newer data: pull cleanly
        applyRemoteSafely(remotePayload);
        setConfig((prev) => ({
          ...prev,
          gistId,
          lastSyncedAt: remoteUpdatedAt,
        }));
      } else {
        setConfig((prev) => ({
          ...prev,
          gistId,
          lastSyncedAt: remoteUpdatedAt,
        }));
      }

      dirtyRef.current = false;
      lastPullTsRef.current = Date.now();
      setStatus('synced');
    } catch (err) {
      setStatus('error');
      setErrorMessage(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      syncingRef.current = false;
    }
  }, [applyRemoteSafely, setConfig]);

  const connectWithToken = useCallback(
    async (rawToken: string) => {
      const token = rawToken.trim();
      if (!token) {
        throw new Error('Please paste your GitHub Personal Access Token.');
      }
      setStatus('syncing');
      setErrorMessage(null);

      try {
        const username = await validateGitHubToken(token);
        const existingGist = await findIronPulseGist(token);

        if (existingGist) {
          // Existing cloud data found! Merge local + cloud so nothing is lost on connect
          const { payload: remotePayload } = await fetchGistPayload(
            token,
            existingGist.id
          );
          const merged = mergePayloads(payloadRef.current, remotePayload);
          applyRemoteSafely(merged);
          const updated = await updateIronPulseGist(
            token,
            existingGist.id,
            merged
          );

          setConfig({
            token,
            gistId: existingGist.id,
            username,
            lastSyncedAt: updated.updatedAt,
          });
        } else {
          // First-time setup: create a brand-new secret Gist with local data
          const initialPayload: BackupPayload = {
            ...payloadRef.current,
            exportedAt: new Date().toISOString(),
          };
          const created = await createIronPulseGist(token, initialPayload);
          setConfig({
            token,
            gistId: created.gistId,
            username,
            lastSyncedAt: created.updatedAt,
          });
        }

        dirtyRef.current = false;
        lastPullTsRef.current = Date.now();
        setStatus('synced');
      } catch (err) {
        setStatus('error');
        const msg =
          err instanceof Error ? err.message : 'Failed to connect GitHub Sync.';
        setErrorMessage(msg);
        throw err;
      }
    },
    [applyRemoteSafely, setConfig]
  );

  const disconnect = useCallback(() => {
    setConfig(DEFAULT_CLOUD_CONFIG);
    setStatus('disconnected');
    setErrorMessage(null);
    dirtyRef.current = false;
  }, [setConfig]);

  // Initial pull on mount when already connected
  useEffect(() => {
    if (config.token) {
      void syncNow();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounced auto-push on local data edits
  useEffect(() => {
    if (!isHydratedRef.current) {
      isHydratedRef.current = true;
      return;
    }
    if (skipNextPushRef.current) {
      skipNextPushRef.current = false;
      return;
    }
    if (!configRef.current.token) return;

    dirtyRef.current = true;
    const timerId = window.setTimeout(() => {
      void syncNow();
    }, 1500);

    return () => window.clearTimeout(timerId);
  }, [dataFingerprint, syncNow]);

  // Auto-sync when returning to tab or reconnecting online
  useEffect(() => {
    const handleOnline = () => {
      if (configRef.current.token) {
        void syncNow();
      }
    };
    const handleVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        configRef.current.token &&
        Date.now() - lastPullTsRef.current > 20000
      ) {
        void syncNow();
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [syncNow]);

  return {
    config,
    status,
    errorMessage,
    connectWithToken,
    disconnect,
    syncNow,
    pullFromCloud,
    pushToCloud,
  };
}
