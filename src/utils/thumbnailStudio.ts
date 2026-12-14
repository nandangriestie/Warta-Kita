import type {
  AspectRatio,
  LanguageCode,
  ThumbnailLayoutMode,
  ThumbnailReactionIcon,
  ThumbnailStylePreset,
  VideoThumbnailVariant,
} from '../types';

export interface ThumbnailPalette {
  id: ThumbnailStylePreset;
  label: string;
  description: string;
  badgeBg: string;
  badgeText: string;
  line1Color: string;
  line2Color: string;
  accentGlow: string;
  borderAccent: string;
  scrimTint: string;
  portalHeaderBg: string;
  portalBrandAccent: string;
  portalRed: string;
}

export const THUMBNAIL_STYLE_PALETTES: Record<ThumbnailStylePreset, ThumbnailPalette> = {
  'breaking-red': {
    id: 'breaking-red',
    label: 'Portal Viral Merah',
    description: 'Gaya portal berita viral merah-hitam-kuning paling tinggi kliknya',
    badgeBg: '#c81e1e',
    badgeText: '#ffffff',
    line1Color: '#ffffff',
    line2Color: '#facc15',
    accentGlow: 'rgba(225, 29, 72, 0.45)',
    borderAccent: '#facc15',
    scrimTint: 'rgba(14, 6, 8, 0.88)',
    portalHeaderBg: '#0c1a2e',
    portalBrandAccent: '#f59e0b',
    portalRed: '#c81e1e',
  },
  'viral-yellow': {
    id: 'viral-yellow',
    label: 'Viral Kuning YouTube',
    description: 'Kontras tinggi merah-kuning menyala khas berita trending',
    badgeBg: '#dc2626',
    badgeText: '#ffffff',
    line1Color: '#ffffff',
    line2Color: '#facc15',
    accentGlow: 'rgba(250, 204, 21, 0.42)',
    borderAccent: '#facc15',
    scrimTint: 'rgba(4, 7, 16, 0.86)',
    portalHeaderBg: '#0f172a',
    portalBrandAccent: '#facc15',
    portalRed: '#dc2626',
  },
  'electric-cyan': {
    id: 'electric-cyan',
    label: 'Investigasi Siber Cyan',
    description: 'Nuansa tajam modern untuk teknologi, energi, & geopolitik',
    badgeBg: '#0284c7',
    badgeText: '#ffffff',
    line1Color: '#ffffff',
    line2Color: '#38bdf8',
    accentGlow: 'rgba(56, 189, 248, 0.42)',
    borderAccent: '#38bdf8',
    scrimTint: 'rgba(3, 10, 22, 0.86)',
    portalHeaderBg: '#082032',
    portalBrandAccent: '#38bdf8',
    portalRed: '#0369a1',
  },
  'gold-prestige': {
    id: 'gold-prestige',
    label: 'Eksklusif Emas',
    description: 'Estetika ekonomi, finansial, dan investigasi premium',
    badgeBg: '#b91c1c',
    badgeText: '#ffffff',
    line1Color: '#fffbeb',
    line2Color: '#fbbf24',
    accentGlow: 'rgba(245, 158, 11, 0.44)',
    borderAccent: '#f59e0b',
    scrimTint: 'rgba(9, 8, 5, 0.88)',
    portalHeaderBg: '#111827',
    portalBrandAccent: '#fbbf24',
    portalRed: '#b91c1c',
  },
};

export function getThumbnailExportDimensions(aspectRatio: AspectRatio): {
  width: number;
  height: number;
} {
  return aspectRatio === '9:16'
    ? { width: 1080, height: 1920 }
    : { width: 1280, height: 720 };
}

/**
 * Normalizes and trims AI-generated clickbait cover text so lines stay giant,
 * punchy, and never clip or overflow on YouTube/Shorts mobile feeds.
 */
export function normalizeThumbnailCopy(input: {
  kickerBadge?: string;
  headlineLine1?: string;
  headlineLine2?: string;
  shockBanner?: string;
  teaserExcerpt?: string;
  bottomHookLine1?: string;
  bottomHookLine2?: string;
  ctaLabel?: string;
  portalName?: string;
  statCallout?: string;
  fallbackTitle: string;
  fallbackSummary?: string;
  language?: LanguageCode;
}): {
  portalName: string;
  kickerBadge: string;
  headlineLine1: string;
  headlineLine2: string;
  shockBanner: string;
  teaserExcerpt: string;
  bottomHookLine1: string;
  bottomHookLine2: string;
  ctaLabel: string;
  statCallout: string;
} {
  const isEn = input.language === 'en';
  const cleanTitleWords = (input.fallbackTitle || '')
    .replace(/[^\p{L}\p{N}\s%-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);

  const defaultLine1 =
    cleanTitleWords.slice(0, 4).join(' ').toUpperCase() ||
    (isEn ? '3 SHOCKING FACTS ABOUT' : '3 FAKTA MENGEJUTKAN');
  const defaultLine2 =
    cleanTitleWords.slice(4, 8).join(' ').toUpperCase() ||
    (isEn ? 'THIS VIRAL STORY...' : 'YANG BIKIN GEGER...');

  const clampWords = (
    raw: string | undefined,
    maxWords: number,
    maxChars: number,
    fallback: string,
    upper = true,
  ) => {
    const cleaned = (raw || '')
      .replace(/[\r\n]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const formatted = upper ? cleaned.toUpperCase() : cleaned;
    if (!formatted) return fallback;
    const words = formatted.split(' ').slice(0, maxWords).join(' ');
    return words.length > maxChars ? words.slice(0, maxChars).trim() : words;
  };

  const fallbackTeaser = (input.fallbackSummary || '').trim()
    ? (input.fallbackSummary || '').trim().slice(0, 155)
    : isEn
      ? 'Most people miss what is really happening behind the headlines. Discover the surprising facts changing everything right now!'
      : 'Banyak orang belum sadar fakta penting di balik kabar ini. Ternyata ada dampak mengejutkan yang langsung terasa sekarang!';

  return {
    portalName: clampWords(
      input.portalName,
      4,
      24,
      isEn ? 'BREAKING TODAY' : 'BERITA HARI INI',
      true,
    ),
    kickerBadge: clampWords(
      input.kickerBadge,
      2,
      18,
      isEn ? 'VIRAL!' : 'VIRAL!',
      true,
    ),
    headlineLine1: clampWords(input.headlineLine1, 5, 34, defaultLine1.slice(0, 34), true),
    headlineLine2: clampWords(input.headlineLine2, 5, 34, defaultLine2.slice(0, 34), true),
    shockBanner: clampWords(
      input.shockBanner,
      7,
      46,
      isEn ? 'POINT #3 WILL SHOCK EVERYONE!' : 'NOMOR 3 PALING TAK TERDUGA!',
      true,
    ),
    teaserExcerpt: clampWords(input.teaserExcerpt, 28, 165, fallbackTeaser, false),
    bottomHookLine1: clampWords(
      input.bottomHookLine1,
      3,
      20,
      isEn ? 'WAIT... WHAT IS' : 'TAPI... APA',
      true,
    ),
    bottomHookLine2: clampWords(
      input.bottomHookLine2,
      3,
      20,
      isEn ? 'POINT #3?' : 'FAKTA KE-3?',
      true,
    ),
    ctaLabel: clampWords(
      input.ctaLabel,
      4,
      26,
      isEn ? 'READ FULL STORY' : 'BACA SELENGKAPNYA',
      true,
    ),
    statCallout: clampWords(input.statCallout, 3, 18, '', true),
  };
}

/**
 * Generates 3 crisp theme-matched clickbait viral-portal cover variants if the LLM
 * returns fewer than 3 concepts or during offline/seed initialization.
 */
export function buildFallbackThumbnailVariants(params: {
  title: string;
  summary?: string;
  category?: string;
  language?: LanguageCode;
  keyStat?: string;
  backgroundUrl: string;
  altBackgroundUrls?: string[];
}): VideoThumbnailVariant[] {
  const isEn = params.language === 'en';
  const bgs = [
    params.backgroundUrl,
    ...(params.altBackgroundUrls || []).filter((u) => Boolean(u) && u !== params.backgroundUrl),
  ].filter(Boolean);
  const bgAt = (i: number) => bgs[i % Math.max(1, bgs.length)] || '';

  const words = (params.title || '')
    .replace(/[^\p{L}\p{N}\s%-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter((w) => w.length > 1);
  const lead = words.slice(0, 4).join(' ').toUpperCase() || (isEn ? '3 SHOCKING FACTS' : '3 FAKTA MENGEJUTKAN');
  const tail = words.slice(4, 8).join(' ').toUpperCase() || (isEn ? 'NOBODY EXPECTED...' : 'YANG JARANG DISADARI...');
  const stat = (params.keyStat || '').trim().toUpperCase().slice(0, 18);

  const presets: Array<{
    stylePreset: ThumbnailStylePreset;
    layoutMode: ThumbnailLayoutMode;
    reactionIcon: ThumbnailReactionIcon;
    kickerBadge: string;
    headlineLine1: string;
    headlineLine2: string;
    shockBanner: string;
    teaserExcerpt: string;
    bottomHookLine1: string;
    bottomHookLine2: string;
    statCallout: string;
    ctrHookAngle: string;
  }> = isEn
    ? [
        {
          stylePreset: 'breaking-red',
          layoutMode: 'viral-portal',
          reactionIcon: 'shock',
          kickerBadge: 'VIRAL!',
          headlineLine1: `3 FACTS ABOUT ${lead.slice(0, 18)}`,
          headlineLine2: `${tail.slice(0, 26)}...`,
          shockBanner: 'FACT #3 SURPRISED ALMOST EVERYONE!',
          teaserExcerpt:
            (params.summary || '').slice(0, 145) ||
            'What looks ordinary on the surface hides a massive shift that affects millions faster than expected!',
          bottomHookLine1: 'WAIT... WHAT IS',
          bottomHookLine2: 'FACT #3?',
          statCallout: stat || 'MUST WATCH',
          ctrHookAngle: 'Viral smartphone news portal with red shock banner & curiosity loop',
        },
        {
          stylePreset: 'viral-yellow',
          layoutMode: 'viral-portal',
          reactionIcon: 'mindblown',
          kickerBadge: 'EXPOSED!',
          headlineLine1: lead,
          headlineLine2: 'THE HIDDEN TRUTH BEHIND IT...',
          shockBanner: 'THE REAL NUMBERS JUST CAME OUT!',
          teaserExcerpt:
            (params.summary || '').slice(0, 145) ||
            'New data reveals why analysts and everyday viewers are suddenly talking about this story nonstop.',
          bottomHookLine1: 'WHO REALLY',
          bottomHookLine2: 'WINS BIG?',
          statCallout: stat || 'NEW DATA',
          ctrHookAngle: 'Curiosity-gap news card + dramatic mystery hook sticker',
        },
        {
          stylePreset: 'gold-prestige',
          layoutMode: 'cinematic-poster',
          reactionIcon: 'fire',
          kickerBadge: 'DEEP EXPOSE',
          headlineLine1: lead,
          headlineLine2: 'THE MASSIVE IMPACT!',
          shockBanner: 'EVERYTHING CHANGES STARTING NOW!',
          teaserExcerpt:
            (params.summary || '').slice(0, 145) ||
            'Full editorial investigation breaking down the biggest stakes and what happens next.',
          bottomHookLine1: 'ARE YOU',
          bottomHookLine2: 'READY FOR THIS?',
          statCallout: stat || 'FULL STORY',
          ctrHookAngle: 'Full-bleed cinematic YouTube documentary poster alternative',
        },
      ]
    : [
        {
          stylePreset: 'breaking-red',
          layoutMode: 'viral-portal',
          reactionIcon: 'shock',
          kickerBadge: 'VIRAL!',
          headlineLine1: `3 FAKTA ${lead.slice(0, 22)}`,
          headlineLine2: `YANG BIKIN BANYAK ORANG KAGET...`,
          shockBanner: 'FAKTA NOMOR 3 PALING TAK TERDUGA!',
          teaserExcerpt:
            (params.summary || '').slice(0, 145) ||
            'Sekilas terlihat biasa saja, padahal ada perubahan besar di baliknya yang langsung menyentuh kehidupan sehari-hari!',
          bottomHookLine1: 'TAPI... APA',
          bottomHookLine2: 'NOMOR 3?',
          statCallout: stat || 'FAKTA NYATA',
          ctrHookAngle: 'Desain portal berita HP viral + banner merah & stiker rasa penasaran',
        },
        {
          stylePreset: 'viral-yellow',
          layoutMode: 'viral-portal',
          reactionIcon: 'mindblown',
          kickerBadge: 'TERBONGKAR!',
          headlineLine1: lead,
          headlineLine2: tail.endsWith('...') ? tail : `${tail}...`,
          shockBanner: 'DAMPAKNYA LANGSUNG TERASA SEKARANG!',
          teaserExcerpt:
            (params.summary || '').slice(0, 145) ||
            'Banyak yang belum tahu sisi lain dari kabar besar ini. Data terbaru mengungkap alasan mengapa topik ini mendadak ramai!',
          bottomHookLine1: 'SIAPA YANG',
          bottomHookLine2: 'PALING UNTUNG?',
          statCallout: stat || 'DATA RESMI',
          ctrHookAngle: 'Portal breaking news dengan headline besar & pancingan klik kuat',
        },
        {
          stylePreset: 'gold-prestige',
          layoutMode: 'cinematic-poster',
          reactionIcon: 'fire',
          kickerBadge: 'GEGER HARI INI!',
          headlineLine1: lead,
          headlineLine2: 'ERA BARU RESMI DIMULAI!',
          shockBanner: 'ANGKANYA BIKIN PENGAMAT TERKEJUT!',
          teaserExcerpt:
            (params.summary || '').slice(0, 145) ||
            'Liputan mendalam tentang skala perubahan dan dampak jangka panjang yang perlu kamu ketahui sekarang.',
          bottomHookLine1: 'SEBERAPA BESAR',
          bottomHookLine2: 'DAMPAKNYA?',
          statCallout: stat || 'WAJIB TAHU',
          ctrHookAngle: 'Alternatif poster layar penuh dokumenter YouTube bernuansa emas',
        },
      ];

  return presets.map((p, idx) => {
    const normalized = normalizeThumbnailCopy({
      kickerBadge: p.kickerBadge,
      headlineLine1: p.headlineLine1,
      headlineLine2: p.headlineLine2,
      shockBanner: p.shockBanner,
      teaserExcerpt: p.teaserExcerpt,
      bottomHookLine1: p.bottomHookLine1,
      bottomHookLine2: p.bottomHookLine2,
      statCallout: p.statCallout,
      fallbackTitle: params.title,
      fallbackSummary: params.summary,
      language: params.language,
    });
    return {
      id: `thumb-var-${idx + 1}`,
      layoutMode: p.layoutMode,
      reactionIcon: p.reactionIcon,
      ...normalized,
      stylePreset: p.stylePreset,
      backgroundUrl: bgAt(idx),
      ctrHookAngle: p.ctrHookAngle,
      visualPrompt: params.title,
      generatedBy: 'ai-editorial',
    };
  });
}

export interface RenderThumbnailCanvasOptions {
  width: number;
  height: number;
  variant: VideoThumbnailVariant;
  bgImage: HTMLImageElement | null;
  logoImage: HTMLImageElement | null;
  showBrandLogo: boolean;
  channelLabel?: string;
  dateLabel?: string;
}

function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  startSize: number,
  minSize: number,
  fontWeight = 900,
): number {
  let size = startSize;
  while (size > minSize) {
    ctx.font = `${fontWeight} ${size}px "Montserrat", "Plus Jakarta Sans", sans-serif`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  }
  return size;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        current = word;
      } else {
        lines.push(word);
        current = '';
      }
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  // Add subtle ellipsis if truncated cleanly on last line
  if (lines.length === maxLines) {
    const joined = lines.join(' ');
    const original = words.join(' ');
    if (joined.length < original.length - 2 && !lines[maxLines - 1].endsWith('...')) {
      let last = lines[maxLines - 1].replace(/[.,;:!?]+$/, '');
      while (last.length > 4 && ctx.measureText(`${last}...`).width > maxWidth) {
        last = last.slice(0, -1).trim();
      }
      lines[maxLines - 1] = `${last}...`;
    }
  }
  return lines;
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  zoom = 1.04,
) {
  const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxAspect = w / Math.max(1, h);
  let drawW = w;
  let drawH = h;
  if (imgAspect > boxAspect) {
    drawH = h * zoom;
    drawW = drawH * imgAspect;
  } else {
    drawW = w * zoom;
    drawH = drawW / imgAspect;
  }
  const drawX = x + (w - drawW) / 2;
  const drawY = y + (h - drawH) / 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, drawX, drawY, drawW, drawH);
  ctx.restore();
}

/**
 * Draws glossy, Apple-style expressive vector reaction faces (😱, 🤔, 🔥, 🤯)
 * directly on Canvas 2D so they ALWAYS render razor-sharp with rich 3D shading
 * and ZERO missing-font tofu boxes on any OS or headless renderer.
 */
function drawGlossyReactionFace(
  ctx: CanvasRenderingContext2D,
  kind: ThumbnailReactionIcon,
  cx: number,
  cy: number,
  r: number,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
  ctx.shadowBlur = r * 0.35;
  ctx.shadowOffsetY = r * 0.14;

  if (kind === 'fire') {
    // Blazing multi-layered flame icon
    const outerGrad = ctx.createLinearGradient(0, -r, 0, r);
    outerGrad.addColorStop(0, '#fef08a');
    outerGrad.addColorStop(0.45, '#f97316');
    outerGrad.addColorStop(1, '#dc2626');
    ctx.fillStyle = outerGrad;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.05);
    ctx.bezierCurveTo(r * 0.55, -r * 0.5, r * 0.95, 0, r * 0.72, r * 0.65);
    ctx.bezierCurveTo(r * 0.48, r * 1.05, -r * 0.48, r * 1.05, -r * 0.74, r * 0.65);
    ctx.bezierCurveTo(-r * 0.96, 0.05, -r * 0.45, -r * 0.48, -r * 0.18, -r * 0.25);
    ctx.bezierCurveTo(-r * 0.25, -r * 0.62, -r * 0.08, -r * 0.88, 0, -r * 1.05);
    ctx.closePath();
    ctx.fill();

    ctx.shadowColor = 'transparent';
    const innerGrad = ctx.createLinearGradient(0, -r * 0.3, 0, r * 0.85);
    innerGrad.addColorStop(0, '#ffffff');
    innerGrad.addColorStop(0.4, '#fef08a');
    innerGrad.addColorStop(1, '#f59e0b');
    ctx.fillStyle = innerGrad;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.32);
    ctx.bezierCurveTo(r * 0.35, 0.05, r * 0.46, r * 0.55, 0, r * 0.82);
    ctx.bezierCurveTo(-r * 0.46, r * 0.55, -r * 0.35, 0.05, 0, -r * 0.32);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return;
  }

  // Base 3D sphere for shock / thinking / mindblown
  const faceGrad = ctx.createRadialGradient(-r * 0.28, -r * 0.32, r * 0.12, 0, 0, r);
  if (kind === 'shock') {
    // Classic 😱 blue-to-amber dramatic forehead gradient
    faceGrad.addColorStop(0, '#93c5fd');
    faceGrad.addColorStop(0.28, '#38bdf8');
    faceGrad.addColorStop(0.62, '#fbbf24');
    faceGrad.addColorStop(1, '#d97706');
  } else {
    faceGrad.addColorStop(0, '#fef08a');
    faceGrad.addColorStop(0.58, '#facc15');
    faceGrad.addColorStop(1, '#d97706');
  }

  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = 'transparent';

  // Top glossy specular highlight
  const spec = ctx.createRadialGradient(-r * 0.25, -r * 0.45, r * 0.05, -r * 0.2, -r * 0.35, r * 0.65);
  spec.addColorStop(0, 'rgba(255,255,255,0.55)');
  spec.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = spec;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.94, 0, Math.PI * 2);
  ctx.fill();

  if (kind === 'shock') {
    // Wide white terrified eyes (separate paths so no connecting line draws between eyes!)
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = Math.max(1.5, r * 0.05);
    ctx.beginPath();
    ctx.ellipse(-r * 0.33, -r * 0.18, r * 0.18, r * 0.23, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(r * 0.33, -r * 0.18, r * 0.18, r * 0.23, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Small shocked pupils
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(-r * 0.33, -r * 0.18, r * 0.07, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(r * 0.33, -r * 0.18, r * 0.07, 0, Math.PI * 2);
    ctx.fill();

    // Tall screaming mouth
    ctx.fillStyle = '#451a03';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.34, r * 0.25, r * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e11d48';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.52, r * 0.14, r * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();

    // Two hands pressed to cheeks (iconic 😱 silhouette)
    const handGrad = ctx.createLinearGradient(0, r * 0.05, 0, r * 0.95);
    handGrad.addColorStop(0, '#fde047');
    handGrad.addColorStop(1, '#ea580c');
    ctx.fillStyle = handGrad;
    ctx.strokeStyle = '#9a3412';
    ctx.lineWidth = Math.max(1.4, r * 0.05);
    // Left cheek hand
    ctx.beginPath();
    ctx.ellipse(-r * 0.72, r * 0.44, r * 0.24, r * 0.42, -0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Right cheek hand
    ctx.beginPath();
    ctx.ellipse(r * 0.72, r * 0.44, r * 0.24, r * 0.42, 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (kind === 'thinking') {
    // Classic 🤔 skeptical raised brow + sideways glance + hand on chin
    ctx.strokeStyle = '#5c2d0c';
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2, r * 0.09);
    // Left raised brow
    ctx.beginPath();
    ctx.moveTo(-r * 0.56, -r * 0.34);
    ctx.quadraticCurveTo(-r * 0.34, -r * 0.56, -r * 0.14, -r * 0.36);
    ctx.stroke();
    // Right lowered skeptical brow
    ctx.beginPath();
    ctx.moveTo(r * 0.14, -r * 0.24);
    ctx.quadraticCurveTo(r * 0.36, -r * 0.36, r * 0.56, -r * 0.22);
    ctx.stroke();

    // Eyes glancing up-left
    ctx.fillStyle = '#3b1d08';
    ctx.beginPath();
    ctx.ellipse(-r * 0.33, -r * 0.12, r * 0.11, r * 0.14, 0, 0, Math.PI * 2);
    ctx.ellipse(r * 0.31, -r * 0.08, r * 0.11, r * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
    // Tiny eye glint
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-r * 0.36, -r * 0.16, r * 0.035, 0, Math.PI * 2);
    ctx.arc(r * 0.28, -r * 0.12, r * 0.035, 0, Math.PI * 2);
    ctx.fill();

    // Thinking asymmetric smirk
    ctx.strokeStyle = '#5c2d0c';
    ctx.lineWidth = Math.max(2, r * 0.085);
    ctx.beginPath();
    ctx.moveTo(-r * 0.22, r * 0.28);
    ctx.quadraticCurveTo(0, r * 0.18, r * 0.24, r * 0.24);
    ctx.stroke();

    // Thinking hand & thumb resting under chin
    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = Math.max(1.5, r * 0.055);
    ctx.beginPath();
    ctx.roundRect(-r * 0.42, r * 0.42, r * 0.66, r * 0.44, r * 0.18);
    ctx.fill();
    ctx.stroke();
    // Index finger pointing up to chin
    ctx.beginPath();
    ctx.roundRect(-r * 0.54, r * 0.24, r * 0.22, r * 0.5, r * 0.11);
    ctx.fill();
    ctx.stroke();
  } else {
    // Mindblown 🤯 explosion cloud on top + stunned eyes & open mouth
    ctx.fillStyle = '#f97316';
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.arc(i * r * 0.24, -r * 0.85 - Math.abs(i % 2) * r * 0.12, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(0, -r * 0.82, r * 0.25, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(-r * 0.32, -r * 0.08, r * 0.12, 0, Math.PI * 2);
    ctx.arc(r * 0.32, -r * 0.08, r * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#451a03';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.34, r * 0.22, r * 0.27, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Draws the signature torn/ripped black ink-brush sticker banner
 * (matching the bottom "TAPI... APA NOMOR 3? 🤔" overlay in the reference).
 */
function drawRippedBlackSticker(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  line1: string,
  line2: string,
  accentColor: string,
  rotationRad: number,
  showArrowOnRight: boolean,
) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(rotationRad);

  const hw = w / 2;
  const hh = h / 2;

  // Ripped brush-stroke silhouette
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = Math.max(16, h * 0.18);
  ctx.shadowOffsetY = Math.max(6, h * 0.07);
  ctx.fillStyle = '#05070b';
  ctx.beginPath();
  ctx.moveTo(-hw + w * 0.03, -hh);
  // Jagged top brush edge
  const topSteps = 12;
  for (let i = 1; i <= topSteps; i++) {
    const px = -hw + (w * i) / topSteps;
    const jitter = (i % 2 === 0 ? -1 : 1) * (h * 0.032) + ((i * 7) % 5 - 2) * (h * 0.01);
    ctx.lineTo(px, -hh + jitter);
  }
  // Rough right brush edge
  ctx.lineTo(hw + w * 0.02, -hh * 0.45);
  ctx.lineTo(hw - w * 0.015, 0);
  ctx.lineTo(hw + w * 0.025, hh * 0.5);
  ctx.lineTo(hw - w * 0.02, hh);
  // Jagged bottom brush edge
  for (let i = topSteps - 1; i >= 0; i--) {
    const px = -hw + (w * i) / topSteps;
    const jitter = (i % 2 === 0 ? 1 : -1) * (h * 0.03) + ((i * 5) % 4 - 1.5) * (h * 0.01);
    ctx.lineTo(px, hh + jitter);
  }
  // Rough left brush edge
  ctx.lineTo(-hw - w * 0.02, hh * 0.45);
  ctx.lineTo(-hw + w * 0.012, -hh * 0.1);
  ctx.lineTo(-hw - w * 0.018, -hh * 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Text + glossy Thinking face inside the ripped black banner
  const iconR = Math.round(h * 0.24);
  const textAreaW = w - iconR * 2.8 - w * 0.1;
  const f1 = fitFontSize(ctx, line1, textAreaW, Math.round(h * 0.34), Math.round(h * 0.19), 900);
  const f2 = fitFontSize(ctx, line2, textAreaW, Math.round(h * 0.38), Math.round(h * 0.21), 900);

  const textCenterX = -iconR * 0.72;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.font = `900 ${f1}px "Montserrat", "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(line1, textCenterX, -hh * 0.36, textAreaW);

  ctx.font = `900 ${f2}px "Montserrat", "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = accentColor;
  ctx.fillText(line2, textCenterX, hh * 0.34, textAreaW);

  // Glossy Thinking Face (🤔) to the right of Line 2
  const l2W = Math.min(textAreaW, ctx.measureText(line2).width);
  const emojiX = Math.min(hw - iconR * 1.25, textCenterX + l2W / 2 + iconR * 1.18);
  drawGlossyReactionFace(ctx, 'thinking', emojiX, hh * 0.22, iconR);

  // Bold white curved attention arrow pointing in from right edge (matches reference!)
  if (showArrowOnRight) {
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(4, Math.round(h * 0.055));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 8;
    const ax1 = hw + w * 0.13;
    const ay1 = -hh * 0.42;
    const ax2 = hw + w * 0.015;
    const ay2 = hh * 0.06;
    ctx.beginPath();
    ctx.moveTo(ax1, ay1);
    ctx.quadraticCurveTo(hw + w * 0.09, -hh * 0.02, ax2, ay2);
    ctx.stroke();
    // Arrowhead
    const head = Math.max(10, h * 0.12);
    ctx.beginPath();
    ctx.moveTo(ax2 + head * 0.9, ay2 - head * 0.85);
    ctx.lineTo(ax2, ay2);
    ctx.lineTo(ax2 + head * 1.05, ay2 + head * 0.35);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Draws the realistic Smartphone Viral News Portal ("BERITA HARI INI")
 * faithfully modeled after the user's attached reference image.
 */
function drawSmartphoneNewsPortal(
  ctx: CanvasRenderingContext2D,
  params: {
    phoneX: number;
    phoneY: number;
    phoneW: number;
    phoneH: number;
    rotationRad: number;
    variant: VideoThumbnailVariant;
    palette: ThumbnailPalette;
    bgImage: HTMLImageElement | null;
    logoImage: HTMLImageElement | null;
    showBrandLogo: boolean;
    dateLabel: string;
    channelLabel: string;
  },
) {
  const {
    phoneX,
    phoneY,
    phoneW,
    phoneH,
    rotationRad,
    variant,
    palette,
    bgImage,
    logoImage,
    showBrandLogo,
    dateLabel,
  } = params;

  ctx.save();
  ctx.translate(phoneX + phoneW / 2, phoneY + phoneH / 2);
  ctx.rotate(rotationRad);

  const px = -phoneW / 2;
  const py = -phoneH / 2;
  const outerRadius = Math.round(phoneW * 0.092);
  const bezel = Math.max(10, Math.round(phoneW * 0.036));
  const innerRadius = Math.max(12, outerRadius - Math.round(bezel * 0.72));

  // Realistic 3D phone body shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.76)';
  ctx.shadowBlur = Math.round(phoneW * 0.09);
  ctx.shadowOffsetX = Math.round(phoneW * 0.015);
  ctx.shadowOffsetY = Math.round(phoneH * 0.025);
  const frameGrad = ctx.createLinearGradient(px, py, px + phoneW, py + phoneH);
  frameGrad.addColorStop(0, '#272c38');
  frameGrad.addColorStop(0.25, '#090b10');
  frameGrad.addColorStop(0.75, '#11141c');
  frameGrad.addColorStop(1, '#262b36');
  ctx.fillStyle = frameGrad;
  ctx.beginPath();
  ctx.roundRect(px, py, phoneW, phoneH, outerRadius);
  ctx.fill();
  ctx.restore();

  // Subtle metallic highlight rim
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = Math.max(2, Math.round(phoneW * 0.0045));
  ctx.beginPath();
  ctx.roundRect(px + 1, py + 1, phoneW - 2, phoneH - 2, outerRadius);
  ctx.stroke();

  // Hardware side buttons
  ctx.fillStyle = '#1f2430';
  ctx.fillRect(px - 4, py + phoneH * 0.18, 4, phoneH * 0.07);
  ctx.fillRect(px - 4, py + phoneH * 0.27, 4, phoneH * 0.1);
  ctx.fillRect(px + phoneW, py + phoneH * 0.24, 4, phoneH * 0.11);

  // Inner phone screen bounds
  const sx = px + bezel;
  const sy = py + bezel * 1.15;
  const sw = phoneW - bezel * 2;
  const sh = phoneH - bezel * 2.3;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(sx, sy, sw, sh, innerRadius);
  ctx.clip();

  // Warm newsprint editorial canvas background
  const paperGrad = ctx.createLinearGradient(sx, sy, sx, sy + sh);
  paperGrad.addColorStop(0, '#faf8f4');
  paperGrad.addColorStop(1, '#eee9df');
  ctx.fillStyle = paperGrad;
  ctx.fillRect(sx, sy, sw, sh);

  // 1. TOP PORTAL HEADER BAR ("BERITA HARI INI")
  const headerH = Math.round(sh * 0.1);
  ctx.fillStyle = palette.portalHeaderBg;
  ctx.fillRect(sx, sy, sw, headerH);

  // Left hamburger icon (extra left clearance when top-left brand emblem is visible)
  const iconPad = Math.round(sw * (showBrandLogo && logoImage ? 0.095 : 0.06));
  const hamW = Math.round(sw * 0.055);
  const hamY = sy + headerH * 0.5;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(2.2, Math.round(sw * 0.0055));
  ctx.lineCap = 'round';
  [-1, 0, 1].forEach((offset) => {
    const yy = hamY + offset * (headerH * 0.125);
    ctx.beginPath();
    ctx.moveTo(sx + iconPad, yy);
    ctx.lineTo(sx + iconPad + hamW, yy);
    ctx.stroke();
  });

  // Right search icon
  const sr = Math.round(headerH * 0.155);
  const scx = sx + sw - iconPad - sr * 1.2;
  const scy = hamY - sr * 0.15;
  ctx.beginPath();
  ctx.arc(scx, scy, sr, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(scx + sr * 0.72, scy + sr * 0.72);
  ctx.lineTo(scx + sr * 1.45, scy + sr * 1.45);
  ctx.stroke();

  // Centered brand title ("BERITA" white + "HARI INI" amber-gold)
  const portalRaw = (variant.portalName || 'BERITA HARI INI').trim().toUpperCase();
  const portalParts = portalRaw.split(/\s+/);
  const firstWord = portalParts[0] || 'BERITA';
  const restWords = portalParts.slice(1).join(' ') || 'HARI INI';
  const brandFontSize = Math.round(headerH * 0.42);
  ctx.font = `900 ${brandFontSize}px "Montserrat", "Plus Jakarta Sans", sans-serif`;
  const w1 = ctx.measureText(`${firstWord} `).width;
  const w2 = ctx.measureText(restWords).width;
  const totalBrandW = w1 + w2;
  const bx = sx + (sw - totalBrandW) / 2;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(firstWord, bx, hamY + 1);
  ctx.fillStyle = palette.portalBrandAccent;
  ctx.fillText(restWords, bx + w1, hamY + 1);

  // 2. CATEGORY TAB STRIP (HOME · TRENDING · NEWS · ENTERTAINMENT · SPORT)
  const navY = sy + headerH;
  const navH = Math.round(sh * 0.062);
  ctx.fillStyle = '#f8f6f2';
  ctx.fillRect(sx, navY, sw, navH);
  ctx.fillStyle = '#d6cfc4';
  ctx.fillRect(sx, navY + navH - 2, sw, 2);

  const navItems = ['HOME', 'TRENDING', 'NEWS', 'ENTERTAINMENT', 'SPORT'];
  const navFont = Math.round(sw * 0.0285);
  ctx.font = `800 ${navFont}px "Montserrat", "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  let nx = sx + sw * 0.05;
  const navStepGap = sw * 0.044;
  navItems.forEach((item, idx) => {
    const tw = ctx.measureText(item).width;
    if (nx + tw > sx + sw - sw * 0.03) return;
    ctx.fillStyle = idx === 0 ? palette.portalRed : '#1e293b';
    ctx.fillText(item, nx, navY + navH * 0.5);
    if (idx === 0) {
      ctx.fillStyle = palette.portalRed;
      ctx.fillRect(nx, navY + navH - Math.max(3, Math.round(navH * 0.09)), tw, Math.max(3, Math.round(navH * 0.09)));
    }
    nx += tw + navStepGap;
  });

  // 3. ARTICLE CONTENT BODY
  const pad = Math.round(sw * 0.056);
  const contentX = sx + pad;
  const contentW = sw - pad * 2;
  let curY = navY + navH + Math.round(sh * 0.028);

  // 3A. RED KICKER TAG ("VIRAL!")
  const kickerText = (variant.kickerBadge || 'VIRAL!').toUpperCase();
  const kickerFont = Math.round(sw * 0.056);
  ctx.font = `900 ${kickerFont}px "Montserrat", "Plus Jakarta Sans", sans-serif`;
  const kPadX = Math.round(kickerFont * 0.44);
  const kPadY = Math.round(kickerFont * 0.22);
  const kW = Math.min(contentW * 0.72, ctx.measureText(kickerText).width + kPadX * 2);
  const kH = kickerFont + kPadY * 2;
  ctx.fillStyle = palette.portalRed;
  ctx.fillRect(contentX, curY, kW, kH);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(kickerText, contentX + kPadX, curY + kH / 2 + 1, kW - kPadX * 1.5);
  curY += kH + Math.round(sh * 0.02);

  // 3B. GIANT BOLD CONDENSED BLACK HEADLINE (2–3 tight uppercase lines, never drops final word)
  const fullHeadline = `${(variant.headlineLine1 || '').trim()} ${(variant.headlineLine2 || '').trim()}`
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
  const inputHeadWords = fullHeadline.split(/\s+/).filter(Boolean);
  let headFont = Math.round(sw * 0.078);
  let headLines: string[] = [];
  while (headFont >= Math.round(sw * 0.042)) {
    ctx.font = `900 ${headFont}px "Montserrat", "Plus Jakarta Sans", sans-serif`;
    const wrapped = wrapCanvasText(ctx, fullHeadline, contentW, 3);
    headLines = wrapped;
    const fitsWidth = wrapped.every((l) => ctx.measureText(l).width <= contentW + 2);
    const wrappedWordCount = wrapped.join(' ').trim().split(/\s+/).filter(Boolean).length;
    const preservedEnding =
      fullHeadline.endsWith('...') ||
      !wrapped[wrapped.length - 1]?.endsWith('...');
    if (fitsWidth && wrappedWordCount >= inputHeadWords.length && preservedEnding) {
      break;
    }
    headFont -= 2;
  }
  ctx.font = `900 ${headFont}px "Montserrat", "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#090b10';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const headLineH = Math.round(headFont * 1.09);
  headLines.forEach((line, idx) => {
    ctx.fillText(line, contentX, curY + idx * headLineH, contentW);
  });
  curY += headLines.length * headLineH + Math.round(sh * 0.018);

  // 3C. BLAZING FULL-WIDTH RED SHOCK CALLOUT BANNER + GLOSSY VECTOR REACTION (😱)
  const shockText = (variant.shockBanner || 'NOMOR 3 PALING TAK TERDUGA!').toUpperCase();
  const shockWords = shockText.split(/\s+/).filter(Boolean);
  const shockBoxH = Math.round(sh * 0.132);
  ctx.fillStyle = palette.portalRed;
  ctx.fillRect(contentX, curY, contentW, shockBoxH);

  const reactionR = Math.round(shockBoxH * 0.35);
  const shockPadX = Math.round(sw * 0.032);
  const shockTextMaxW = contentW - shockPadX * 2 - reactionR * 2.25;
  let shockFont = Math.round(shockBoxH * 0.33);
  let shockLines: string[] = [];
  while (shockFont >= Math.round(shockBoxH * 0.17)) {
    ctx.font = `900 ${shockFont}px "Montserrat", "Plus Jakarta Sans", sans-serif`;
    const wrapped = wrapCanvasText(ctx, shockText, shockTextMaxW, 2);
    shockLines = wrapped;
    const fitsWidth = wrapped.every((l) => ctx.measureText(l).width <= shockTextMaxW + 2);
    const wrappedCount = wrapped.join(' ').trim().split(/\s+/).filter(Boolean).length;
    const noForcedEllipsis =
      shockText.endsWith('...') || !wrapped[wrapped.length - 1]?.endsWith('...');
    if (fitsWidth && wrappedCount >= shockWords.length && noForcedEllipsis) {
      break;
    }
    shockFont -= 2;
  }
  ctx.font = `900 ${shockFont}px "Montserrat", "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const shockLineGap = Math.round(shockFont * 1.15);
  const shockBlockH = (shockLines.length - 1) * shockLineGap;
  const shockStartY = curY + shockBoxH / 2 - shockBlockH / 2 + 1;
  shockLines.forEach((line, i) => {
    ctx.fillText(line, contentX + shockPadX, shockStartY + i * shockLineGap, shockTextMaxW);
  });

  // Glossy reaction face on the right edge of the red shock strip
  drawGlossyReactionFace(
    ctx,
    variant.reactionIcon || 'shock',
    contentX + contentW - shockPadX - reactionR * 0.85,
    curY + shockBoxH * 0.5,
    reactionR,
  );
  curY += shockBoxH + Math.round(sh * 0.02);

  // 3D. EDITORIAL METADATA BYLINE (Calendar Date · Person Tim Redaksi)
  const metaFont = Math.round(sw * 0.028);
  ctx.fillStyle = '#64748b';
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = Math.max(1.5, metaFont * 0.1);
  const iconSz = Math.round(metaFont * 0.95);
  // Mini calendar icon
  ctx.strokeRect(contentX, curY + 1, iconSz, iconSz * 0.92);
  ctx.fillRect(contentX, curY + 1, iconSz, iconSz * 0.3);
  ctx.font = `600 ${metaFont}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const dateText = dateLabel;
  ctx.fillText(dateText, contentX + iconSz + 7, curY);
  const dateW = ctx.measureText(dateText).width;
  // Mini author person icon
  const authorX = contentX + iconSz + dateW + Math.round(sw * 0.045);
  ctx.beginPath();
  ctx.arc(authorX + iconSz * 0.5, curY + iconSz * 0.32, iconSz * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(authorX + iconSz * 0.5, curY + iconSz * 0.96, iconSz * 0.42, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillText('Tim Redaksi', authorX + iconSz + 6, curY);
  curY += Math.round(metaFont * 1.75);

  // 3E. 2-COLUMN EDITORIAL FEATURE BLOCK (AI Illustration Left + Teaser Copy Right)
  const footerReserve = Math.round(sh * 0.195);
  const featureH = Math.max(Math.round(sh * 0.19), sy + sh - footerReserve - curY);
  const colGap = Math.round(sw * 0.036);
  const imgW = Math.round((contentW - colGap) * 0.57);
  const textColX = contentX + imgW + colGap;
  const textColW = contentW - imgW - colGap;

  // Crisp AI Illustration Frame
  ctx.save();
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(contentX, curY, imgW, featureH);
  if (bgImage && bgImage.naturalWidth > 0) {
    drawCoverImage(ctx, bgImage, contentX, curY, imgW, featureH, 1.05);
  }
  // Subtle dramatic inner contrast border
  const imgVignette = ctx.createLinearGradient(contentX, curY, contentX, curY + featureH);
  imgVignette.addColorStop(0, 'rgba(0,0,0,0.06)');
  imgVignette.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = imgVignette;
  ctx.fillRect(contentX, curY, imgW, featureH);
  ctx.strokeStyle = '#d1c9bc';
  ctx.lineWidth = Math.max(1.5, Math.round(sw * 0.003));
  ctx.strokeRect(contentX, curY, imgW, featureH);
  ctx.restore();

  // Right Column Authentic Editorial Teaser Paragraph
  const teaserFont = Math.round(sw * 0.032);
  const teaserLineH = Math.round(teaserFont * 1.34);
  const maxTeaserLines = Math.max(4, Math.floor(featureH / teaserLineH));
  ctx.font = `600 ${teaserFont}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#1e293b';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const teaserLines = wrapCanvasText(
    ctx,
    variant.teaserExcerpt ||
      'Banyak orang belum menyadari fakta besar di balik kabar ini. Ternyata dampaknya langsung terasa sekarang!',
    textColW,
    maxTeaserLines,
  );
  teaserLines.forEach((line, i) => {
    ctx.fillText(line, textColX, curY + i * teaserLineH, textColW);
  });

  curY += featureH + Math.round(sh * 0.022);

  // 3F. FULL-WIDTH DARK NAVY CTA BUTTON ("BACA SELENGKAPNYA →")
  const ctaH = Math.round(sh * 0.066);
  ctx.fillStyle = palette.portalHeaderBg;
  ctx.beginPath();
  ctx.roundRect(contentX, curY, contentW, ctaH, Math.round(ctaH * 0.1));
  ctx.fill();
  const ctaFont = Math.round(ctaH * 0.42);
  ctx.font = `800 ${ctaFont}px "Montserrat", "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const ctaText = `${(variant.ctaLabel || 'BACA SELENGKAPNYA').toUpperCase()}  →`;
  ctx.fillText(ctaText, contentX + contentW / 2, curY + ctaH / 2 + 1, contentW - 24);
  curY += ctaH + Math.round(sh * 0.02);

  // 3G. SUBTLE ITALIC EDITORIAL FOOTNOTE
  const noteFont = Math.round(sw * 0.024);
  ctx.font = `italic 500 ${noteFont}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('* Liputan & ilustrasi AI · Ruang Kisah Kita', contentX, curY, contentW);

  ctx.restore(); // end inner screen clip

  // Subtle realistic glass glare streak across upper screen
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(sx, sy, sw, sh, innerRadius);
  ctx.clip();
  const glare = ctx.createLinearGradient(sx, sy, sx + sw * 0.7, sy + sh * 0.45);
  glare.addColorStop(0, 'rgba(255,255,255,0.09)');
  glare.addColorStop(0.5, 'rgba(255,255,255,0.02)');
  glare.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glare;
  ctx.fillRect(sx, sy, sw, sh * 0.45);
  ctx.restore();

  // Top-left circular brand seal overlapping bezel (Ruang Kisah Kita — mirrors reference corner emblem!)
  if (showBrandLogo && logoImage && logoImage.naturalWidth > 0) {
    const sealR = Math.round(phoneW * 0.062);
    const sealX = px + sealR * 0.85;
    const sealY = py + sealR * 0.85;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#06090e';
    ctx.beginPath();
    ctx.arc(sealX, sealY, sealR, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = Math.max(3, Math.round(sealR * 0.12));
    ctx.strokeStyle = palette.portalRed;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(sealX, sealY, sealR * 0.86, 0, Math.PI * 2);
    ctx.clip();
    const aspect = logoImage.naturalWidth / Math.max(1, logoImage.naturalHeight);
    let lw = sealR * 1.5;
    let lh = lw / aspect;
    if (lh > sealR * 1.4) {
      lh = sealR * 1.4;
      lw = lh * aspect;
    }
    ctx.drawImage(logoImage, sealX - lw / 2, sealY - lh / 2, lw, lh);
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Renders the warm blurred ambient hand-held studio backdrop behind the smartphone.
 */
function drawWarmAmbientBackdrop(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  bgImage: HTMLImageElement | null,
  isVertical: boolean,
) {
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#2a1e17');
  bgGrad.addColorStop(0.45, '#463326');
  bgGrad.addColorStop(1, '#1d1410');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Faint softly tinted echo of the AI illustration in background depth
  if (bgImage && bgImage.naturalWidth > 0) {
    ctx.save();
    ctx.globalAlpha = 0.22;
    drawCoverImage(ctx, bgImage, 0, 0, W, H, 1.18);
    ctx.restore();
    const warmWash = ctx.createLinearGradient(0, 0, W, H);
    warmWash.addColorStop(0, 'rgba(34, 22, 16, 0.72)');
    warmWash.addColorStop(0.5, 'rgba(66, 44, 30, 0.58)');
    warmWash.addColorStop(1, 'rgba(20, 14, 11, 0.82)');
    ctx.fillStyle = warmWash;
    ctx.fillRect(0, 0, W, H);
  }

  // Soft warm ambient studio bokeh orbs
  const orbs = [
    { x: W * 0.14, y: H * 0.2, r: Math.min(W, H) * 0.34, c: 'rgba(251, 191, 36, 0.16)' },
    { x: W * 0.86, y: H * 0.28, r: Math.min(W, H) * 0.38, c: 'rgba(244, 63, 94, 0.15)' },
    { x: W * 0.5, y: H * 0.86, r: Math.min(W, H) * 0.44, c: 'rgba(217, 119, 6, 0.14)' },
  ];
  orbs.forEach((o) => {
    const g = ctx.createRadialGradient(o.x, o.y, 4, o.x, o.y, o.r);
    g.addColorStop(0, o.c);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  });

  // Subtle realistic warm finger-grip silhouettes framing the smartphone edges in vertical mode
  if (isVertical) {
    ctx.save();
    const skinGradL = ctx.createLinearGradient(0, H * 0.35, W * 0.16, H * 0.5);
    skinGradL.addColorStop(0, '#c89272');
    skinGradL.addColorStop(1, '#8c5a3e');
    ctx.fillStyle = skinGradL;
    ctx.beginPath();
    ctx.ellipse(-W * 0.02, H * 0.4, W * 0.11, H * 0.085, 0.18, 0, Math.PI * 2);
    ctx.fill();

    // Right hand fingertips gently gripping the right bezel
    const skinGradR = ctx.createLinearGradient(W * 0.86, H * 0.3, W, H * 0.72);
    skinGradR.addColorStop(0, '#be8767');
    skinGradR.addColorStop(1, '#7f5037');
    ctx.fillStyle = skinGradR;
    [0.37, 0.51, 0.65].forEach((fy, idx) => {
      ctx.beginPath();
      ctx.ellipse(W * 1.01, H * fy, W * (0.115 - idx * 0.008), H * 0.052, -0.14, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }
}

/**
 * Primary Cover Renderer #1: Viral News Portal ("BERITA HARI INI" Smartphone Design)
 * Matches the user's attached reference image closely in both 9:16 and 16:9.
 */
function renderViralPortalThumbnail(
  ctx: CanvasRenderingContext2D,
  opts: RenderThumbnailCanvasOptions,
): void {
  const { width: W, height: H, variant, bgImage, logoImage, showBrandLogo } = opts;
  const isVertical = H > W;
  const palette =
    THUMBNAIL_STYLE_PALETTES[variant.stylePreset] || THUMBNAIL_STYLE_PALETTES['breaking-red'];
  const dateLabel =
    opts.dateLabel ||
    new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  const channelLabel = opts.channelLabel || 'YOUTUBE CHANNEL RUANG KISAH KITA';

  ctx.save();
  ctx.clearRect(0, 0, W, H);
  drawWarmAmbientBackdrop(ctx, W, H, bgImage, isVertical);

  const hookL1 = (variant.bottomHookLine1 || 'TAPI... APA').toUpperCase();
  const hookL2 = (variant.bottomHookLine2 || 'NOMOR 3?').toUpperCase();

  if (isVertical) {
    // 9:16 VERTICAL — Exact match to the user's reference image!
    const phoneW = Math.round(W * 0.86);
    const phoneH = Math.round(H * 0.865);
    const phoneX = Math.round((W - phoneW) / 2);
    const phoneY = Math.round(H * 0.025);

    drawSmartphoneNewsPortal(ctx, {
      phoneX,
      phoneY,
      phoneW,
      phoneH,
      rotationRad: -0.042,
      variant,
      palette,
      bgImage,
      logoImage,
      showBrandLogo,
      dateLabel,
      channelLabel,
    });

    // Bottom Ripped-Black Brush Sticker overlapping phone's bottom bezel
    const stickerW = Math.round(W * 0.68);
    const stickerH = Math.round(H * 0.145);
    const stickerX = Math.round((W - stickerW) / 2 + W * 0.045);
    const stickerY = Math.round(H - stickerH - H * 0.028);
    drawRippedBlackSticker(
      ctx,
      stickerX,
      stickerY,
      stickerW,
      stickerH,
      hookL1,
      hookL2,
      palette.line2Color,
      -0.028,
      true,
    );
  } else {
    // 16:9 YOUTUBE WIDESCREEN — Left tilted viral news smartphone + Right dramatic AI feature & ripped hook!
    const phoneH = Math.round(H * 0.91);
    const phoneW = Math.round(phoneH * 0.565);
    const phoneX = Math.round(W * 0.042);
    const phoneY = Math.round((H - phoneH) / 2);

    // Right Spotlight Feature Panel (shows the dramatic AI editorial illustration large & crisp!)
    const rightX = phoneX + phoneW + Math.round(W * 0.04);
    const rightW = W - rightX - Math.round(W * 0.04);
    const spotY = Math.round(H * 0.065);
    const spotH = Math.round(H * 0.57);

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.62)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = '#0c1220';
    ctx.beginPath();
    ctx.roundRect(rightX, spotY, rightW, spotH, 20);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(rightX, spotY, rightW, spotH, 20);
    ctx.clip();
    if (bgImage && bgImage.naturalWidth > 0) {
      drawCoverImage(ctx, bgImage, rightX, spotY, rightW, spotH, 1.06);
    }
    const spotScrim = ctx.createLinearGradient(rightX, spotY, rightX, spotY + spotH);
    spotScrim.addColorStop(0, 'rgba(2, 6, 23, 0.15)');
    spotScrim.addColorStop(0.65, 'rgba(2, 6, 23, 0.22)');
    spotScrim.addColorStop(1, 'rgba(2, 6, 23, 0.85)');
    ctx.fillStyle = spotScrim;
    ctx.fillRect(rightX, spotY, rightW, spotH);

    // Crisp red VIRAL corner ribbon + Stat Stamp inside the right AI illustration frame
    const tagText = (variant.kickerBadge || 'VIRAL!').toUpperCase();
    const tagFont = Math.round(H * 0.04);
    ctx.font = `900 ${tagFont}px "Montserrat", "Plus Jakarta Sans", sans-serif`;
    const tagW = Math.min(rightW * 0.55, ctx.measureText(tagText).width + 32);
    const tagH = tagFont + 18;
    ctx.fillStyle = palette.portalRed;
    ctx.fillRect(rightX + 20, spotY + 20, tagW, tagH);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(tagText, rightX + 36, spotY + 20 + tagH / 2 + 1);

    if (variant.statCallout && variant.statCallout.trim()) {
      const statTxt = variant.statCallout.trim().toUpperCase();
      const sf = Math.round(H * 0.036);
      ctx.font = `900 ${sf}px "Montserrat", "Plus Jakarta Sans", sans-serif`;
      const sw = Math.min(rightW * 0.52, ctx.measureText(statTxt).width + 30);
      const sh = sf + 16;
      ctx.fillStyle = 'rgba(10, 15, 28, 0.9)';
      ctx.beginPath();
      ctx.roundRect(rightX + rightW - sw - 20, spotY + 20, sw, sh, 8);
      ctx.fill();
      ctx.strokeStyle = palette.line2Color;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = palette.line2Color;
      ctx.textAlign = 'center';
      ctx.fillText(statTxt, rightX + rightW - sw / 2 - 20, spotY + 20 + sh / 2 + 1, sw - 16);
    }

    // Bottom shock caption strip across the AI visual card
    const capTxt = (variant.shockBanner || variant.headlineLine2 || '').toUpperCase();
    const cf = fitFontSize(ctx, capTxt, rightW - 44, Math.round(H * 0.044), 20, 900);
    ctx.font = `900 ${cf}px "Montserrat", "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.shadowColor = 'rgba(0,0,0,0.88)';
    ctx.shadowBlur = 10;
    ctx.fillText(capTxt, rightX + 22, spotY + spotH - 18, rightW - 44);
    ctx.restore();

    // Accent border on right AI spotlight card
    ctx.strokeStyle = palette.borderAccent;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.roundRect(rightX, spotY, rightW, spotH, 20);
    ctx.stroke();

    // Draw the Smartphone Viral News Portal on the left (slightly overlapping spotlight depth!)
    drawSmartphoneNewsPortal(ctx, {
      phoneX,
      phoneY,
      phoneW,
      phoneH,
      rotationRad: -0.035,
      variant,
      palette,
      bgImage,
      logoImage,
      showBrandLogo,
      dateLabel,
      channelLabel,
    });

    // Bottom-Right Oversized Ripped-Black Brush Sticker ("TAPI... APA NOMOR 3? 🤔")
    const stickerW = Math.round(rightW * 0.94);
    const stickerH = Math.round(H * 0.255);
    const stickerX = rightX + Math.round((rightW - stickerW) / 2);
    const stickerY = spotY + spotH + Math.round(H * 0.045);
    drawRippedBlackSticker(
      ctx,
      stickerX,
      stickerY,
      stickerW,
      stickerH,
      hookL1,
      hookL2,
      palette.line2Color,
      -0.022,
      false,
    );
  }

  ctx.restore();
}

/**
 * Cover Renderer #2: Full-Bleed Cinematic YouTube Documentary Poster (alternative mode).
 */
function renderCinematicPosterThumbnail(
  ctx: CanvasRenderingContext2D,
  opts: RenderThumbnailCanvasOptions,
): void {
  const { width: W, height: H, variant, bgImage, logoImage, showBrandLogo } = opts;
  const isVertical = H > W;
  const palette =
    THUMBNAIL_STYLE_PALETTES[variant.stylePreset] || THUMBNAIL_STYLE_PALETTES['viral-yellow'];

  ctx.save();
  ctx.clearRect(0, 0, W, H);

  const baseGrad = ctx.createLinearGradient(0, 0, W, H);
  baseGrad.addColorStop(0, '#070b14');
  baseGrad.addColorStop(1, '#111827');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, W, H);

  if (bgImage && bgImage.naturalWidth > 0) {
    drawCoverImage(ctx, bgImage, 0, 0, W, H, 1.06);
  }

  const vignette = ctx.createRadialGradient(
    W * (isVertical ? 0.5 : 0.64),
    H * (isVertical ? 0.34 : 0.42),
    Math.min(W, H) * 0.1,
    W * 0.5,
    H * 0.5,
    Math.max(W, H) * 0.82,
  );
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0.08)');
  vignette.addColorStop(0.55, 'rgba(4, 7, 16, 0.44)');
  vignette.addColorStop(1, palette.scrimTint);
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, W, H);

  const textScrim = ctx.createLinearGradient(0, H * 0.28, 0, H);
  textScrim.addColorStop(0, 'rgba(2, 6, 23, 0)');
  textScrim.addColorStop(0.55, 'rgba(2, 6, 23, 0.65)');
  textScrim.addColorStop(1, 'rgba(2, 6, 23, 0.95)');
  ctx.fillStyle = textScrim;
  ctx.fillRect(0, 0, W, H);

  const padX = Math.round(W * (isVertical ? 0.075 : 0.055));
  const padY = Math.round(H * (isVertical ? 0.065 : 0.072));

  const borderW = Math.max(4, Math.round(Math.min(W, H) * 0.008));
  ctx.strokeStyle = palette.borderAccent;
  ctx.globalAlpha = 0.88;
  ctx.lineWidth = borderW;
  ctx.strokeRect(borderW / 2, borderW / 2, W - borderW, H - borderW);
  ctx.globalAlpha = 1;

  if (showBrandLogo && logoImage && logoImage.naturalWidth > 0) {
    const targetH = Math.round(Math.min(W, H) * (isVertical ? 0.085 : 0.115));
    const aspect = logoImage.naturalWidth / Math.max(1, logoImage.naturalHeight);
    const targetW = Math.min(Math.round(W * 0.28), Math.round(targetH * aspect));
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
    ctx.shadowBlur = 14;
    ctx.drawImage(logoImage, W - padX - targetW, padY, targetW, targetH);
    ctx.restore();
  }

  // Top-left skewed ribbon badge
  const badgeText = (variant.kickerBadge || 'VIRAL!').toUpperCase();
  const badgeFontSize = Math.round(Math.min(W, H) * (isVertical ? 0.044 : 0.052));
  ctx.font = `900 ${badgeFontSize}px "Montserrat", "Plus Jakarta Sans", sans-serif`;
  const badgePadX = Math.round(badgeFontSize * 0.7);
  const badgePadY = Math.round(badgeFontSize * 0.34);
  const badgeW = Math.min(W * 0.62, ctx.measureText(badgeText).width + badgePadX * 2);
  const badgeH = badgeFontSize + badgePadY * 2;
  const skew = Math.round(badgeH * 0.22);

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = palette.badgeBg;
  ctx.beginPath();
  ctx.moveTo(padX + skew, padY);
  ctx.lineTo(padX + badgeW + skew, padY);
  ctx.lineTo(padX + badgeW, padY + badgeH);
  ctx.lineTo(padX, padY + badgeH);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = palette.badgeText;
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, padX + badgePadX + skew * 0.35, padY + badgeH / 2 + 1, badgeW - badgePadX);
  ctx.restore();

  // Giant 2-line impact headline
  const maxHeadlineW = W - padX * 2;
  const line1 = (variant.headlineLine1 || 'FAKTA TERBARU').toUpperCase();
  const line2 = (variant.headlineLine2 || 'DAMPAK MENGEJUTKAN!').toUpperCase();
  const ideal1 = Math.round(Math.min(W, H) * (isVertical ? 0.092 : 0.128));
  const ideal2 = Math.round(Math.min(W, H) * (isVertical ? 0.1 : 0.142));
  const size1 = fitFontSize(ctx, line1, maxHeadlineW, ideal1, Math.round(ideal1 * 0.54), 900);
  const size2 = fitFontSize(ctx, line2, maxHeadlineW, ideal2, Math.round(ideal2 * 0.52), 900);
  const textX = isVertical ? W / 2 : padX;
  const bottomAnchor = H - padY - Math.round(Math.min(W, H) * (isVertical ? 0.065 : 0.068));
  const line2Y = bottomAnchor;
  const line1Y = line2Y - Math.round(size2 * 1.06);

  const drawImpactText = (text: string, x: number, y: number, fontSize: number, fill: string) => {
    ctx.save();
    ctx.font = `900 ${fontSize}px "Montserrat", "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = isVertical ? 'center' : 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
    ctx.shadowBlur = Math.round(fontSize * 0.22);
    ctx.shadowOffsetY = Math.round(fontSize * 0.08);
    ctx.lineWidth = Math.max(8, Math.round(fontSize * 0.16));
    ctx.strokeStyle = '#030712';
    ctx.strokeText(text, x, y, maxHeadlineW);
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y, maxHeadlineW);
    ctx.restore();
  };

  drawImpactText(line1, textX, line1Y, size1, palette.line1Color);
  drawImpactText(line2, textX, line2Y, size2, palette.line2Color);

  // Expressive glossy reaction badge near headline
  drawGlossyReactionFace(
    ctx,
    variant.reactionIcon || 'shock',
    W - padX - Math.round(Math.min(W, H) * 0.08),
    Math.round(H * 0.42),
    Math.round(Math.min(W, H) * 0.068),
  );

  const channelText = (opts.channelLabel || 'YOUTUBE CHANNEL RUANG KISAH KITA').toUpperCase();
  const footFont = Math.round(Math.min(W, H) * (isVertical ? 0.022 : 0.024));
  ctx.font = `700 ${footFont}px "Montserrat", "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
  ctx.textAlign = isVertical ? 'center' : 'left';
  ctx.fillText(channelText, textX, H - Math.round(padY * 0.48), maxHeadlineW);
  ctx.restore();
}

/**
 * Renders a broadcast-grade, high-CTR clickbait cover onto a 2D canvas.
 * Defaults to the Viral News Portal ("BERITA HARI INI" Smartphone Mockup) layout.
 */
export function renderThumbnailCanvas(
  ctx: CanvasRenderingContext2D,
  opts: RenderThumbnailCanvasOptions,
): void {
  const mode: ThumbnailLayoutMode = opts.variant.layoutMode || 'viral-portal';
  if (mode === 'cinematic-poster') {
    renderCinematicPosterThumbnail(ctx, opts);
    return;
  }
  renderViralPortalThumbnail(ctx, opts);
}
