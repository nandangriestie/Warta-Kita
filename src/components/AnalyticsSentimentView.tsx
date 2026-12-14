import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { MessageSquare, Plus, Sparkles } from 'lucide-react';
import type { AudienceComment, SentimentAnalysisResult, SocialPlatform } from '../types';
import { ANALYTICS_TIMELINE, PLATFORM_PERFORMANCE } from '../data/seedData';
import { aggregateSentiment } from '../utils/studioLogic';
import { analyzeCommentsSentiment } from '../services/aiClient';

interface AnalyticsSentimentViewProps {
  comments: AudienceComment[];
  isDark: boolean;
  onUpdateComments: (comments: AudienceComment[]) => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

export const AnalyticsSentimentView: React.FC<AnalyticsSentimentViewProps> = ({
  comments,
  isDark,
  onUpdateComments,
  onToast,
}) => {
  const [sentimentFilter, setSentimentFilter] = useState<'all' | 'positive' | 'neutral' | 'negative'>('all');
  const [analyzing, setAnalyzing] = useState(false);
  const [newCommentAuthor, setNewCommentAuthor] = useState('');
  const [newCommentText, setNewCommentText] = useState('');
  const [newCommentPlatform, setNewCommentPlatform] = useState<SocialPlatform>('tiktok');
  const [aiSummary, setAiSummary] = useState<SentimentAnalysisResult>({
    overallTone:
      'Mayoritas penonton mengapresiasi kecepatan format berita 3D dan keterbukaan cek fakta; beberapa penonton menyarankan tempo subtitle lebih santai di penutup.',
    keyThemes: [
      'Apresiasi sulih suara natural & visual 3D',
      'Kepercayaan tinggi berkat label cek fakta',
      'Permintaan bahasan lanjutan dampak tarif listrik',
      'Masukan kecepatan subtitle segmen akhir',
    ],
    suggestedReply:
      'Terima kasih atas masukannya! Kami akan mengulas dampak proyek PLTS terhadap tarif listrik rumah tangga di episode berikutnya dan memperlambat tempo subtitle penutup agar lebih nyaman dibaca.',
  });

  const distribution = useMemo(() => aggregateSentiment(comments), [comments]);

  const filteredComments = useMemo(() => {
    if (sentimentFilter === 'all') return comments;
    return comments.filter((c) => c.sentiment === sentimentFilter);
  }, [comments, sentimentFilter]);

  const handleAnalyzeSentiment = async () => {
    if (comments.length === 0) return;
    setAnalyzing(true);
    try {
      const result = await analyzeCommentsSentiment(comments);
      const map = new Map(result.items.map((item) => [item.id, item]));
      const updated = comments.map((c) => {
        const hit = map.get(c.id);
        return hit
          ? { ...c, sentiment: hit.sentiment, score: hit.score, reason: hit.reason }
          : c;
      });
      onUpdateComments(updated);
      setAiSummary(result.summary);
      onToast('Analisis sentimen komentar otomatis AI selesai diperbarui.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal menganalisis sentimen komentar.', 'error');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAddComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (newCommentText.trim().length < 4) {
      onToast('Tulis isi komentar minimal 4 karakter.', 'error');
      return;
    }
    const item: AudienceComment = {
      id: `c-${Date.now()}`,
      author: newCommentAuthor.trim() || '@pemirsa.baru',
      platform: newCommentPlatform,
      videoTitle: 'Ekspansi Energi Surya Terapung Menuju 2 GW',
      text: newCommentText.trim(),
      likes: 1,
      timestamp: 'Baru saja',
      sentiment: 'neutral',
      score: 70,
      reason: 'Menunggu klasifikasi AI — klik Analisis Sentimen AI untuk memperbarui.',
    };
    onUpdateComments([item, ...comments]);
    setNewCommentAuthor('');
    setNewCommentText('');
    onToast('Komentar ditambahkan. Klik Analisis Sentimen AI untuk menilai sentimennya.', 'info');
  };

  const axisColor = isDark ? '#94a3b8' : '#64748b';
  const gridColor = isDark ? '#1e293b' : '#e2e8f0';
  const tooltipStyle = {
    backgroundColor: isDark ? '#0f172a' : '#ffffff',
    borderColor: isDark ? '#334155' : '#e2e8f0',
    color: isDark ? '#f8fafc' : '#0f172a',
    borderRadius: '8px',
    fontSize: '12px',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Analitik Performa Video & Sentimen Komentar
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Pantau jangkauan pemirsa lintas platform dan pahami tanggapan penonton secara otomatis menggunakan AI.
          </p>
        </div>
        <button
          type="button"
          onClick={handleAnalyzeSentiment}
          disabled={analyzing}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg text-white bg-rose-600 hover:bg-rose-700 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{analyzing ? 'Menganalisis Sentimen...' : 'Analisis Sentimen AI'}</span>
        </button>
      </div>

      {/* 4-Column Tabular KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Jangkauan Pemirsa (7 Hari)', value: '483.500', delta: '+28,4% vs pekan lalu' },
          { label: 'Total Tayangan Video Pendek', value: '621.900', delta: '+34,1% vs pekan lalu' },
          { label: 'Rasio Tonton Selesai', value: '78,6%', delta: '+6,2 poin persentase' },
          { label: 'Sentimen Positif Penonton', value: `${distribution.positivePct}%`, delta: `${distribution.total} komentar dianalisis` },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4"
          >
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {kpi.label}
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
              {kpi.value}
            </div>
            <div className="text-xs text-emerald-700 dark:text-emerald-400 font-medium mt-1">
              {kpi.delta}
            </div>
          </div>
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Tren Jangkauan & Tayangan Harian
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Periode 05 – 11 Desember 2026
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
              <span>Tayangan (Merah)</span>
              <span>·</span>
              <span>Jangkauan Unik (Biru)</span>
            </div>
          </div>
          <div className="h-[240px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={220}>
              <AreaChart data={ANALYTICS_TIMELINE} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="day" tick={{ fill: axisColor, fontSize: 11 }} />
                <YAxis tick={{ fill: axisColor, fontSize: 11 }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Area
                  type="monotone"
                  dataKey="views"
                  name="Tayangan"
                  stroke="#e11d48"
                  fill="#e11d48"
                  fillOpacity={0.14}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="reach"
                  name="Jangkauan Unik"
                  stroke="#0284c7"
                  fill="#0284c7"
                  fillOpacity={0.12}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="mb-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Performa Tayangan Per Platform
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Distribusi audiens video berita pendek
            </p>
          </div>
          <div className="h-[240px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={220}>
              <BarChart data={PLATFORM_PERFORMANCE} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="platform" tick={{ fill: axisColor, fontSize: 11 }} />
                <YAxis tick={{ fill: axisColor, fontSize: 11 }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="views" name="Tayangan" fill="#e11d48" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Automated Comment Sentiment Analyzer Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Sentiment Summary & Add Comment Test */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Ringkasan Sentimen Penonton
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {aiSummary.overallTone}
            </p>
          </div>

          {/* Proportional Distribution Bar */}
          <div className="space-y-2">
            <div className="flex h-3 w-full rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800">
              <div
                style={{ width: `${distribution.positivePct}%` }}
                className="bg-emerald-500 transition-all"
              />
              <div
                style={{ width: `${distribution.neutralPct}%` }}
                className="bg-slate-400 dark:bg-slate-500 transition-all"
              />
              <div
                style={{ width: `${distribution.negativePct}%` }}
                className="bg-rose-500 transition-all"
              />
            </div>
            <div className="flex items-center justify-between text-xs font-mono tabular-nums">
              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                Positif {distribution.positivePct}% ({distribution.positive})
              </span>
              <span className="text-slate-600 dark:text-slate-400">
                Netral {distribution.neutralPct}% ({distribution.neutral})
              </span>
              <span className="text-rose-700 dark:text-rose-400 font-semibold">
                Negatif {distribution.negativePct}% ({distribution.negative})
              </span>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
              Tema Utama Tanggapan Audiens
            </h3>
            <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-400 list-disc pl-4">
              {aiSummary.keyThemes.map((theme, idx) => (
                <li key={idx}>{theme}</li>
              ))}
            </ul>
          </div>

          {aiSummary.suggestedReply && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1">
              <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Rekomendasi Balasan Redaksi
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {aiSummary.suggestedReply}
              </p>
            </div>
          )}

          {/* Add New Viewer Comment Form */}
          <form onSubmit={handleAddComment} className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
              Tambah Komentar Penonton untuk Diuji
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <input
                id="comment-author"
                name="commentAuthor"
                type="text"
                aria-label="Nama akun komentator"
                value={newCommentAuthor}
                onChange={(e) => setNewCommentAuthor(e.target.value)}
                placeholder="@nama.penonton"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
              <select
                id="comment-platform"
                name="commentPlatform"
                aria-label="Platform komentar"
                value={newCommentPlatform}
                onChange={(e) => setNewCommentPlatform(e.target.value as SocialPlatform)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="tiktok">TikTok</option>
                <option value="youtube">YouTube Shorts</option>
                <option value="instagram">Instagram</option>
                <option value="x">X / Twitter</option>
              </select>
            </div>
            <textarea
              id="comment-text"
              name="commentText"
              rows={2}
              aria-label="Isi komentar penonton"
              value={newCommentText}
              onChange={(e) => setNewCommentText(e.target.value)}
              placeholder="Tempel komentar penonton di sini..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Komentar</span>
            </button>
          </form>
        </div>

        {/* Comments Feed with Sentiment Filter */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Daftar Komentar Teranalisis ({filteredComments.length})
              </h2>
            </div>

            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'positive', label: 'Positif' },
                  { id: 'neutral', label: 'Netral' },
                  { id: 'negative', label: 'Negatif' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSentimentFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    sentimentFilter === tab.id
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {filteredComments.map((c) => {
              const sentLabel =
                c.sentiment === 'positive'
                  ? { text: 'Positif', cls: 'text-emerald-700 dark:text-emerald-400' }
                  : c.sentiment === 'negative'
                    ? { text: 'Negatif', cls: 'text-rose-700 dark:text-rose-400' }
                    : { text: 'Netral', cls: 'text-slate-600 dark:text-slate-400' };
              return (
                <div key={c.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">{c.author}</span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-500 dark:text-slate-400 uppercase text-[11px]">
                        {c.platform}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-500 dark:text-slate-400">{c.timestamp}</span>
                    </div>
                    <div className="flex items-center gap-2 font-mono tabular-nums">
                      <span className={`font-semibold ${sentLabel.cls}`}>{sentLabel.text}</span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-500 dark:text-slate-400">{c.score}%</span>
                    </div>
                  </div>
                  <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                    {c.text}
                  </p>
                  {c.reason && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Analisis: {c.reason}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
