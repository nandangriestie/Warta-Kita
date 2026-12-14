import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bell,
  BellRing,
  CheckCheck,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import type { PushNotificationItem, TrendingTopic } from '../types';
import { fetchTrendingTopics } from '../services/aiClient';

interface TrendingNotifyViewProps {
  topics: TrendingTopic[];
  notifications: PushNotificationItem[];
  pushEnabled: boolean;
  onUpdateTopics: (topics: TrendingTopic[]) => void;
  onUseTopicInStudio: (topic: TrendingTopic) => void;
  onTogglePush: () => void;
  onSimulateNewArticle: (topic?: TrendingTopic) => void;
  onMarkAllRead: () => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const CATEGORIES = ['Semua Kategori', 'Teknologi', 'Ekonomi', 'Nasional', 'Lingkungan', 'Internasional'];

export const TrendingNotifyView: React.FC<TrendingNotifyViewProps> = ({
  topics,
  notifications,
  pushEnabled,
  onUpdateTopics,
  onUseTopicInStudio,
  onTogglePush,
  onSimulateNewArticle,
  onMarkAllRead,
  onToast,
}) => {
  const [selectedCategory, setSelectedCategory] = useState('Semua Kategori');
  const [loadingTrends, setLoadingTrends] = useState(false);

  const visibleTopics = useMemo(() => {
    if (selectedCategory === 'Semua Kategori') return topics;
    return topics.filter(
      (t) => t.category.toLowerCase().includes(selectedCategory.toLowerCase()),
    );
  }, [topics, selectedCategory]);

  const handleRefreshTrends = async () => {
    setLoadingTrends(true);
    try {
      const fresh = await fetchTrendingTopics({
        region: 'Indonesia & Global',
        category: selectedCategory,
      });
      if (fresh.length > 0) {
        onUpdateTopics(fresh);
        onSimulateNewArticle(fresh[0]);
        onToast(`Berhasil memuat ${fresh.length} topik tren terbaru dari pencarian terkini.`, 'success');
      } else {
        onToast('Tidak ada topik tren baru yang dikembalikan saat ini.', 'info');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal memperbarui topik tren.', 'error');
    } finally {
      setLoadingTrends(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Rekomendasi Topik Tren & Notifikasi Artikel Terbaru
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Temukan topik berita yang sedang melonjak berdasarkan data pencarian terkini dan aktifkan notifikasi push saat artikel baru terbit.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefreshTrends}
          disabled={loadingTrends}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg text-white bg-rose-600 hover:bg-rose-700 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingTrends ? 'animate-spin' : ''}`} />
          <span>{loadingTrends ? 'Memindai Pencarian Terkini...' : 'Perbarui Data Tren Real-Time'}</span>
        </button>
      </div>

      {/* Category Filter Buttons */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              selectedCategory === cat
                ? 'bg-slate-900 dark:bg-rose-600 text-white border-slate-900 dark:border-rose-600'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-400'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Trending Topics List (7 cols) */}
        <div className="xl:col-span-7 space-y-3">
          {visibleTopics.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Belum ada topik tren di kategori ini. Klik Perbarui Data Tren Real-Time untuk mencari berita terkini.
            </div>
          ) : (
            visibleTopics.map((topic, idx) => (
              <div
                key={topic.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 max-w-xl">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                        #{idx + 1}
                      </span>
                      <span>{topic.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{topic.searchVolume}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                        {topic.velocity}
                      </span>
                    </div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                      {topic.title}
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={() => onUseTopicInStudio(topic)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span>Buat Video di Studio</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {topic.summary}
                </p>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-start gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <TrendingUp className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 mt-0.5 shrink-0" />
                  <span>
                    <strong className="text-slate-800 dark:text-slate-200">Sudut Video Pendek:</strong>{' '}
                    {topic.suggestedAngle}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Push Notification Center (5 cols) */}
        <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                {pushEnabled ? (
                  <BellRing className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                ) : (
                  <Bell className="w-4 h-4 text-slate-400" />
                )}
                <span>Notifikasi Push Artikel Terbaru</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Terima pemberitahuan seketika saat artikel atau peringatan cek fakta terbaru diterbitkan.
              </p>
            </div>
            <button
              type="button"
              onClick={onTogglePush}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                pushEnabled
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {pushEnabled ? 'Push Aktif' : 'Aktifkan Push'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onSimulateNewArticle()}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-rose-200 dark:border-rose-900/70 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
            >
              Uji Notifikasi Artikel Baru
            </button>
            <button
              type="button"
              onClick={onMarkAllRead}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Tandai semua dibaca</span>
            </button>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`py-3 first:pt-1 last:pb-0 space-y-1 ${
                  n.isRead ? 'opacity-70' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-rose-600 dark:text-rose-400">
                    {n.category}
                  </span>
                  <span>
                    {n.timestamp} {!n.isRead && '· Baru'}
                  </span>
                </div>
                <p className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                  {n.title}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {n.summary}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
