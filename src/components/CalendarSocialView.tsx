import React, { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Link2,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import type { NewsProject, ScheduledPost, SocialChannel, SocialPlatform } from '../types';
import { buildMonthCalendarGrid } from '../utils/studioLogic';

interface CalendarSocialViewProps {
  activeProject: NewsProject;
  channels: SocialChannel[];
  posts: ScheduledPost[];
  onToggleChannel: (platform: SocialPlatform) => void;
  onAddSchedule: (post: ScheduledPost) => void;
  onMarkPublished: (postId: string) => void;
  onDeleteSchedule: (postId: string) => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const WEEKDAYS_ID = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

const PLATFORM_LABEL: Record<SocialPlatform, string> = {
  youtube: 'YouTube Shorts',
  tiktok: 'TikTok',
  instagram: 'Instagram Reels',
  x: 'X Video',
};

export const CalendarSocialView: React.FC<CalendarSocialViewProps> = ({
  activeProject,
  channels,
  posts,
  onToggleChannel,
  onAddSchedule,
  onMarkPublished,
  onDeleteSchedule,
  onToast,
}) => {
  const [viewYear, setViewYear] = useState(2026);
  const [viewMonth, setViewMonth] = useState(11); // December 2026
  const [selectedDate, setSelectedDate] = useState('2026-12-12');

  const [title, setTitle] = useState(activeProject.title);
  const [platform, setPlatform] = useState<SocialPlatform>('youtube');
  const [scheduledTime, setScheduledTime] = useState('09:00');
  const [autoPublish, setAutoPublish] = useState(true);
  const [caption, setCaption] = useState(activeProject.summary);

  const cells = useMemo(() => buildMonthCalendarGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  const postsByDate = useMemo(() => {
    const map: Record<string, ScheduledPost[]> = {};
    for (const p of posts) {
      if (!map[p.scheduledDate]) map[p.scheduledDate] = [];
      map[p.scheduledDate].push(p);
    }
    return map;
  }, [posts]);

  const selectedDayPosts = postsByDate[selectedDate] || [];

  const handleMonthStep = (delta: number) => {
    const d = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(d.getUTCFullYear());
    setViewMonth(d.getUTCMonth());
  };

  const handleCreateSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3) {
      onToast('Judul unggahan minimal 3 karakter.', 'error');
      return;
    }
    const ch = channels.find((c) => c.platform === platform);
    if (ch && !ch.connected) {
      onToast(`Hubungkan kanal ${ch.name} terlebih dahulu untuk penjadwalan otomatis.`, 'error');
      return;
    }
    const newPost: ScheduledPost = {
      id: `sched-${Date.now()}`,
      projectId: activeProject.id,
      title: title.trim(),
      platform,
      scheduledDate: selectedDate,
      scheduledTime,
      status: 'scheduled',
      autoPublish,
      caption: caption.trim() || activeProject.summary,
      tags: activeProject.tags.slice(0, 8),
    };
    onAddSchedule(newPost);
    onToast(`Video dijadwalkan ke ${PLATFORM_LABEL[platform]} pada ${selectedDate} pukul ${scheduledTime}.`, 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Kalender Konten Bulanan & Integrasi Media Sosial
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Kelola koneksi kanal, lihat jadwal unggahan bulanan, dan aktifkan publikasi otomatis lintas platform.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setTitle(activeProject.title);
            setCaption(activeProject.summary);
          }}
          className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
        >
          Isi dari Proyek Studio Aktif
        </button>
      </div>

      {/* Connected Social Channels Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {channels.map((ch) => (
          <div
            key={ch.platform}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                {ch.name}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {ch.handle} · {ch.followers}
              </div>
              <div
                className={`text-[11px] font-semibold mt-1 ${
                  ch.connected
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {ch.connected ? 'Terhubung · Auto-Upload Siap' : 'Belum Terhubung'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onToggleChannel(ch.platform)}
              aria-label={ch.connected ? `Putuskan koneksi ${ch.name}` : `Hubungkan ${ch.name}`}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                ch.connected
                  ? 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  : 'bg-slate-900 dark:bg-rose-600 text-white border-transparent hover:bg-slate-800 dark:hover:bg-rose-700'
              }`}
            >
              {ch.connected ? 'Putuskan' : 'Hubungkan'}
            </button>
          </div>
        ))}
      </div>

      {/* Main Split: Monthly Calendar Grid + Schedule Form & Selected Date Queue */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Monthly Calendar Grid (8 cols) */}
        <div className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <CalendarIcon className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {MONTH_NAMES_ID[viewMonth]} {viewYear}
              </h2>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleMonthStep(-1)}
                aria-label="Bulan sebelumnya"
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewYear(2026);
                  setViewMonth(11);
                }}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Des 2026
              </button>
              <button
                type="button"
                onClick={() => handleMonthStep(1)}
                aria-label="Bulan berikutnya"
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-slate-500 dark:text-slate-400 pb-2">
            {WEEKDAYS_ID.map((day) => (
              <div key={day}>{day}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {cells.map((cell) => {
              const dayPosts = postsByDate[cell.dateStr] || [];
              const isSelected = cell.dateStr === selectedDate;
              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  onClick={() => setSelectedDate(cell.dateStr)}
                  aria-label={`Tanggal ${cell.dateStr}, ${dayPosts.length} unggahan`}
                  className={`min-h-[82px] p-2 rounded-lg border text-left flex flex-col justify-between transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-rose-600 bg-rose-50/70 dark:bg-rose-950/30'
                      : cell.inCurrentMonth
                        ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/40 hover:border-slate-400 dark:hover:border-slate-600'
                        : 'border-slate-100 dark:border-slate-900 bg-slate-50/50 dark:bg-slate-950/20 text-slate-400 dark:text-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-xs font-mono tabular-nums font-semibold ${
                        isSelected
                          ? 'text-rose-700 dark:text-rose-400'
                          : cell.inCurrentMonth
                            ? 'text-slate-900 dark:text-slate-100'
                            : 'text-slate-400 dark:text-slate-600'
                      }`}
                    >
                      {cell.dayNumber}
                    </span>
                    {dayPosts.length > 0 && (
                      <span className="text-[10px] font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400">
                        {dayPosts.length}x
                      </span>
                    )}
                  </div>
                  <div className="space-y-1 mt-1">
                    {dayPosts.slice(0, 2).map((item) => (
                      <div
                        key={item.id}
                        className={`text-[10px] leading-tight truncate px-1.5 py-0.5 rounded ${
                          item.status === 'published'
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {item.scheduledTime} {item.title}
                      </div>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right 4 cols: Create Schedule Form & Selected Day Queue */}
        <div className="xl:col-span-4 space-y-4">
          <form
            onSubmit={handleCreateSchedule}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Jadwalkan Unggahan
              </h2>
              <span className="text-xs font-mono tabular-nums text-rose-600 dark:text-rose-400 font-semibold">
                {selectedDate}
              </span>
            </div>

            <div>
              <label htmlFor="sched-title" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Judul Video Berita
              </label>
              <input
                id="sched-title"
                name="schedTitle"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="sched-platform" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Platform Tujuan
                </label>
                <select
                  id="sched-platform"
                  name="schedPlatform"
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value as SocialPlatform)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="youtube">YouTube Shorts</option>
                  <option value="tiktok">TikTok</option>
                  <option value="instagram">Instagram Reels</option>
                  <option value="x">X Video</option>
                </select>
              </div>
              <div>
                <label htmlFor="sched-time" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Jam Tayang (WIB)
                </label>
                <input
                  id="sched-time"
                  name="schedTime"
                  type="time"
                  value={scheduledTime}
                  onChange={(e) => setScheduledTime(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label htmlFor="sched-caption" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Deskripsi / Takarir Unggahan
              </label>
              <textarea
                id="sched-caption"
                name="schedCaption"
                rows={2}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <label htmlFor="sched-auto-publish" className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                id="sched-auto-publish"
                name="autoPublish"
                type="checkbox"
                checked={autoPublish}
                onChange={(e) => setAutoPublish(e.target.checked)}
                className="rounded accent-rose-600"
              />
              <span>Unggah otomatis saat jadwal tiba</span>
            </label>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tambahkan ke Kalender</span>
            </button>
          </form>

          {/* Selected Date Schedule Queue */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Antrean Tanggal {selectedDate} ({selectedDayPosts.length})
            </h3>

            {selectedDayPosts.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                Belum ada video terjadwal pada tanggal ini. Gunakan formulir di atas untuk menambahkan rencana unggahan.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {selectedDayPosts.map((item) => (
                  <div key={item.id} className="py-3 first:pt-0 last:pb-0 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          {item.title}
                        </p>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          <Link2 className="w-3 h-3" />
                          <span>{PLATFORM_LABEL[item.platform]}</span>
                          <span>·</span>
                          <Clock className="w-3 h-3" />
                          <span className="font-mono tabular-nums">{item.scheduledTime} WIB</span>
                          <span>·</span>
                          <span
                            className={
                              item.status === 'published'
                                ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                : 'text-amber-600 dark:text-amber-400 font-semibold'
                            }
                          >
                            {item.status === 'published' ? 'Terbit' : 'Terjadwal'}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteSchedule(item.id)}
                        aria-label={`Hapus jadwal ${item.title}`}
                        className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {item.status === 'scheduled' && (
                      <button
                        type="button"
                        onClick={() => onMarkPublished(item.id)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        <Send className="w-3 h-3" />
                        <span>Unggah Sekarang</span>
                      </button>
                    )}
                    {item.status === 'published' && (
                      <div className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
                        <Check className="w-3.5 h-3.5" />
                        <span>Sudah dipublikasikan ke kanal</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
