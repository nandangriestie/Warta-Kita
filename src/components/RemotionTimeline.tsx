import React from 'react';
import { Music, Pause, Play, RotateCcw, SkipBack, SkipForward, Sparkles, Volume2, VolumeX } from 'lucide-react';
import type { LanguageCode, NewsBgmTrackId, ScriptSegment } from '../types';
import { FPS, frameToTimecode, getTotalFrames } from '../utils/studioLogic';
import { DEFAULT_OUTRO_DURATION_SEC, getOutroFrames } from '../utils/proEditorEngine';
import { getBgmPresetMeta } from '../utils/newsMusicEngine';

interface RemotionTimelineProps {
  segments: ScriptSegment[];
  frame: number;
  isPlaying: boolean;
  language?: LanguageCode;
  hasVoiceover: boolean;
  voiceSynced?: boolean;
  bgmEnabled?: boolean;
  bgmTrackId?: NewsBgmTrackId;
  bgmCustomName?: string;
  bgmVolume?: number;
  outroEnabled?: boolean;
  outroDurationSec?: number;
  isMuted: boolean;
  selectedSegmentId: string | null;
  onTogglePlay: () => void;
  onSeekFrame: (frame: number) => void;
  onReset: () => void;
  onToggleMute: () => void;
  onSelectSegment: (segmentId: string, startFrame: number) => void;
  onSelectOutro?: (outroStartFrame: number) => void;
}

export const RemotionTimeline: React.FC<RemotionTimelineProps> = ({
  segments,
  frame,
  isPlaying,
  language = 'id',
  hasVoiceover,
  voiceSynced,
  bgmEnabled = true,
  bgmTrackId = 'breaking-pulse',
  bgmCustomName,
  bgmVolume = 0.28,
  outroEnabled = true,
  outroDurationSec = DEFAULT_OUTRO_DURATION_SEC,
  isMuted,
  selectedSegmentId,
  onTogglePlay,
  onSeekFrame,
  onReset,
  onToggleMute,
  onSelectSegment,
  onSelectOutro,
}) => {
  const narrativeFrames = getTotalFrames(segments);
  const outroFrames = getOutroFrames(outroEnabled, outroDurationSec);
  const totalFrames = Math.max(1, narrativeFrames + outroFrames);
  const isInOutro = outroFrames > 0 && frame >= narrativeFrames;
  const progressPct = totalFrames > 0 ? Math.min(100, (frame / totalFrames) * 100) : 0;
  const bgmPreset = getBgmPresetMeta(bgmTrackId);
  const bgmLabel =
    bgmTrackId === 'custom'
      ? bgmCustomName || 'Audio Backsound Kustom'
      : `${bgmPreset?.name || 'Breaking News Pulse'} · Bebas Hak Cipta`;

  let runningStart = 0;
  const positionedSegments = segments.map((seg) => {
    const start = runningStart;
    const dur = Math.max(30, seg.durationFrames);
    runningStart += dur;
    return {
      ...seg,
      startFrame: start,
      widthPct: (dur / totalFrames) * 100,
      cutCount: seg.brollCuts && seg.brollCuts.length > 1 ? seg.brollCuts.length : 1,
    };
  });
  const outroWidthPct = outroFrames > 0 ? Math.max(6, (outroFrames / totalFrames) * 100) : 0;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
      {/* Transport Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onReset}
            aria-label="Kembali ke frame awal"
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onSeekFrame(Math.max(0, frame - FPS * 2))}
            aria-label="Mundur 2 detik"
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <SkipBack className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Jeda pratinjau video' : 'Putar pratinjau video'}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            <span>{isPlaying ? 'Jeda' : 'Putar'}</span>
          </button>
          <button
            type="button"
            onClick={() => onSeekFrame(Math.min(totalFrames - 1, frame + FPS * 2))}
            aria-label="Maju 2 detik"
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <SkipForward className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Aktifkan suara' : 'Bisukan suara'}
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {isMuted ? <VolumeX className="w-4 h-4 text-rose-500" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>

        <div className="flex items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          <span className="text-slate-900 dark:text-slate-100 font-semibold">
            {frameToTimecode(frame)}
          </span>
          <span>/</span>
          <span>{frameToTimecode(totalFrames)}</span>
          <span aria-hidden="true">·</span>
          <span>{FPS} fps</span>
          {outroFrames > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                +Outro {(outroFrames / FPS).toFixed(1)}d
              </span>
            </>
          )}
        </div>
      </div>

      {/* Frame Scrubber */}
      <div className="mt-3">
        <label htmlFor="remotion-frame-scrubber" className="sr-only">
          Penggeser Frame Timeline Video
        </label>
        <input
          id="remotion-frame-scrubber"
          name="remotionFrameScrubber"
          type="range"
          min={0}
          max={Math.max(1, totalFrames - 1)}
          value={Math.min(frame, Math.max(1, totalFrames - 1))}
          onChange={(e) => onSeekFrame(Number(e.target.value))}
          className="w-full accent-rose-600 cursor-pointer h-1.5 bg-slate-200 dark:bg-slate-800 rounded-lg"
        />
      </div>

      {/* Multi-Track Remotion Composition Tracks */}
      <div className="mt-3 space-y-2 relative">
        {/* Playhead vertical indicator */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-rose-600 z-10"
          style={{ left: `calc(88px + (100% - 88px) * ${progressPct / 100})` }}
        />

        {/* Track 1: AI Visuals & Animated Outro Logo */}
        <div className="flex items-center gap-2">
          <div className="w-20 shrink-0 text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
            Visual AI
          </div>
          <div className="flex-1 flex gap-1 h-9 bg-slate-100 dark:bg-slate-950 rounded-md p-0.5 overflow-hidden">
            {positionedSegments.map((seg) => {
              const active = !isInOutro && seg.id === selectedSegmentId;
              return (
                <button
                  key={seg.id}
                  type="button"
                  onClick={() => onSelectSegment(seg.id, seg.startFrame)}
                  style={{ width: `${seg.widthPct}%` }}
                  className={`h-full rounded px-2 text-left transition-colors cursor-pointer overflow-hidden border min-w-[28px] ${
                    active
                      ? 'bg-rose-600 text-white border-rose-500'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-rose-400'
                  }`}
                >
                  <div className="text-[11px] font-semibold truncate">{seg.label}</div>
                  <div className={`text-[10px] truncate ${active ? 'text-rose-100' : 'text-slate-400'}`}>
                    {seg.cutCount > 1
                      ? `${seg.cutCount} visual AI`
                      : seg.clipType === 'remotion-illustration'
                        ? 'animasi'
                        : seg.clipType === 'image'
                          ? 'AI HD'
                          : 'video'}{' '}
                    · {(seg.durationFrames / FPS).toFixed(0)}d
                  </div>
                </button>
              );
            })}

            {outroFrames > 0 && (
              <button
                type="button"
                data-testid="timeline-outro-block"
                aria-label="Lompat ke Animasi Logo Akhir Video"
                onClick={() => {
                  const previewFrame = Math.min(totalFrames - 1, narrativeFrames + Math.round(outroFrames * 0.42));
                  if (onSelectOutro) onSelectOutro(previewFrame);
                  else onSeekFrame(previewFrame);
                }}
                style={{ width: `${outroWidthPct}%` }}
                className={`h-full rounded px-2 text-left transition-colors cursor-pointer overflow-hidden border min-w-[64px] shrink-0 ${
                  isInOutro
                    ? 'bg-black text-emerald-400 border-emerald-400 ring-1 ring-emerald-400/70'
                    : 'bg-slate-950 text-emerald-400 border-emerald-500/60 hover:border-emerald-400'
                }`}
              >
                <div className="flex items-center gap-1 text-[10px] font-bold truncate">
                  <Sparkles className="w-2.5 h-2.5 shrink-0" />
                  <span>OUTRO</span>
                </div>
                <div className="text-[9px] text-emerald-300/80 truncate font-mono">
                  Logo {(outroFrames / FPS).toFixed(1)}d
                </div>
              </button>
            )}
          </div>
        </div>

        {/* Track 2: Auto Subtitles & Lower Third */}
        <div className="flex items-center gap-2">
          <div className="w-20 shrink-0 text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
            Teks & CC
          </div>
          <div className="flex-1 flex gap-1 h-6 bg-slate-100 dark:bg-slate-950 rounded-md p-0.5 overflow-hidden">
            {positionedSegments.map((seg) => (
              <div
                key={`cc-${seg.id}`}
                style={{ width: `${seg.widthPct}%` }}
                className="h-full rounded bg-slate-200/80 dark:bg-slate-800/90 px-2 flex items-center text-[10px] text-slate-700 dark:text-slate-300 truncate min-w-[16px]"
              >
                {seg.caption}
              </div>
            ))}
            {outroFrames > 0 && (
              <div
                style={{ width: `${outroWidthPct}%` }}
                className="h-full rounded bg-black/90 border border-emerald-500/40 px-1.5 flex items-center justify-center text-[9px] font-mono text-emerald-400 truncate min-w-[64px] shrink-0"
              >
                RUANG KISAH KITA
              </div>
            )}
          </div>
        </div>

        {/* Track 3: Natural AI Voiceover Audio Waveform (Synced to Text) */}
        <div className="flex items-center gap-2">
          <div className="w-20 shrink-0 text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
            Sulih Suara
          </div>
          <div className="flex-1 h-6 bg-slate-100 dark:bg-slate-950 rounded-md px-2 flex items-center justify-between overflow-hidden">
            <div className="flex items-center gap-0.5 h-4 flex-1 overflow-hidden">
              {Array.from({ length: 48 }).map((_, idx) => {
                const amp = Math.abs(Math.sin(idx * 0.72) * Math.cos(idx * 0.31));
                const hPct = Math.max(20, Math.round(amp * 100));
                return (
                  <span
                    key={idx}
                    className={`flex-1 rounded-full ${
                      hasVoiceover
                        ? 'bg-emerald-500/80 dark:bg-emerald-400/75'
                        : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                    style={{ height: `${hPct}%` }}
                  />
                );
              })}
            </div>
            <span className="ml-2 text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
              [{language.toUpperCase()}]{' '}
              {hasVoiceover
                ? voiceSynced
                  ? 'Tersinkronisasi Teks'
                  : 'Audio AI Siap'
                : 'Belum Dibuat'}
            </span>
          </div>
        </div>

        {/* Track 4: Royalty-Free News Background Music Bed */}
        <div className="flex items-center gap-2">
          <div className="w-20 shrink-0 text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
            Musik Berita
          </div>
          <div
            data-testid="timeline-bgm-track"
            className="flex-1 h-6 bg-slate-100 dark:bg-slate-950 rounded-md px-2 flex items-center justify-between gap-2 overflow-hidden"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <Music
                className={`w-3 h-3 shrink-0 ${
                  bgmEnabled
                    ? 'text-sky-600 dark:text-sky-400'
                    : 'text-slate-400 dark:text-slate-600'
                }`}
              />
              <span
                className={`text-[10px] font-medium truncate ${
                  bgmEnabled
                    ? 'text-slate-700 dark:text-slate-200'
                    : 'text-slate-400 dark:text-slate-600 line-through'
                }`}
              >
                {bgmLabel}
              </span>
            </div>
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
              {bgmEnabled ? `Vol ${Math.round(bgmVolume * 100)}%` : 'Mati'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
