import React, { useRef, useState } from 'react';
import {
  X,
  Download,
  Upload,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  Cloud,
  CloudOff,
  RefreshCw,
  ExternalLink,
  Eye,
  EyeOff,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { AppSettings, BackupPayload } from '../types';
import { CloudSyncController } from '../hooks/useCloudSync';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onExportBackup: () => BackupPayload;
  onImportBackup: (payload: BackupPayload) => void;
  onResetAllData: () => void;
  cloudSync: CloudSyncController;
}

const TOKEN_CREATE_URL =
  'https://github.com/settings/tokens/new?description=IronPulse+Fitness+Sync&scopes=gist';

function formatSyncTime(iso: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Recently';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  onExportBackup,
  onImportBackup,
  onResetAllData,
  cloudSync,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [tokenInput, setTokenInput] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [cloudNotice, setCloudNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [status, setStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  if (!isOpen) return null;

  const isConnected = Boolean(cloudSync.config.token);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenInput.trim()) {
      setCloudNotice({
        type: 'error',
        message: 'Paste your GitHub token (with gist scope) first.',
      });
      return;
    }
    setConnecting(true);
    setCloudNotice(null);
    try {
      await cloudSync.connectWithToken(tokenInput);
      setTokenInput('');
      setCloudNotice({
        type: 'success',
        message: 'Connected! Your private GitHub Gist is now synced across devices.',
      });
    } catch (err) {
      setCloudNotice({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Failed to connect GitHub Sync.',
      });
    } finally {
      setConnecting(false);
    }
  };

  const handleExport = () => {
    const payload = onExportBackup();
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ironpulse-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setStatus({ type: 'success', message: 'Backup JSON exported successfully.' });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Partial<BackupPayload>;
        if (
          !parsed ||
          typeof parsed !== 'object' ||
          typeof parsed.workouts !== 'object' ||
          !Array.isArray(parsed.bodyWeights) ||
          !Array.isArray(parsed.tasks)
        ) {
          throw new Error('Invalid backup format. Missing required data collections.');
        }
        onImportBackup({
          version: parsed.version ?? 1,
          exportedAt: parsed.exportedAt ?? new Date().toISOString(),
          workouts: parsed.workouts ?? {},
          bodyWeights: parsed.bodyWeights ?? [],
          tasks: parsed.tasks ?? [],
          customTemplates: Array.isArray(parsed.customTemplates)
            ? parsed.customTemplates
            : [],
          customExercises: Array.isArray(parsed.customExercises)
            ? parsed.customExercises
            : [],
          equipment: Array.isArray(parsed.equipment) ? parsed.equipment : undefined,
          optionalExerciseIds: Array.isArray(parsed.optionalExerciseIds)
            ? parsed.optionalExerciseIds
            : undefined,
          nutritionLogs:
            parsed.nutritionLogs && typeof parsed.nutritionLogs === 'object'
              ? parsed.nutritionLogs
              : {},
          settings: {
            ...settings,
            ...(parsed.settings ?? {}),
          },
        });
        setStatus({
          type: 'success',
          message: 'Backup imported and restored cleanly.',
        });
      } catch (err) {
        setStatus({
          type: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'Could not parse backup JSON file.',
        });
      }
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.readAsText(file);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[#18181b] border border-[#27272a] overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#27272a]">
          <div>
            <h2 className="text-base font-bold text-white">
              Cloud Sync &amp; Settings
            </h2>
            <p className="text-xs text-zinc-400">
              Sync across phone &amp; desktop via private GitHub Gist
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Cloud Sync Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                <Cloud className="w-3.5 h-3.5" />
                Cross-Device Cloud Sync
              </h3>
              {isConnected ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Connected
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-zinc-800 text-zinc-400 border border-zinc-700">
                  Local Only
                </span>
              )}
            </div>

            {!isConnected ? (
              <div className="rounded-xl bg-[#09090b] border border-[#27272a] p-3.5 space-y-3">
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Automatically sync workouts, weigh-ins, and tasks across all your
                  devices using a private <strong>Secret GitHub Gist</strong>. On any
                  new phone or browser, just paste the same token to restore everything.
                </p>

                <a
                  href={TOKEN_CREATE_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-semibold text-cyan-300 transition"
                >
                  1. Generate GitHub Token (gist-only)
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>

                <form onSubmit={handleConnect} className="space-y-2.5">
                  <div className="relative">
                    <input
                      type={showToken ? 'text' : 'password'}
                      value={tokenInput}
                      onChange={(e) => {
                        setTokenInput(e.target.value);
                        if (cloudNotice) setCloudNotice(null);
                      }}
                      placeholder="2. Paste ghp_... token here"
                      autoComplete="off"
                      className="w-full pl-3 pr-10 py-2.5 rounded-xl bg-[#18181b] border border-[#27272a] text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-cyan-500 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowToken((s) => !s)}
                      aria-label={showToken ? 'Hide token' : 'Show token'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
                    >
                      {showToken ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={connecting}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-zinc-950 font-semibold text-xs transition"
                  >
                    {connecting ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        Connecting &amp; Syncing...
                      </>
                    ) : (
                      <>
                        <Cloud className="w-3.5 h-3.5" />
                        Connect &amp; Sync Across Devices
                      </>
                    )}
                  </button>
                </form>

                <div className="flex items-start gap-1.5 text-[11px] text-zinc-500">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    Token stays only in this browser&apos;s storage and talks directly to
                    GitHub&apos;s API.
                  </span>
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-[#09090b] border border-emerald-500/30 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">
                      @{cloudSync.config.username ?? 'GitHub'}
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Last synced: {formatSyncTime(cloudSync.config.lastSyncedAt)}
                    </div>
                  </div>
                  {cloudSync.config.gistId && (
                    <a
                      href={`https://gist.github.com/${cloudSync.config.gistId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#18181b] border border-[#27272a] text-[11px] font-medium text-cyan-300 hover:border-cyan-500/40 shrink-0"
                    >
                      Secret Gist
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => void cloudSync.syncNow()}
                    disabled={cloudSync.status === 'syncing'}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 text-xs font-semibold transition disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${
                        cloudSync.status === 'syncing' ? 'animate-spin' : ''
                      }`}
                    />
                    Sync
                  </button>
                  <button
                    type="button"
                    onClick={() => void cloudSync.pullFromCloud()}
                    disabled={cloudSync.status === 'syncing'}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl bg-[#18181b] hover:bg-zinc-800 border border-[#27272a] text-zinc-200 text-xs font-semibold transition disabled:opacity-60"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Pull
                  </button>
                  <button
                    type="button"
                    onClick={() => void cloudSync.pushToCloud()}
                    disabled={cloudSync.status === 'syncing'}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl bg-[#18181b] hover:bg-zinc-800 border border-[#27272a] text-zinc-200 text-xs font-semibold transition disabled:opacity-60"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Push
                  </button>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[#27272a]">
                  <span className="text-[11px] text-zinc-500">
                    Auto-syncs every edit &amp; on app open
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      cloudSync.disconnect();
                      setCloudNotice(null);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-zinc-400 hover:text-rose-400 transition"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Disconnect
                  </button>
                </div>
              </div>
            )}

            {(cloudNotice || cloudSync.errorMessage) && (
              <div
                className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium border ${
                  cloudNotice?.type === 'success' && !cloudSync.errorMessage
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                }`}
              >
                {cloudNotice?.type === 'success' && !cloudSync.errorMessage ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <CloudOff className="w-4 h-4 shrink-0" />
                )}
                <span>{cloudSync.errorMessage ?? cloudNotice?.message}</span>
              </div>
            )}
          </div>

          {/* Lean Bulk & Training Goals */}
          <div className="space-y-3 pt-2 border-t border-[#27272a]">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Lean-Bulk &amp; Training Goals
            </h3>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Target Weight (lbs)
                </label>
                <input
                  type="number"
                  min={80}
                  max={400}
                  step="1"
                  value={settings.targetWeightLbs}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (Number.isFinite(v) && v >= 80 && v <= 400) {
                      onUpdateSettings({ targetWeightLbs: v });
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-[#09090b] border border-[#27272a] text-xs font-semibold text-white tabular-nums focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Workouts / Week
                </label>
                <input
                  type="number"
                  min={1}
                  max={7}
                  value={settings.weeklyWorkoutGoal}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    if (Number.isFinite(v) && v >= 1 && v <= 7) {
                      onUpdateSettings({ weeklyWorkoutGoal: v });
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-[#09090b] border border-[#27272a] text-xs font-semibold text-white tabular-nums focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Daily Calories (kcal)
                </label>
                <input
                  type="number"
                  min={1200}
                  max={6000}
                  step="50"
                  value={settings.dailyCalorieGoal}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    if (Number.isFinite(v) && v >= 1200 && v <= 6000) {
                      onUpdateSettings({ dailyCalorieGoal: v });
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-[#09090b] border border-[#27272a] text-xs font-semibold text-white tabular-nums focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Daily Protein (g)
                </label>
                <input
                  type="number"
                  min={50}
                  max={350}
                  step="5"
                  value={settings.dailyProteinGoal}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    if (Number.isFinite(v) && v >= 50 && v <= 350) {
                      onUpdateSettings({ dailyProteinGoal: v });
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-[#09090b] border border-[#27272a] text-xs font-semibold text-white tabular-nums focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>
          </div>

          {/* Preferences */}
          <div className="space-y-3 pt-2 border-t border-[#27272a]">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Preferences
            </h3>

            <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#09090b] border border-[#27272a] cursor-pointer">
              <div>
                <div className="text-sm font-medium text-zinc-100">
                  Show Lower Back Extension
                </div>
                <div className="text-xs text-zinc-500">
                  Optional Nautilus Lower Back exercise in library
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.showLowerBackExtension}
                onChange={(e) =>
                  onUpdateSettings({
                    showLowerBackExtension: e.target.checked,
                  })
                }
                className="w-4 h-4 accent-cyan-500 rounded"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#09090b] border border-[#27272a] cursor-pointer">
              <div>
                <div className="text-sm font-medium text-zinc-100">
                  Rest Timer Chime
                </div>
                <div className="text-xs text-zinc-500">
                  Play subtle bell tone when rest countdown finishes
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.soundEnabled}
                onChange={(e) =>
                  onUpdateSettings({ soundEnabled: e.target.checked })
                }
                className="w-4 h-4 accent-cyan-500 rounded"
              />
            </label>
          </div>

          {/* Manual JSON Backup */}
          <div className="space-y-3 pt-2 border-t border-[#27272a]">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Manual JSON Backup
            </h3>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 text-xs font-semibold transition"
              >
                <Download className="w-4 h-4" />
                Export JSON
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-semibold transition"
              >
                <Upload className="w-4 h-4" />
                Import JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            {status && (
              <div
                className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium border ${
                  status.type === 'success'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                }`}
              >
                {status.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{status.message}</span>
              </div>
            )}
          </div>

          {/* Danger Zone */}
          <div className="pt-3 border-t border-[#27272a] space-y-2.5">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-rose-400 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset all local data
              </button>
            ) : (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 space-y-2">
                <p className="text-xs text-rose-200">
                  Erase all workouts, weigh-ins, custom templates, and reset starter tasks?
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onResetAllData();
                      setConfirmReset(false);
                      setStatus({
                        type: 'success',
                        message: 'All data reset to clean defaults.',
                      });
                    }}
                    className="px-3 py-1.5 rounded-lg bg-rose-500 text-white text-xs font-semibold"
                  >
                    Yes, Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 text-zinc-300 text-xs font-semibold"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
