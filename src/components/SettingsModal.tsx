import React, { useRef, useState } from 'react';
import {
  X,
  Download,
  Upload,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
} from 'lucide-react';
import { AppSettings, BackupPayload } from '../types';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onExportBackup: () => BackupPayload;
  onImportBackup: (payload: BackupPayload) => void;
  onResetAllData: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  onExportBackup,
  onImportBackup,
  onResetAllData,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [status, setStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  if (!isOpen) return null;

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
            <h2 className="text-base font-bold text-white">Settings &amp; Backups</h2>
            <p className="text-xs text-zinc-400">
              All data is stored locally in your browser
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

        <div className="p-5 space-y-5 max-h-[78vh] overflow-y-auto">
          {/* Preferences */}
          <div className="space-y-3">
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

          {/* JSON Backup */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Data Backup (JSON)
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
