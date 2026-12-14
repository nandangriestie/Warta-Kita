/**
 * Remotion Narration-Aligned Procedural Broadcast Illustration Engine
 *
 * Whenever a news scene has no accurately matched free-license photo/video
 * (or when the producer chooses Remotion Animated Illustration mode), this module
 * derives a narrative illustration spec directly from the scene's spoken narration
 * and renders a 30fps Remotion-animated editorial explainer scene identically in
 * BOTH the live video preview stage AND the exported .webm video.
 */

import type { RemotionIllustrationMotif, RemotionIllustrationSpec } from '../types';
import {
  detectNewsVisualTheme,
  easeOutCubic,
  getRemotionThemePalette,
  interpolate,
  springValue,
} from './remotionMotion';

const NARRATION_STOP_WORDS = new Set([
  'yang', 'dan', 'atau', 'dari', 'untuk', 'dengan', 'pada', 'dalam', 'oleh', 'akan', 'telah',
  'sudah', 'masih', 'saat', 'kini', 'juga', 'agar', 'bisa', 'dapat', 'karena', 'bahwa', 'para',
  'tidak', 'belum', 'lebih', 'sangat', 'sebagai', 'antara', 'menuju', 'sejumlah', 'secara',
  'menjadi', 'melalui', 'hingga', 'sementara', 'sebelumnya', 'kembali', 'tersebut', 'mereka',
  'the', 'and', 'for', 'with', 'from', 'into', 'over', 'this', 'that', 'will', 'have', 'been',
  'are', 'was', 'were', 'their', 'about', 'after', 'while', 'amid', 'says', 'said', 'today',
]);

/**
 * Extracts a concise numeric/unit metric from narration when no explicit keyStat is present.
 */
function extractMetricFromNarration(narration: string): string {
  const patterns = [
    /Rp\s?[\d.,]+(?:\s?(?:juta|miliar|triliun|ribu))?/i,
    /US?\$[\d.,]+(?:\s?(?:million|billion|trillion|M|B))?/i,
    /\b\d+(?:[.,]\d+)?(?:\s?%|\s?(?:persen|GW|MW|kW|km|juta|miliar|triliun|ribu|tahun)\b)/i,
    /\b20[2-3]\d\b/,
  ];
  for (const re of patterns) {
    const m = narration.match(re);
    if (m?.[0]) return m[0].trim().toUpperCase().slice(0, 22);
  }
  return '';
}

/**
 * Extracts 2-3 short, readable visual concept pills directly from a scene's narration
 * so the Remotion illustration visually mirrors the exact facts being spoken.
 */
function extractBulletsFromNarration(narration: string, headline: string): string[] {
  const clean = narration.replace(/[""'()]/g, '').trim();
  const clauses = clean
    .split(/[,.;:]+/)
    .map((c) => c.trim())
    .filter((c) => c.length >= 8);

  const pills: string[] = [];
  for (const clause of clauses) {
    const words = clause
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !NARRATION_STOP_WORDS.has(w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')));
    if (words.length >= 2) {
      const phrase = words
        .slice(0, 3)
        .join(' ')
        .replace(/[^\p{L}\p{N}\s%.,+-]/gu, '')
        .trim();
      if (phrase.length >= 5 && !pills.some((p) => p.toLowerCase() === phrase.toLowerCase())) {
        pills.push(phrase.length <= 28 ? phrase : phrase.split(/\s+/).slice(0, 2).join(' '));
      }
    }
    if (pills.length >= 3) break;
  }

  if (pills.length < 2 && headline.trim()) {
    const fallbackWords = headline
      .replace(/BREAKING\s*·?/i, '')
      .trim()
      .split(/\s+/)
      .filter((w) => w.length >= 3)
      .slice(0, 3)
      .join(' ');
    if (fallbackWords) {
      pills.push(
        fallbackWords.length <= 28 ? fallbackWords : fallbackWords.split(/\s+/).slice(0, 2).join(' '),
      );
    }
  }

  return pills.slice(0, 3);
}

function fitLabelToWidth(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  const trimmed = text.trim();
  if (ctx.measureText(trimmed).width <= maxW) return trimmed;
  const words = trimmed.split(/\s+/);
  let out = '';
  for (const w of words) {
    const candidate = out ? `${out} ${w}` : w;
    if (ctx.measureText(`${candidate}…`).width <= maxW) {
      out = candidate;
    } else {
      break;
    }
  }
  if (out) return `${out}…`;
  let cut = trimmed;
  while (cut.length > 4 && ctx.measureText(`${cut}…`).width > maxW) {
    cut = cut.slice(0, -1);
  }
  return `${cut}…`;
}

/**
 * Deterministically builds a narration-aligned Remotion illustration specification.
 */
export function buildNarrationIllustrationSpec(input: {
  category?: string;
  headline?: string;
  narration: string;
  keyStat?: string;
  bulletPoints?: string[];
  trendDirection?: 'up' | 'down' | 'neutral';
}): RemotionIllustrationSpec {
  const hay = `${input.headline || ''} ${input.narration || ''} ${input.keyStat || ''}`.toLowerCase();

  // Detect directional movement from narration wording
  const downRe =
    /\b(turun|anjlok|melemah|jatuh|merosot|deflasi|susut|tertekan|koreksi|drop|fall|falls|decline|slump|plunge|cut)\b/i;
  const upRe =
    /\b(naik|menguat|melonjak|meningkat|rekor|tumbuh|ekspansi|percepat|tertinggi|surge|rise|rises|gain|growth|record|boost|accelerate)\b/i;

  const detectedTrend: 'up' | 'down' | 'neutral' =
    input.trendDirection && ['up', 'down', 'neutral'].includes(input.trendDirection)
      ? input.trendDirection
      : downRe.test(hay) && !upRe.test(hay)
        ? 'down'
        : upRe.test(hay)
          ? 'up'
          : 'neutral';

  // Pick the most faithful visual illustration motif for THIS exact scene's narration
  let motif: RemotionIllustrationMotif = 'breaking-timeline';
  if (
    /\b(emas|antam|saham|ihsg|rupiah|dolar|harga|inflasi|bunga|bank|fomc|pasar|ekonomi|pajak|subsidi|tarif|buyback|gold|bullion|stock|market|price|rate|economy|gdp|inflation)\b/i.test(
      hay,
    )
  ) {
    motif = detectedTrend === 'down' ? 'chart-down' : 'chart-up';
  } else if (
    /\b(surya|plts|energi|listrik|waduk|panel|hijau|karbon|baterai|ev|kendaraan listrik|iklim|solar|renewable|grid|power|energy|climate|battery)\b/i.test(
      hay,
    )
  ) {
    motif = 'energy-grid';
  } else if (
    /\b(ai|kecerdasan buatan|chip|semikonduktor|digital|satelit|siber|cyber|aplikasi|teknologi|algoritma|server|robot|tech|software|data|quantum)\b/i.test(
      hay,
    )
  ) {
    motif = 'ai-network';
  } else if (
    /\b(kereta|mrt|lrt|ikn|nusantara|bandara|pelabuhan|tol|jembatan|infrastruktur|pembangunan|kota|gedung|transportasi|rail|airport|bridge|city|infrastructure)\b/i.test(
      hay,
    )
  ) {
    motif = 'infrastructure';
  } else if (
    /\b(internasional|global|ktt|pbb|diplomasi|negara|asean|dunia|ekspor|impor|geopolitik|summit|world|global|diplomacy|trade|foreign)\b/i.test(
      hay,
    )
  ) {
    motif = 'globe-diplomacy';
  } else if (
    /\b(kebijakan|aturan|regulasi|pemerintah|kementerian|presiden|dpr|hukum|undang|anggaran|policy|regulation|ministry|law|government|budget)\b/i.test(
      hay,
    )
  ) {
    motif = 'policy-impact';
  }

  const cleanBullets =
    Array.isArray(input.bulletPoints) && input.bulletPoints.length > 0
      ? input.bulletPoints
          .map((b) => String(b).trim())
          .filter((b) => b.length >= 3)
          .slice(0, 3)
      : extractBulletsFromNarration(input.narration || '', input.headline || '');

  const highlightMetric =
    (input.keyStat || '').trim().slice(0, 24) || extractMetricFromNarration(input.narration || '');

  return {
    motif,
    headline: (input.headline || '').replace(/BREAKING\s*·?/i, '').trim().slice(0, 56),
    highlightMetric: highlightMetric || undefined,
    bulletPoints: cleanBullets,
    trendDirection: detectedTrend,
  };
}

export interface RemotionIllustrationFrameState {
  width: number;
  height: number;
  frame: number;
  localFrame: number;
  segProgress: number;
  category: string;
  spec: RemotionIllustrationSpec;
  isVertical: boolean;
}

/**
 * Draws a rich, broadcast-grade 30fps Remotion animated illustration onto a 2D canvas
 * whenever no matched photo/video is available (or when Remotion Illustration mode is active).
 * Positioned strictly in the visual centerpiece safe-zone so top header/logo & bottom captions stay clean.
 */
export function drawRemotionIllustrationScene(
  ctx: CanvasRenderingContext2D,
  state: RemotionIllustrationFrameState,
): void {
  const { width: W, height: H, frame, localFrame, segProgress, category, spec, isVertical } = state;
  if (W <= 0 || H <= 0) return;

  const theme = detectNewsVisualTheme({
    category,
    headline: spec.headline,
    narration: spec.bulletPoints.join(' '),
    keyStat: spec.highlightMetric,
  });
  const palette = getRemotionThemePalette(theme);
  const accent =
    spec.motif === 'chart-down'
      ? '#f43f5e'
      : spec.motif === 'chart-up'
        ? '#f59e0b'
        : palette.primary;
  const secondary = spec.motif === 'chart-down' ? '#fb923c' : palette.secondary;

  const tSec = frame / 30;
  const enter = springValue(localFrame, 30, { damping: 13, stiffness: 150 });
  const drawProg = interpolate(segProgress, [0, 0.82], [0.18, 1], easeOutCubic);

  ctx.save();

  // 1. Deep Broadcast Studio Radial Background
  const bgGrad = ctx.createRadialGradient(
    W * 0.5,
    H * 0.42,
    Math.min(W, H) * 0.06,
    W * 0.5,
    H * 0.5,
    Math.max(W, H) * 0.85,
  );
  bgGrad.addColorStop(0, '#13203b');
  bgGrad.addColorStop(0.55, '#091124');
  bgGrad.addColorStop(1, '#040711');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle ambient colored glow halo behind centerpiece
  const cx = W * 0.5;
  const cy = isVertical ? H * 0.42 : H * 0.44;
  const haloR = isVertical ? W * 0.48 : H * 0.42;
  const halo = ctx.createRadialGradient(cx, cy, 4, cx, cy, haloR);
  halo.addColorStop(0, palette.glow.replace(/0\.\d+\)/, '0.26)'));
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, H);

  // Subtle scrolling Remotion editorial grid
  const gridStep = isVertical ? 28 : 34;
  const shiftX = (frame * 0.35) % gridStep;
  const shiftY = (frame * 0.2) % gridStep;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.07)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = -gridStep + shiftX; x < W + gridStep; x += gridStep) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
  }
  for (let y = -gridStep + shiftY; y < H + gridStep; y += gridStep) {
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
  }
  ctx.stroke();

  // Safe centerpiece card geometry (avoids top logo/header & bottom captions/lower-third in both 9:16 and 16:9)
  const cardW = isVertical ? Math.round(W * 0.84) : Math.round(W * 0.72);
  const cardH = isVertical ? Math.round(H * 0.34) : Math.round(H * 0.36);
  const cardX = Math.round((W - cardW) / 2);
  const cardY = isVertical ? Math.round(H * 0.22) : Math.round(H * 0.17);

  // Frosted editorial showcase stage plate behind illustration
  ctx.save();
  ctx.globalAlpha = Math.min(1, enter);
  const scalePlate = 0.94 + Math.min(1.04, enter) * 0.06;
  ctx.translate(cx, cardY + cardH * 0.5);
  ctx.scale(scalePlate, scalePlate);
  ctx.translate(-cx, -(cardY + cardH * 0.5));

  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // 2. Motif-Specific Animated Procedural Illustration inside the Centerpiece Plate
  if (spec.motif === 'chart-up' || spec.motif === 'chart-down') {
    const isDown = spec.motif === 'chart-down';
    const padX = 24;
    const padTop = 36;
    const padBot = 26;
    const plotW = cardW - padX * 2;
    const plotH = cardH - padTop - padBot;
    const ox = cardX + padX;
    const oy = cardY + padTop;

    // Horizontal reference grid lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 3; i++) {
      const y = oy + (plotH * i) / 3;
      ctx.beginPath();
      ctx.moveTo(ox, y);
      ctx.lineTo(ox + plotW, y);
      ctx.stroke();
    }

    const totalPts = 14;
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < totalPts; i++) {
      const ratio = i / (totalPts - 1);
      if (ratio > drawProg) break;
      const baseCurve = isDown
        ? 0.82 - ratio * 0.58 + Math.sin(i * 1.15) * 0.09
        : 0.2 + ratio * 0.62 + Math.sin(i * 1.15) * 0.08;
      const normY = Math.max(0.08, Math.min(0.92, baseCurve));
      const px = ox + ratio * plotW;
      const py = oy + plotH * (1 - normY);
      pts.push([px, py]);

      // Animated candlestick volume bars
      const barH = Math.max(8, (oy + plotH - py) * 0.34);
      ctx.fillStyle = isDown ? 'rgba(244, 63, 94, 0.28)' : 'rgba(245, 158, 11, 0.28)';
      ctx.fillRect(px - 4, oy + plotH - barH, 8, barH);
    }

    if (pts.length >= 2) {
      // Shaded area fill under line
      const areaGrad = ctx.createLinearGradient(0, oy, 0, oy + plotH);
      areaGrad.addColorStop(0, isDown ? 'rgba(244, 63, 94, 0.34)' : 'rgba(245, 158, 11, 0.34)');
      areaGrad.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.beginPath();
      ctx.moveTo(pts[0][0], oy + plotH);
      for (const [px, py] of pts) ctx.lineTo(px, py);
      ctx.lineTo(pts[pts.length - 1][0], oy + plotH);
      ctx.closePath();
      ctx.fillStyle = areaGrad;
      ctx.fill();

      // Main glowing trend line
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3.2;
      ctx.stroke();

      // Animated pulsing tip
      const [lx, ly] = pts[pts.length - 1];
      ctx.beginPath();
      ctx.arc(lx, ly, 7 + Math.sin(tSec * 6) * 2, 0, Math.PI * 2);
      ctx.fillStyle = isDown ? 'rgba(244, 63, 94, 0.35)' : 'rgba(251, 191, 36, 0.38)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(lx, ly, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }

    // Bold metric callout inside chart header
    if (spec.highlightMetric) {
      ctx.fillStyle = '#ffffff';
      ctx.font = isVertical ? '800 18px sans-serif' : '800 22px sans-serif';
      ctx.fillText(spec.highlightMetric, ox, cardY + 26);
    }
  } else if (spec.motif === 'energy-grid') {
    const midX = cardX + cardW * 0.5;
    const midY = cardY + cardH * 0.52;
    const sunR = isVertical ? 26 : 30;

    // Rotating clean-energy sun / turbine halo
    ctx.save();
    ctx.translate(midX, midY - 14);
    ctx.rotate(tSec * 0.55);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([10, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, sunR + 14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    ctx.beginPath();
    ctx.arc(midX, midY - 14, sunR, 0, Math.PI * 2);
    const sunGrad = ctx.createRadialGradient(midX, midY - 14, 2, midX, midY - 14, sunR);
    sunGrad.addColorStop(0, '#a7f3d0');
    sunGrad.addColorStop(0.6, accent);
    sunGrad.addColorStop(1, secondary);
    ctx.fillStyle = sunGrad;
    ctx.fill();

    // Stylized isometric solar panels below with pulsing power wave
    const panelCols = 5;
    const panelW = Math.min(44, (cardW - 60) / panelCols);
    const startPx = midX - (panelCols * panelW) / 2;
    const baseY = cardY + cardH - 36;
    for (let i = 0; i < panelCols; i++) {
      const pSpring = springValue(localFrame, 30, { delayFrames: i * 3, damping: 13, stiffness: 180 });
      const px = startPx + i * panelW + 3;
      const ph = 24 * Math.min(1, pSpring);
      ctx.fillStyle = 'rgba(6, 182, 212, 0.35)';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(px, baseY - ph, panelW - 6, ph, 4);
      ctx.fill();
      ctx.stroke();
    }

    // Animated electricity sine wave across panels
    ctx.beginPath();
    for (let x = 20; x <= cardW - 20; x += 5) {
      const y = baseY + 14 + Math.sin(x * 0.08 - tSec * 5) * 5;
      if (x === 20) ctx.moveTo(cardX + x, y);
      else ctx.lineTo(cardX + x, y);
    }
    ctx.strokeStyle = secondary;
    ctx.lineWidth = 2.2;
    ctx.stroke();
  } else if (spec.motif === 'ai-network') {
    const midX = cardX + cardW * 0.5;
    const midY = cardY + cardH * 0.5;
    const radiusX = cardW * 0.34;
    const radiusY = cardH * 0.32;

    // 6 orbiting neural nodes connected to central AI core
    const nodes: Array<[number, number]> = [];
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2 + tSec * 0.3;
      const nx = midX + Math.cos(angle) * radiusX;
      const ny = midY + Math.sin(angle) * radiusY;
      nodes.push([nx, ny]);

      // Circuit line to core
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(midX, midY);
      ctx.lineTo(nx, ny);
      ctx.stroke();

      // Traveling glowing data packet along each line
      const pktT = (tSec * 0.9 + i * 0.17) % 1;
      const px = midX + (nx - midX) * pktT;
      const py = midY + (ny - midY) * pktT;
      ctx.beginPath();
      ctx.arc(px, py, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#e0f2fe';
      ctx.fill();
    }

    for (const [nx, ny] of nodes) {
      ctx.beginPath();
      ctx.arc(nx, ny, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }

    // Central glowing processor diamond/core
    const corePulse = 22 + Math.sin(tSec * 4) * 2.5;
    ctx.beginPath();
    ctx.arc(midX, midY, corePulse, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.fillStyle = '#020617';
    ctx.font = '900 13px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('AI', midX, midY);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  } else if (spec.motif === 'globe-diplomacy') {
    const midX = cardX + cardW * 0.5;
    const midY = cardY + cardH * 0.5;
    const r = Math.min(cardW, cardH) * 0.34;

    ctx.strokeStyle = 'rgba(226, 232, 240, 0.32)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(midX, midY, r, 0, Math.PI * 2);
    ctx.stroke();

    // Animated rotating meridians
    for (let m = 0; m < 3; m++) {
      const phase = ((tSec * 0.55 + m / 3) % 1) * Math.PI;
      const rx = Math.max(3, Math.abs(Math.cos(phase)) * r);
      ctx.strokeStyle = m === 0 ? accent : 'rgba(244, 63, 94, 0.38)';
      ctx.beginPath();
      ctx.ellipse(midX, midY, rx, r, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Latitude arcs
    for (const dy of [-r * 0.45, 0, r * 0.45]) {
      const halfW = Math.sqrt(Math.max(1, r * r - dy * dy));
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
      ctx.beginPath();
      ctx.moveTo(midX - halfW, midY + dy);
      ctx.lineTo(midX + halfW, midY + dy);
      ctx.stroke();
    }
    // Pulsing diplomatic signal hubs
    const hubs: Array<[number, number]> = [
      [midX - r * 0.42, midY - r * 0.22],
      [midX + r * 0.38, midY + r * 0.14],
      [midX + r * 0.08, midY - r * 0.45],
    ];
    for (let i = 0; i < hubs.length; i++) {
      const [hx, hy] = hubs[i];
      ctx.beginPath();
      ctx.arc(hx, hy, 4 + Math.sin(tSec * 5 + i) * 1.5, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
    }
  } else if (spec.motif === 'infrastructure') {
    const baseY = cardY + cardH - 28;
    const buildings = [0.42, 0.68, 0.54, 0.85, 0.62, 0.74, 0.48];
    const slotW = (cardW - 48) / buildings.length;
    buildings.forEach((hRatio, idx) => {
      const bSpring = springValue(localFrame, 30, { delayFrames: idx * 3, damping: 14, stiffness: 170 });
      const bh = (cardH - 72) * hRatio * Math.min(1, bSpring);
      const bx = cardX + 24 + idx * slotW + 3;
      const bw = slotW - 6;
      ctx.fillStyle = idx === 3 ? accent : 'rgba(56, 189, 248, 0.28)';
      ctx.beginPath();
      ctx.roundRect(bx, baseY - bh, bw, bh, [4, 4, 0, 0]);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      ctx.stroke();
    });

    // Sweeping transit light streak along horizon
    const streakX = cardX + 20 + ((tSec * 140) % Math.max(40, cardW - 40));
    const streakGrad = ctx.createLinearGradient(streakX - 40, baseY, streakX + 18, baseY);
    streakGrad.addColorStop(0, 'rgba(251, 191, 36, 0)');
    streakGrad.addColorStop(1, '#fbbf24');
    ctx.strokeStyle = streakGrad;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(Math.max(cardX + 16, streakX - 40), baseY + 6);
    ctx.lineTo(Math.min(cardX + cardW - 16, streakX + 18), baseY + 6);
    ctx.stroke();
  } else {
    // Policy-impact & Breaking-timeline: animated concentric broadcast rings + timeline rail
    const midX = cardX + cardW * 0.5;
    const midY = cardY + cardH * 0.48;
    for (let rIdx = 0; rIdx < 3; rIdx++) {
      const pulseR = 24 + rIdx * 22 + ((tSec * 24) % 22);
      const alpha = Math.max(0.06, 0.42 - pulseR / 150);
      ctx.strokeStyle = accent;
      ctx.globalAlpha = alpha * Math.min(1, enter);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(midX, midY, pulseR, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = Math.min(1, enter);
    if (spec.highlightMetric) {
      ctx.fillStyle = '#ffffff';
      ctx.font = isVertical ? '800 22px sans-serif' : '800 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(spec.highlightMetric, midX, midY);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    }
  }
  ctx.restore();

  // 3. Narration-Synced Visual Story Concept Pills (highlight sequentially with segProgress!)
  if (spec.bulletPoints.length > 0) {
    const pillsY = cardY + cardH + (isVertical ? 16 : 10);
    const activePillIdx = Math.min(
      spec.bulletPoints.length - 1,
      Math.floor(segProgress * spec.bulletPoints.length),
    );

    if (isVertical) {
      // Vertical clean stacked animated concept cards below centerpiece
      spec.bulletPoints.forEach((point, idx) => {
        const pEnter = springValue(localFrame, 30, {
          delayFrames: 6 + idx * 9,
          damping: 14,
          stiffness: 185,
        });
        if (pEnter <= 0.02) return;
        const isCurrent = idx === activePillIdx;
        const rowH = 30;
        const rowY = pillsY + idx * (rowH + 8) + (1 - pEnter) * 14;
        ctx.save();
        ctx.globalAlpha = Math.min(1, pEnter);
        ctx.fillStyle = isCurrent ? 'rgba(15, 23, 42, 0.92)' : 'rgba(15, 23, 42, 0.68)';
        ctx.beginPath();
        ctx.roundRect(cardX, rowY, cardW, rowH, 8);
        ctx.fill();
        ctx.strokeStyle = isCurrent ? accent : 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = isCurrent ? 1.8 : 1;
        ctx.stroke();

        // Active glowing indicator dot
        ctx.beginPath();
        ctx.arc(cardX + 14, rowY + rowH / 2, isCurrent ? 4.5 : 3.2, 0, Math.PI * 2);
        ctx.fillStyle = isCurrent ? accent : 'rgba(148, 163, 184, 0.6)';
        ctx.fill();

        ctx.fillStyle = isCurrent ? '#ffffff' : '#cbd5e1';
        ctx.font = isCurrent ? '700 12px sans-serif' : '600 11px sans-serif';
        ctx.textBaseline = 'middle';
        const fitted = fitLabelToWidth(ctx, point, cardW - 38);
        ctx.fillText(fitted, cardX + 26, rowY + rowH / 2);
        ctx.restore();
      });
    } else {
      // Widescreen 16:9 horizontal row of animated concept pills cleanly above caption box
      const gap = 10;
      const count = spec.bulletPoints.length;
      const pillW = Math.floor((cardW - gap * (count - 1)) / count);
      const pillH = 28;
      spec.bulletPoints.forEach((point, idx) => {
        const pEnter = springValue(localFrame, 30, {
          delayFrames: 5 + idx * 8,
          damping: 14,
          stiffness: 185,
        });
        if (pEnter <= 0.02) return;
        const isCurrent = idx === activePillIdx;
        const px = cardX + idx * (pillW + gap);
        const py = pillsY + (1 - pEnter) * 10;
        ctx.save();
        ctx.globalAlpha = Math.min(1, pEnter);
        ctx.fillStyle = isCurrent ? 'rgba(15, 23, 42, 0.92)' : 'rgba(15, 23, 42, 0.68)';
        ctx.beginPath();
        ctx.roundRect(px, py, pillW, pillH, 8);
        ctx.fill();
        ctx.strokeStyle = isCurrent ? accent : 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = isCurrent ? 1.8 : 1;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(px + 13, py + pillH / 2, isCurrent ? 4 : 3, 0, Math.PI * 2);
        ctx.fillStyle = isCurrent ? accent : 'rgba(148, 163, 184, 0.6)';
        ctx.fill();

        ctx.fillStyle = isCurrent ? '#ffffff' : '#cbd5e1';
        ctx.font = isCurrent ? '700 11.5px sans-serif' : '600 11px sans-serif';
        ctx.textBaseline = 'middle';
        const fitted = fitLabelToWidth(ctx, point, pillW - 34);
        ctx.fillText(fitted, px + 24, py + pillH / 2);
        ctx.restore();
      });
    }
  }

  ctx.restore();
}
