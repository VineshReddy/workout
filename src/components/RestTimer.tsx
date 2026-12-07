import React, { useEffect, useRef, useState } from 'react';
import {
  Timer,
  Play,
  Pause,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Volume2,
  VolumeX,
  Bell,
} from 'lucide-react';
import { playRestCompleteChime } from '../utils/audio';

interface RestTimerProps {
  defaultSeconds: number;
  soundEnabled: boolean;
  onToggleSound: () => void;
  /** Incrementing signal to start the timer immediately (e.g. after completing a set) */
  autoStartSignal?: number;
}

const PRESETS = [60, 90, 120] as const;

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const RestTimer: React.FC<RestTimerProps> = ({
  defaultSeconds,
  soundEnabled,
  onToggleSound,
  autoStartSignal = 0,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [duration, setDuration] = useState(defaultSeconds);
  const [remaining, setRemaining] = useState(defaultSeconds);
  const [running, setRunning] = useState(false);
  const [finishedAlert, setFinishedAlert] = useState(false);
  const [customInput, setCustomInput] = useState('');
  const lastSignalRef = useRef(autoStartSignal);

  useEffect(() => {
    if (autoStartSignal !== lastSignalRef.current) {
      lastSignalRef.current = autoStartSignal;
      setRemaining(duration);
      setRunning(true);
      setFinishedAlert(false);
    }
  }, [autoStartSignal, duration]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          setRunning(false);
          setFinishedAlert(true);
          if (soundEnabled) {
            playRestCompleteChime();
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, soundEnabled]);

  const handleSelectPreset = (sec: number) => {
    setDuration(sec);
    setRemaining(sec);
    setRunning(false);
    setFinishedAlert(false);
  };

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(customInput, 10);
    if (!Number.isFinite(parsed) || parsed < 5 || parsed > 1800) return;
    setDuration(parsed);
    setRemaining(parsed);
    setRunning(false);
    setFinishedAlert(false);
    setCustomInput('');
  };

  const handleReset = () => {
    setRunning(false);
    setRemaining(duration);
    setFinishedAlert(false);
  };

  const handleToggleRun = () => {
    if (remaining === 0) {
      setRemaining(duration);
      setFinishedAlert(false);
      setRunning(true);
      return;
    }
    setFinishedAlert(false);
    setRunning((r) => !r);
  };

  const progressPct =
    duration > 0 ? Math.max(0, Math.min(100, (remaining / duration) * 100)) : 0;

  return (
    <div
      className={`fixed z-30 right-4 bottom-20 md:bottom-5 transition-all ${
        expanded ? 'w-[calc(100vw-2rem)] max-w-xs' : 'w-auto'
      }`}
    >
      <div
        className={`rounded-2xl border shadow-2xl backdrop-blur-md overflow-hidden transition-colors ${
          finishedAlert
            ? 'bg-emerald-950/95 border-emerald-400/70 shadow-[0_0_24px_rgba(16,185,129,0.35)]'
            : 'bg-[#18181b]/95 border-[#27272a]'
        }`}
      >
        {/* Compact Header Bar */}
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="flex items-center gap-2 text-left min-w-0"
          >
            {finishedAlert ? (
              <Bell className="w-4 h-4 text-emerald-400 animate-bounce shrink-0" />
            ) : (
              <Timer
                className={`w-4 h-4 shrink-0 ${
                  running ? 'text-cyan-400' : 'text-zinc-400'
                }`}
              />
            )}
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              {finishedAlert ? 'Rest Done' : 'Rest'}
            </span>
            <span
              className={`font-mono font-bold text-base tabular-nums ${
                finishedAlert
                  ? 'text-emerald-300'
                  : running
                    ? 'text-cyan-300'
                    : 'text-white'
              }`}
            >
              {formatTime(remaining)}
            </span>
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleToggleRun}
              aria-label={running ? 'Pause rest timer' : 'Start rest timer'}
              className={`p-1.5 rounded-lg transition ${
                running
                  ? 'bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30'
                  : 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
              }`}
            >
              {running ? (
                <Pause className="w-3.5 h-3.5" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={handleReset}
              aria-label="Reset rest timer"
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              aria-label={expanded ? 'Collapse timer' : 'Expand timer'}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
            >
              {expanded ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {/* Thin progress strip */}
        <div className="h-1 w-full bg-zinc-800">
          <div
            className={`h-full transition-all duration-500 ${
              finishedAlert ? 'bg-emerald-400' : 'bg-cyan-500'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Expanded Controls */}
        {expanded && (
          <div className="p-3.5 space-y-3 bg-[#09090b]/80">
            <div className="grid grid-cols-3 gap-1.5">
              {PRESETS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => handleSelectPreset(sec)}
                  className={`py-2 rounded-xl text-xs font-semibold tabular-nums border transition ${
                    duration === sec
                      ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-300'
                      : 'bg-[#18181b] border-[#27272a] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>

            <form onSubmit={handleApplyCustom} className="flex items-center gap-2">
              <input
                type="number"
                min={5}
                max={1800}
                inputMode="numeric"
                placeholder="Custom sec (e.g. 75)"
                value={customInput}
                onChange={(e) => setCustomInput(e.target.value)}
                className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-[#18181b] border border-[#27272a] text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-cyan-500"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-200 transition"
              >
                Set
              </button>
            </form>

            <div className="flex items-center justify-between pt-1 border-t border-[#27272a]">
              <button
                type="button"
                onClick={onToggleSound}
                className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200 transition"
              >
                {soundEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-zinc-500" />
                )}
                {soundEnabled ? 'Chime On' : 'Chime Muted'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setRemaining(duration);
                  setFinishedAlert(false);
                  setRunning(true);
                }}
                className="text-xs font-semibold text-cyan-400 hover:text-cyan-300"
              >
                Restart {duration}s
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
