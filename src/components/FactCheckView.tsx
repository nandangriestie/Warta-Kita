import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { FactCheckReport, NewsProject } from '../types';
import { runRealTimeFactCheck } from '../services/aiClient';

interface FactCheckViewProps {
  reports: FactCheckReport[];
  activeProject: NewsProject;
  onAddReport: (report: FactCheckReport, applyToProject?: boolean) => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const SAMPLE_HOAX_HEADLINE = 'Beredar Pesan: Rekening Bank Tidak Aktif 30 Hari Otomatis Disita Negara';
const SAMPLE_HOAX_TEXT =
  'Pesan berantai di grup percakapan mengklaim mulai minggu depan seluruh rekening tabungan yang tidak bertransaksi selama 30 hari akan langsung disita otomatis dan saldonya dipindahkan ke kas negara tanpa pemberitahuan.';

export const FactCheckView: React.FC<FactCheckViewProps> = ({
  reports,
  activeProject,
  onAddReport,
  onToast,
}) => {
  const [headline, setHeadline] = useState(activeProject.title);
  const [claimText, setClaimText] = useState(
    activeProject.segments.map((s) => s.narration).join(' '),
  );
  const [applyToStudio, setApplyToStudio] = useState(true);
  const [checking, setChecking] = useState(false);
  const [selectedReportId, setSelectedReportId] = useState<string>(reports[0]?.id || '');

  const selectedReport =
    reports.find((r) => r.id === selectedReportId) || reports[0] || null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (claimText.trim().length < 10) {
      onToast('Masukkan teks klaim atau naskah berita minimal 10 karakter.', 'error');
      return;
    }
    setChecking(true);
    try {
      const report = await runRealTimeFactCheck({ headline, text: claimText });
      onAddReport(report, applyToStudio);
      setSelectedReportId(report.id);
      onToast('Pengecekan fakta & deteksi hoaks real-time selesai.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal menjalankan pemeriksaan fakta.', 'error');
    } finally {
      setChecking(false);
    }
  };

  const verdictStyle = (verdict: FactCheckReport['verdict']) => {
    if (verdict === 'verified') {
      return {
        label: 'Terverifikasi Fakta',
        textClass: 'text-emerald-700 dark:text-emerald-400',
        Icon: ShieldCheck,
      };
    }
    if (verdict === 'hoax') {
      return {
        label: 'Indikasi Hoaks / Disinformasi',
        textClass: 'text-rose-700 dark:text-rose-400',
        Icon: ShieldAlert,
      };
    }
    return {
      label: 'Perlu Klarifikasi Sumber',
      textClass: 'text-amber-700 dark:text-amber-400',
      Icon: AlertTriangle,
    };
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Cek Fakta Real-Time & Deteksi Hoaks
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Verifikasi akurasi klaim berita dengan pencarian sumber web terkini sebelum video dirender atau dipublikasikan.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setHeadline(activeProject.title);
              setClaimText(activeProject.segments.map((s) => s.narration).join(' '));
              setApplyToStudio(true);
            }}
            className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            Muat Skrip Studio Aktif
          </button>
          <button
            type="button"
            onClick={() => {
              setHeadline(SAMPLE_HOAX_HEADLINE);
              setClaimText(SAMPLE_HOAX_TEXT);
              setApplyToStudio(false);
            }}
            className="px-3 py-2 text-xs font-semibold rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer whitespace-nowrap"
          >
            Uji Sampel Hoaks
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Input Verification Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <div>
            <label htmlFor="fc-headline" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Judul Berita / Klaim Utama
            </label>
            <input
              id="fc-headline"
              name="fcHeadline"
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="Contoh: Kebijakan tarif layanan publik terbaru..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          <div>
            <label htmlFor="fc-claim" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Isi Naskah Berita atau Pesan Berantai
            </label>
            <textarea
              id="fc-claim"
              name="fcClaim"
              rows={6}
              value={claimText}
              onChange={(e) => setClaimText(e.target.value)}
              placeholder="Tempel klaim, kutipan, angka, atau informasi yang ingin diperiksa kebenarannya secara real-time..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          <label htmlFor="fc-apply-studio" className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
            <input
              id="fc-apply-studio"
              name="applyToStudio"
              type="checkbox"
              checked={applyToStudio}
              onChange={(e) => setApplyToStudio(e.target.checked)}
              className="rounded accent-rose-600"
            />
            <span>Terapkan status verifikasi ke gerbang pra-render Studio Video aktif</span>
          </label>

          <button
            type="submit"
            disabled={checking}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Search className="w-4 h-4" />
            <span>{checking ? 'Memeriksa Sumber Web Real-Time...' : 'Periksa Fakta & Deteksi Hoaks'}</span>
          </button>

          {/* Recent Audit History List */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Riwayat Audit ({reports.length})
            </h2>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {reports.map((rep) => {
                const meta = verdictStyle(rep.verdict);
                const active = rep.id === selectedReport?.id;
                return (
                  <button
                    key={rep.id}
                    type="button"
                    onClick={() => setSelectedReportId(rep.id)}
                    className={`w-full text-left py-2.5 px-2 rounded-lg transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-100 dark:bg-slate-800/80'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-1">
                      {rep.headline}
                    </div>
                    <div className="flex items-center gap-2 text-[11px] mt-0.5">
                      <span className={`font-semibold ${meta.textClass}`}>{meta.label}</span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        Skor {rep.accuracyScore}%
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </form>

        {/* Detailed Audit Report */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          {selectedReport ? (
            <>
              {(() => {
                const meta = verdictStyle(selectedReport.verdict);
                const Icon = meta.Icon;
                return (
                  <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                    <div className="space-y-1 max-w-xl">
                      <div className={`inline-flex items-center gap-1.5 text-sm font-bold ${meta.textClass}`}>
                        <Icon className="w-4 h-4" />
                        <span>{meta.label}</span>
                      </div>
                      <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                        {selectedReport.headline}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Diperiksa pada {new Date(selectedReport.checkedAt).toLocaleString('id-ID')}
                      </p>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-slate-500 dark:text-slate-400">Skor Akurasi</div>
                      <div className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                        {selectedReport.accuracyScore}%
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1.5">
                  Ringkasan Verifikasi Redaksi AI
                </h3>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {selectedReport.summary}
                </p>
              </div>

              {selectedReport.hoaxIndicators.length > 0 && (
                <div className="p-4 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 space-y-2">
                  <h3 className="text-xs font-bold text-rose-800 dark:text-rose-300">
                    Indikator Disinformasi / Hoaks Terdeteksi
                  </h3>
                  <ul className="space-y-1 text-xs text-rose-700 dark:text-rose-300 list-disc pl-4">
                    {selectedReport.hoaxIndicators.map((ind, idx) => (
                      <li key={idx}>{ind}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Claim-by-claim Table */}
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Audit Klaim Per Pernyataan
                </h3>
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  {selectedReport.claims.map((c, idx) => (
                    <div key={idx} className="p-3.5 bg-slate-50/60 dark:bg-slate-950/40 space-y-1">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          {c.claim}
                        </p>
                        <span
                          className={`text-xs font-semibold shrink-0 ${
                            c.status === 'verified'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : c.status === 'hoax'
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {c.status === 'verified'
                            ? 'Valid'
                            : c.status === 'hoax'
                              ? 'Hoaks'
                              : 'Perlu Cek'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400">{c.explanation}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Grounded Web Sources */}
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Sumber Referensi Terkait
                </h3>
                {selectedReport.sources.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {selectedReport.sources.map((src, idx) => (
                      <a
                        key={idx}
                        href={src.uri}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-rose-400 transition-colors text-xs text-slate-700 dark:text-slate-300"
                      >
                        <span className="truncate font-medium">{src.title}</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Belum ada tautan web eksternal terlampir pada pemeriksaan ini.
                  </p>
                )}
              </div>
            </>
          ) : (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              <CheckCircle2 className="w-8 h-8 mx-auto mb-2 text-slate-400" />
              Belum ada laporan pemeriksaan fakta. Jalankan verifikasi pertama di sebelah kiri.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
