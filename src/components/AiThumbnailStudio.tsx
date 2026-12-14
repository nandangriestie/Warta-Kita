import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Image as ImageIcon,
  Layout,
  RefreshCw,
  Smartphone,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  AspectRatio,
  NewsProject,
  ThumbnailLayoutMode,
  ThumbnailReactionIcon,
  ThumbnailStylePreset,
  VideoThumbnailVariant,
} from '../types';
import {
  buildFallbackThumbnailVariants,
  getThumbnailExportDimensions,
  renderThumbnailCanvas,
  THUMBNAIL_STYLE_PALETTES,
} from '../utils/thumbnailStudio';
import { generateAiThumbnails } from '../services/aiClient';
import { loadTrimmedLogo } from '../utils/logoCrop';
import { selectPhotorealisticAiPhotos } from '../utils/aiPhotoCurator';
import {
  buildLocalMediaClipAsset,
  classifyUploadedMediaFile,
} from '../utils/localMediaUpload';

interface AiThumbnailStudioProps {
  project: NewsProject;
  onUpdateProject: (updater: (prev: NewsProject) => NewsProject) => void;
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const STYLE_ORDER: ThumbnailStylePreset[] = [
  'breaking-red',
  'viral-yellow',
  'electric-cyan',
  'gold-prestige',
];

const REACTION_OPTIONS: Array<{ id: ThumbnailReactionIcon; label: string }> = [
  { id: 'shock', label: 'Kaget' },
  { id: 'mindblown', label: 'Terpana' },
  { id: 'fire', label: 'Viral Panas' },
];

export const AiThumbnailStudio: React.FC<AiThumbnailStudioProps> = ({
  project,
  onUpdateProject,
  onToast,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const logoImgRef = useRef<HTMLImageElement | null>(null);
  const coverUploadRef = useRef<HTMLInputElement | null>(null);

  // Default to 9:16 viral smartphone cover for vertical/short videos, 16:9 for YouTube long videos
  const [coverAspect, setCoverAspect] = useState<AspectRatio>(
    project.aspectRatio === '9:16' ? '9:16' : '9:16',
  );
  const [customAngle, setCustomAngle] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [assetTick, setAssetTick] = useState(0);

  // Ensure every project ALWAYS has a valid active cover + 3 clickbait variants backed by REAL .jpg AI photography
  const fallbackVariants = useMemo(() => {
    const segBgs = project.segments
      .map((s) => (s.clipType === 'image' ? s.clipUrl : s.clipPosterUrl || ''))
      .filter((u) => Boolean(u) && !u.startsWith('data:image/svg'));
    const poolBgs = project.mediaPool
      .map((m) => (m.type === 'video' ? m.posterUrl || '' : m.url))
      .filter((u) => Boolean(u) && !u.startsWith('data:image/svg'));
    const curatedBgs = selectPhotorealisticAiPhotos({
      query: project.title,
      category: project.category,
      narration: project.summary,
      language: project.language,
      count: 4,
    }).map((c) => c.url);
    const allBgs = Array.from(new Set([...segBgs, ...poolBgs, ...curatedBgs]));
    return buildFallbackThumbnailVariants({
      title: project.title,
      summary: project.summary,
      category: project.category,
      language: project.language,
      keyStat: project.segments.find((s) => s.keyStat)?.keyStat || '',
      backgroundUrl: allBgs[0] || '',
      altBackgroundUrls: allBgs.slice(1),
    });
  }, [
    project.title,
    project.summary,
    project.category,
    project.language,
    project.segments,
    project.mediaPool,
  ]);

  const variants: VideoThumbnailVariant[] =
    project.thumbnailVariants && project.thumbnailVariants.length > 0
      ? project.thumbnailVariants
      : fallbackVariants;

  const activeThumbnail: VideoThumbnailVariant =
    project.thumbnail || variants[0] || fallbackVariants[0];

  const activeLayoutMode: ThumbnailLayoutMode = activeThumbnail.layoutMode || 'viral-portal';

  // Sync fonts ready tick so Montserrat 900 always renders sharply on the cover canvas
  useEffect(() => {
    if (typeof document === 'undefined' || !('fonts' in document)) return;
    let mounted = true;
    void document.fonts.ready.then(() => {
      if (mounted) setAssetTick((n) => n + 1);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Load trimmed brand logo for thumbnail corner emblem
  useEffect(() => {
    if (!project.brandLogoUrl) {
      logoImgRef.current = null;
      setAssetTick((n) => n + 1);
      return;
    }
    let mounted = true;
    void loadTrimmedLogo(project.brandLogoUrl).then((res) => {
      if (!mounted) return;
      logoImgRef.current = res.img;
      setAssetTick((n) => n + 1);
    });
    return () => {
      mounted = false;
    };
  }, [project.brandLogoUrl]);

  // Load active AI illustration artwork (supports both Gemini AI SVG data URLs & local HD images)
  useEffect(() => {
    const src = activeThumbnail?.backgroundUrl || '';
    if (!src) {
      bgImgRef.current = null;
      setAssetTick((n) => n + 1);
      return;
    }
    let cancelled = false;
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      const done = () => {
        if (cancelled) return;
        bgImgRef.current = img;
        setAssetTick((n) => n + 1);
      };
      if (src.startsWith('data:image/svg') && typeof img.decode === 'function') {
        img.decode().catch(() => {}).finally(done);
      } else {
        done();
      }
    };
    img.onerror = () => {
      if (!cancelled) {
        bgImgRef.current = null;
        setAssetTick((n) => n + 1);
      }
    };
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [activeThumbnail?.backgroundUrl]);

  const formattedDate = useMemo(() => {
    const raw = project.editorialProductionDate;
    if (raw && raw.trim()) return raw.trim();
    return new Date().toLocaleDateString(project.language === 'en' ? 'en-US' : 'id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }, [project.editorialProductionDate, project.language]);

  // Paint live thumbnail preview canvas whenever cover config or images update
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeThumbnail) return;
    const isVert = coverAspect === '9:16';
    const previewW = isVert ? 540 : 960;
    const previewH = isVert ? 960 : 540;
    if (canvas.width !== previewW || canvas.height !== previewH) {
      canvas.width = previewW;
      canvas.height = previewH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderThumbnailCanvas(ctx, {
      width: previewW,
      height: previewH,
      variant: activeThumbnail,
      bgImage: bgImgRef.current,
      logoImage: logoImgRef.current,
      showBrandLogo: project.showBrandLogo ?? true,
      channelLabel: project.editorialChannelLabel || 'YOUTUBE CHANNEL RUANG KISAH KITA',
      dateLabel: formattedDate,
    });
  }, [
    activeThumbnail,
    coverAspect,
    assetTick,
    project.showBrandLogo,
    project.editorialChannelLabel,
    formattedDate,
  ]);

  const updateActiveThumbnail = (patch: Partial<VideoThumbnailVariant>) => {
    onUpdateProject((prev) => {
      const current = prev.thumbnail || activeThumbnail;
      const updated: VideoThumbnailVariant = { ...current, ...patch };
      const nextVariants = (prev.thumbnailVariants && prev.thumbnailVariants.length > 0
        ? prev.thumbnailVariants
        : variants
      ).map((v) => (v.id === updated.id ? updated : v));
      return {
        ...prev,
        thumbnail: updated,
        thumbnailVariants: nextVariants,
        updatedAt: new Date().toISOString(),
      };
    });
  };

  const handleSelectVariant = (variant: VideoThumbnailVariant) => {
    onUpdateProject((prev) => ({
      ...prev,
      thumbnail: variant,
      thumbnailVariants:
        prev.thumbnailVariants && prev.thumbnailVariants.length > 0
          ? prev.thumbnailVariants
          : variants,
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleGenerateAiCovers = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setIsGenerating(true);
    try {
      const existingBgs = Array.from(
        new Set([
          ...project.segments.map((s) => s.clipUrl).filter((u) => Boolean(u) && !u.startsWith('data:image/svg')),
          ...project.mediaPool.map((m) => m.url).filter((u) => Boolean(u) && !u.startsWith('data:image/svg')),
        ]),
      ).slice(0, 6);

      const res = await generateAiThumbnails({
        title: project.title,
        summary: project.summary,
        narration: project.segments.map((s) => s.narration).join(' ').slice(0, 480),
        category: project.category,
        language: project.language,
        aspectRatio: coverAspect,
        keyStat: project.segments.find((s) => s.keyStat)?.keyStat || '',
        customAngle: customAngle.trim(),
        existingBackgroundUrls: existingBgs,
      });

      onUpdateProject((prev) => ({
        ...prev,
        thumbnail: res.thumbnail,
        thumbnailVariants: res.variants,
        updatedAt: new Date().toISOString(),
      }));
      onToast(
        `${res.variants.length} desain Cover Portal Viral AI + Foto Real HD baru berhasil dibuat!`,
        'success',
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Gagal membuat cover AI. Coba lagi.',
        'error',
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadCover = (format: 'png' | 'jpeg') => {
    if (!activeThumbnail) return;
    const { width, height } = getThumbnailExportDimensions(coverAspect);
    const outCanvas = document.createElement('canvas');
    outCanvas.width = width;
    outCanvas.height = height;
    const ctx = outCanvas.getContext('2d');
    if (!ctx) return;

    renderThumbnailCanvas(ctx, {
      width,
      height,
      variant: activeThumbnail,
      bgImage: bgImgRef.current,
      logoImage: logoImgRef.current,
      showBrandLogo: project.showBrandLogo ?? true,
      channelLabel: project.editorialChannelLabel || 'YOUTUBE CHANNEL RUANG KISAH KITA',
      dateLabel: formattedDate,
    });

    const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
    const dataUrl = outCanvas.toDataURL(mime, format === 'jpeg' ? 0.94 : undefined);
    const slug = (project.title || 'cover-video')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 42);
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `${slug || 'cover-berita'}-cover-${coverAspect === '9:16' ? '9x16' : '16x9'}.${format === 'jpeg' ? 'jpg' : 'png'}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onToast(
      `Cover Thumbnail HD (${width}×${height} ${format.toUpperCase()}) berhasil diunduh.`,
      'success',
    );
  };

  // Deduplicated photorealistic AI photo choices (cover variants + video scenes + mediaPool + theme-matched AI bank)
  const bgChoices = useMemo(() => {
    const urls = new Map<string, string>();
    const isRealPhoto = (u?: string) => Boolean(u) && !u!.startsWith('data:image/svg');
    variants.forEach((v, idx) => {
      if (isRealPhoto(v.backgroundUrl)) urls.set(v.backgroundUrl, `Foto Real AI #${idx + 1}`);
    });
    project.segments.forEach((s, idx) => {
      if (s.clipType === 'image' && isRealPhoto(s.clipUrl) && !urls.has(s.clipUrl)) {
        urls.set(s.clipUrl, `Adegan ${idx + 1}`);
      }
    });
    project.mediaPool.forEach((m) => {
      if (m.type === 'image' && isRealPhoto(m.url) && !urls.has(m.url)) {
        urls.set(m.url, m.title.slice(0, 22));
      }
    });
    selectPhotorealisticAiPhotos({
      query: project.title,
      category: project.category,
      narration: project.summary,
      language: project.language,
      count: 6,
    }).forEach((asset) => {
      if (!urls.has(asset.url)) {
        urls.set(asset.url, asset.title.slice(0, 24));
      }
    });
    return Array.from(urls.entries()).slice(0, 8);
  }, [variants, project.segments, project.mediaPool, project.title, project.category, project.summary, project.language]);

  const exportDims = getThumbnailExportDimensions(coverAspect);

  return (
    <div className="space-y-4" data-testid="ai-thumbnail-studio">
      {/* Header + Aspect Ratio + AI Clickbait Cover Generator Form */}
      <div className="space-y-2.5 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Cover & Thumbnail Portal Viral AI
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Desain portal berita viral di layar HP lengkap dengan banner merah klik-bait, Foto Real AI HD, & stiker rasa penasaran.
            </p>
          </div>
          <div
            role="group"
            aria-label="Rasio Cover Thumbnail"
            className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-100 dark:bg-slate-950 shrink-0"
          >
            <button
              type="button"
              onClick={() => setCoverAspect('9:16')}
              className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                coverAspect === '9:16'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              9:16 Short
            </button>
            <button
              type="button"
              onClick={() => setCoverAspect('16:9')}
              className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                coverAspect === '16:9'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              16:9 YT
            </button>
          </div>
        </div>

        {/* Layout Mode Selector: Viral News Portal Phone vs Full-Bleed Poster */}
        <div
          role="group"
          aria-label="Model Desain Cover"
          className="grid grid-cols-2 gap-1.5"
        >
          <button
            type="button"
            data-testid="layout-viral-portal-btn"
            onClick={() => updateActiveThumbnail({ layoutMode: 'viral-portal' })}
            className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
              activeLayoutMode === 'viral-portal'
                ? 'border-rose-600 bg-rose-600 text-white'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-400'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Portal Berita HP</span>
          </button>
          <button
            type="button"
            data-testid="layout-cinematic-poster-btn"
            onClick={() => updateActiveThumbnail({ layoutMode: 'cinematic-poster' })}
            className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
              activeLayoutMode === 'cinematic-poster'
                ? 'border-slate-900 dark:border-white bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-400'
            }`}
          >
            <Layout className="w-3.5 h-3.5" />
            <span>Poster YouTube</span>
          </button>
        </div>

        <form onSubmit={handleGenerateAiCovers} className="flex items-center gap-2">
          <input
            type="text"
            aria-label="Arahan gaya klik-bait cover AI"
            value={customAngle}
            onChange={(e) => setCustomAngle(e.target.value)}
            placeholder="Opsional: sudut pandang 3 fakta mengejutkan, misteri, atau angka viral..."
            className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
          />
          <button
            type="submit"
            data-testid="generate-thumbnail-ai-btn"
            disabled={isGenerating}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {isGenerating ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>{isGenerating ? 'Membuat Cover AI...' : 'Generate Cover AI'}</span>
          </button>
        </form>
      </div>

      {/* Live High-Contrast Thumbnail Preview Canvas + 1-Click HD Download */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            Pratinjau Cover HD
          </span>
          <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
            {exportDims.width}×{exportDims.height} px ·{' '}
            {activeThumbnail.generatedBy === 'gemini-ai' ? 'Gemini AI' : 'AI Editorial'}
          </span>
        </div>

        <div className="rounded-xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-center p-2.5">
          <canvas
            ref={canvasRef}
            data-testid="ai-thumbnail-canvas"
            data-layout={activeLayoutMode}
            data-style={activeThumbnail.stylePreset}
            data-aspect={coverAspect}
            data-kicker={activeThumbnail.kickerBadge}
            data-headline={`${activeThumbnail.headlineLine1} ${activeThumbnail.headlineLine2}`}
            className={`rounded-md shadow-xl ${
              coverAspect === '9:16'
                ? 'w-[248px] aspect-[9/16]'
                : 'w-full aspect-video'
            }`}
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="download-thumbnail-png-btn"
            onClick={() => handleDownloadCover('png')}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-white bg-slate-900 dark:bg-slate-100 dark:text-slate-900 hover:opacity-90 transition-opacity cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Unduh Cover PNG ({exportDims.width}×{exportDims.height})</span>
          </button>
          <button
            type="button"
            data-testid="download-thumbnail-jpg-btn"
            onClick={() => handleDownloadCover('jpeg')}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>JPG YouTube</span>
          </button>
        </div>
      </div>

      {/* 3 AI Clickbait Variants Selector */}
      <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            Pilihan Konsep Cover AI ({variants.length})
          </h3>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Klik untuk ganti gaya klik-bait
          </span>
        </div>

        <div className="space-y-2">
          {variants.map((variant, idx) => {
            const selected = variant.id === activeThumbnail.id;
            const palette =
              THUMBNAIL_STYLE_PALETTES[variant.stylePreset] ||
              THUMBNAIL_STYLE_PALETTES['breaking-red'];
            return (
              <button
                key={variant.id}
                type="button"
                data-testid={`thumbnail-variant-${idx}`}
                onClick={() => handleSelectVariant(variant)}
                className={`w-full text-left p-2.5 rounded-xl border transition-colors cursor-pointer flex items-center gap-3 ${
                  selected
                    ? 'border-rose-600 bg-rose-50/50 dark:bg-rose-950/25'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600'
                }`}
              >
                <div className="relative w-24 aspect-video rounded-md overflow-hidden bg-slate-900 shrink-0 border border-slate-800">
                  {variant.backgroundUrl ? (
                    <img
                      src={variant.backgroundUrl}
                      alt={variant.headlineLine1}
                      className="w-full h-full object-cover opacity-85"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-500">
                      <ImageIcon className="w-4 h-4" />
                    </div>
                  )}
                  <div
                    className="absolute inset-x-0 bottom-0 px-1 py-0.5 text-[8px] font-black leading-tight uppercase truncate"
                    style={{
                      background: 'linear-gradient(transparent, rgba(2,6,23,0.92))',
                      color: palette.line2Color,
                    }}
                  >
                    {variant.shockBanner || variant.headlineLine2}
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400 truncate">
                      {variant.kickerBadge} ·{' '}
                      {variant.layoutMode === 'cinematic-poster' ? 'Poster' : 'Portal HP'}
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                      {selected ? 'Dipakai' : palette.label.split(' ')[0]}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate mt-0.5">
                    {variant.headlineLine1} {variant.headlineLine2}
                  </div>
                  {variant.ctrHookAngle && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                      {variant.ctrHookAngle}
                    </p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Clickbait Copy & Style Customizer */}
      <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            Edit Judul, Banner Merah & Stiker Cover
          </h3>
        </div>

        <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Palet Warna Cover">
          {STYLE_ORDER.map((presetId) => {
            const p = THUMBNAIL_STYLE_PALETTES[presetId];
            const active = activeThumbnail.stylePreset === presetId;
            return (
              <button
                key={presetId}
                type="button"
                onClick={() => updateActiveThumbnail({ stylePreset: presetId })}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer flex items-center gap-2 ${
                  active
                    ? 'border-slate-900 dark:border-white bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0 border border-black/20"
                  style={{ backgroundColor: p.portalRed }}
                />
                <span className="truncate">{p.label}</span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label
              htmlFor="thumb-kicker"
              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
            >
              Tag Merah (Kicker)
            </label>
            <input
              id="thumb-kicker"
              type="text"
              maxLength={18}
              value={activeThumbnail.kickerBadge}
              onChange={(e) => updateActiveThumbnail({ kickerBadge: e.target.value.toUpperCase() })}
              className="w-full px-2.5 py-1.5 text-xs font-bold uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label
              htmlFor="thumb-portal"
              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
            >
              Nama Portal Berita
            </label>
            <input
              id="thumb-portal"
              type="text"
              maxLength={24}
              value={activeThumbnail.portalName || 'BERITA HARI INI'}
              onChange={(e) => updateActiveThumbnail({ portalName: e.target.value.toUpperCase() })}
              className="w-full px-2.5 py-1.5 text-xs font-bold uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5">
          <div>
            <label
              htmlFor="thumb-line1"
              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
            >
              Judul Viral Bagian 1
            </label>
            <input
              id="thumb-line1"
              type="text"
              maxLength={34}
              value={activeThumbnail.headlineLine1}
              onChange={(e) => updateActiveThumbnail({ headlineLine1: e.target.value.toUpperCase() })}
              className="w-full px-2.5 py-1.5 text-xs font-bold uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label
              htmlFor="thumb-line2"
              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
            >
              Judul Viral Bagian 2 (Gantung &ldquo;...&rdquo;)
            </label>
            <input
              id="thumb-line2"
              type="text"
              maxLength={34}
              value={activeThumbnail.headlineLine2}
              onChange={(e) => updateActiveThumbnail({ headlineLine2: e.target.value.toUpperCase() })}
              className="w-full px-2.5 py-1.5 text-xs font-bold uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label
              htmlFor="thumb-shock"
              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
            >
              Banner Merah Shock (Paling Klik-Bait)
            </label>
            <input
              id="thumb-shock"
              type="text"
              maxLength={46}
              value={activeThumbnail.shockBanner || ''}
              onChange={(e) => updateActiveThumbnail({ shockBanner: e.target.value.toUpperCase() })}
              placeholder="Misal: NOMOR 3 PALING SERING DILAKUKAN!"
              className="w-full px-2.5 py-1.5 text-xs font-bold uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label
              htmlFor="thumb-hook1"
              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
            >
              Stiker Bawah (Putih)
            </label>
            <input
              id="thumb-hook1"
              type="text"
              maxLength={20}
              value={activeThumbnail.bottomHookLine1 || 'TAPI... APA'}
              onChange={(e) =>
                updateActiveThumbnail({ bottomHookLine1: e.target.value.toUpperCase() })
              }
              className="w-full px-2.5 py-1.5 text-xs font-bold uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label
              htmlFor="thumb-hook2"
              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
            >
              Stiker Bawah (Kuning)
            </label>
            <input
              id="thumb-hook2"
              type="text"
              maxLength={20}
              value={activeThumbnail.bottomHookLine2 || 'NOMOR 3?'}
              onChange={(e) =>
                updateActiveThumbnail({ bottomHookLine2: e.target.value.toUpperCase() })
              }
              className="w-full px-2.5 py-1.5 text-xs font-bold uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="thumb-teaser"
            className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
          >
            Cuplikan Berita (Di Samping Foto Real AI)
          </label>
          <textarea
            id="thumb-teaser"
            rows={2}
            maxLength={170}
            value={activeThumbnail.teaserExcerpt || ''}
            onChange={(e) => updateActiveThumbnail({ teaserExcerpt: e.target.value })}
            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white resize-none"
          />
        </div>

        <div>
          <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
            Ikon Reaksi Banner Merah
          </span>
          <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Ikon Reaksi Cover">
            {REACTION_OPTIONS.map((opt) => {
              const active = (activeThumbnail.reactionIcon || 'shock') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateActiveThumbnail({ reactionIcon: opt.id })}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'border-rose-600 bg-rose-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Quick Photorealistic AI Documentary Photo Picker + Manual Cover Photo Upload */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              Foto Latar Cover ({bgChoices.length})
            </span>
            <div>
              <input
                ref={coverUploadRef}
                data-testid="upload-cover-photo-input"
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  if (classifyUploadedMediaFile(file.name, file.type) !== 'image') {
                    onToast('Unggah file foto (.jpg, .png, .webp) untuk Cover AI.', 'error');
                    return;
                  }
                  const blobUrl = URL.createObjectURL(file);
                  const localClip = buildLocalMediaClipAsset({
                    fileName: file.name,
                    kind: 'image',
                    blobUrl,
                  });
                  updateActiveThumbnail({ backgroundUrl: blobUrl });
                  onUpdateProject((prev) => ({
                    ...prev,
                    mediaPool: [localClip, ...prev.mediaPool].slice(0, 28),
                    updatedAt: new Date().toISOString(),
                  }));
                  onToast(`Foto Cover "${file.name}" berhasil dipasang.`, 'success');
                }}
                className="hidden"
              />
              <button
                type="button"
                data-testid="upload-cover-photo-btn"
                onClick={() => coverUploadRef.current?.click()}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3 h-3" />
                <span>Unggah Foto Cover</span>
              </button>
            </div>
          </div>
          {bgChoices.length > 0 && (
            <div className="grid grid-cols-4 gap-1.5">
              {bgChoices.map(([url, label], i) => {
                const active = activeThumbnail.backgroundUrl === url;
                return (
                  <button
                    key={`${url.slice(0, 32)}-${i}`}
                    type="button"
                    aria-label={`Pakai foto real ${label}`}
                    onClick={() => updateActiveThumbnail({ backgroundUrl: url })}
                    className={`relative aspect-video rounded-md overflow-hidden border-2 transition-all cursor-pointer ${
                      active
                        ? 'border-rose-600 ring-1 ring-rose-500'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-400'
                    }`}
                  >
                    <img src={url} alt={label} className="w-full h-full object-cover" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
