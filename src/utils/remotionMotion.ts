/**
 * Remotion-style Deterministic Frame Animation & News-Matched Motion Graphics Engine
 *
 * Pure, deterministic helpers (interpolate, springValue, detectNewsVisualTheme)
 * plus a shared Canvas 2D renderer (drawRemotionMotionLayer) used identically by
 * BOTH the live Studio video stage AND the exported .webm video renderer.
 */

export type NewsVisualTheme = 'finance' | 'energy' | 'tech' | 'geopolitics' | 'breaking';

export interface RemotionThemePalette {
  theme: NewsVisualTheme;
  primary: string;
  secondary: string;
  glow: string;
  badgeLabelId: string;
  badgeLabelEn: string;
}

export interface RemotionMotionFrameState {
  width: number;
  height: number;
  frame: number;
  totalFrames: number;
  localFrame: number;
  segDurationFrames: number;
  segProgress: number;
  theme: NewsVisualTheme;
  accentColor?: string;
  isVertical: boolean;
  audioEnergy?: number;
}

/**
 * Remotion-style clamped linear interpolation between input and output ranges.
 */
export function interpolate(
  value: number,
  inputRange: [number, number],
  outputRange: [number, number],
  easing?: (t: number) => number,
): number {
  const [inMin, inMax] = inputRange;
  const [outMin, outMax] = outputRange;
  if (inMax === inMin) return outMax;
  const rawT = Math.max(0, Math.min(1, (value - inMin) / (inMax - inMin)));
  const easedT = easing ? easing(rawT) : rawT;
  return outMin + (outMax - outMin) * easedT;
}

export function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
}

export function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = Math.max(0, Math.min(1, t));
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/**
 * Deterministic under-damped spring curve (0 -> ~1.05 -> 1.0) matching Remotion's spring() feel.
 */
export function springValue(
  frame: number,
  fps = 30,
  options?: { damping?: number; stiffness?: number; delayFrames?: number },
): number {
  const delay = options?.delayFrames ?? 0;
  const local = frame - delay;
  if (local <= 0) return 0;
  const t = local / Math.max(1, fps);
  const damping = options?.damping ?? 13;
  const stiffness = options?.stiffness ?? 170;
  const omega = Math.sqrt(stiffness);
  const zeta = damping / (2 * omega);

  if (zeta >= 1) {
    const val = 1 - Math.exp(-omega * t) * (1 + omega * t);
    return Math.max(0, Math.min(1, val));
  }
  const omegaD = omega * Math.sqrt(1 - zeta * zeta);
  const decay = Math.exp(-zeta * omega * t);
  const val =
    1 - decay * (Math.cos(omegaD * t) + (zeta * omega / omegaD) * Math.sin(omegaD * t));
  return Math.max(0, Math.min(1.12, val));
}

/**
 * Classifies a news story into a tailored Remotion motion-graphics visual theme
 * based on category, headline, narration, and key stat so animations match the news content.
 */
export function detectNewsVisualTheme(input: {
  category?: string;
  headline?: string;
  narration?: string;
  keyStat?: string;
}): NewsVisualTheme {
  const storyText = `${input.headline || ''} ${input.narration || ''} ${input.keyStat || ''}`.toLowerCase();
  const catText = `${input.category || ''}`.toLowerCase();

  const rules: Array<{ theme: NewsVisualTheme; re: RegExp }> = [
    {
      theme: 'energy',
      re: /\b(energi|surya|plts|listrik|hijau|iklim|lingkungan|hutan|karbon|baterai|ev|kendaraan listrik|solar|renewable|climate|green|energy|grid|battery|wind|hydro|waduk)\b/gi,
    },
    {
      theme: 'finance',
      re: /\b(emas|antam|saham|ihsg|rupiah|dolar|bank|fomc|inflasi|bunga|ekonomi|pasar|investasi|keuangan|crypto|bitcoin|gold|stock|market|fed|gdp|economy|finance|bullion|trade|oil|minyak)\b/gi,
    },
    {
      theme: 'tech',
      re: /\b(teknologi|ai|kecerdasan buatan|digital|chip|semikonduktor|satelit|roket|cyber|siber|aplikasi|internet|startup|robot|tech|software|quantum|space|smartphone)\b/gi,
    },
    {
      theme: 'geopolitics',
      re: /\b(internasional|global|diplomasi|ktt|pbb|pemerintah|presiden|parlemen|hukum|politik|konflik|militer|pemilu|geopolitics|diplomacy|summit|government|parliament|policy|election)\b/gi,
    },
  ];

  let bestTheme: NewsVisualTheme = 'breaking';
  let bestScore = 0;
  for (const r of rules) {
    const storyHits = (storyText.match(r.re) || []).length * 3;
    const catHits = (catText.match(r.re) || []).length;
    const score = storyHits + catHits;
    if (score > bestScore) {
      bestScore = score;
      bestTheme = r.theme;
    }
  }
  return bestTheme;
}

export function getRemotionThemePalette(theme: NewsVisualTheme): RemotionThemePalette {
  switch (theme) {
    case 'finance':
      return {
        theme,
        primary: '#f59e0b',
        secondary: '#10b981',
        glow: 'rgba(245, 158, 11, 0.45)',
        badgeLabelId: 'DINAMIKA PASAR',
        badgeLabelEn: 'MARKET PULSE',
      };
    case 'energy':
      return {
        theme,
        primary: '#10b981',
        secondary: '#06b6d4',
        glow: 'rgba(16, 185, 129, 0.45)',
        badgeLabelId: 'TRANSISI ENERGI',
        badgeLabelEn: 'CLEAN ENERGY',
      };
    case 'tech':
      return {
        theme,
        primary: '#38bdf8',
        secondary: '#818cf8',
        glow: 'rgba(56, 189, 248, 0.45)',
        badgeLabelId: 'INOVASI DIGITAL',
        badgeLabelEn: 'TECH SIGNAL',
      };
    case 'geopolitics':
      return {
        theme,
        primary: '#f43f5e',
        secondary: '#cbd5e1',
        glow: 'rgba(244, 63, 94, 0.42)',
        badgeLabelId: 'LAPORAN GLOBAL',
        badgeLabelEn: 'WORLD DESK',
      };
    default:
      return {
        theme: 'breaking',
        primary: '#e11d48',
        secondary: '#fbbf24',
        glow: 'rgba(225, 29, 72, 0.45)',
        badgeLabelId: 'SOROTAN UTAMA',
        badgeLabelEn: 'TOP STORY',
      };
  }
}

/**
 * Draws Remotion-style news-matched animated vector overlays onto a 2D canvas.
 * Designed to frame the central news image cleanly without obscuring the subject.
 */
export function drawRemotionMotionLayer(
  ctx: CanvasRenderingContext2D,
  state: RemotionMotionFrameState,
): void {
  const {
    width: W,
    height: H,
    frame,
    totalFrames,
    localFrame,
    segProgress,
    theme,
    isVertical,
    audioEnergy = 0,
  } = state;

  if (W <= 0 || H <= 0) return;

  const palette = getRemotionThemePalette(theme);
  const tSec = frame / 30;
  const entrance = springValue(localFrame, 30, { damping: 14, stiffness: 180 });
  const pad = isVertical ? Math.round(W * 0.042) : Math.round(W * 0.032);

  ctx.save();

  // 1. Cinematic Scene-Cut Light Wipe (frames 0..14 of every scene)
  if (localFrame >= 0 && localFrame <= 14) {
    const wipeT = interpolate(localFrame, [0, 14], [0, 1], easeOutCubic);
    const sweepX = -W * 0.35 + wipeT * (W * 1.7);
    const wipeAlpha = (1 - wipeT) * 0.34;
    const wipeGrad = ctx.createLinearGradient(sweepX - 70, 0, sweepX + 70, H * 0.35);
    wipeGrad.addColorStop(0, 'rgba(255,255,255,0)');
    wipeGrad.addColorStop(0.5, `rgba(255,255,255,${wipeAlpha.toFixed(3)})`);
    wipeGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = wipeGrad;
    ctx.fillRect(0, 0, W, H);
  }

  // 2. Subtle Editorial Framing Corner Brackets (frame the news photo like a broadcast lens)
  const bracketLen = isVertical ? 16 : 20;
  const bracketInset = pad;
  const topBracketY = isVertical ? Math.round(H * 0.13) : Math.round(H * 0.15);
  const botBracketY = isVertical ? Math.round(H * 0.72) : Math.round(H * 0.67);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  // Top-left
  ctx.moveTo(bracketInset, topBracketY + bracketLen);
  ctx.lineTo(bracketInset, topBracketY);
  ctx.lineTo(bracketInset + bracketLen, topBracketY);
  // Top-right
  ctx.moveTo(W - bracketInset - bracketLen, topBracketY);
  ctx.lineTo(W - bracketInset, topBracketY);
  ctx.lineTo(W - bracketInset, topBracketY + bracketLen);
  // Bottom-left
  ctx.moveTo(bracketInset, botBracketY - bracketLen);
  ctx.lineTo(bracketInset, botBracketY);
  ctx.lineTo(bracketInset + bracketLen, botBracketY);
  // Bottom-right
  ctx.moveTo(W - bracketInset - bracketLen, botBracketY);
  ctx.lineTo(W - bracketInset, botBracketY);
  ctx.lineTo(W - bracketInset, botBracketY - bracketLen);
  ctx.stroke();

  // 3. Topic-Matched Remotion Motion Graphics (drawn in clean peripheral zones)
  if (theme === 'finance') {
    // Animated market sparkline & mini volume bars in upper-right/mid-right frame
    const chartW = isVertical ? Math.round(W * 0.36) : Math.round(W * 0.24);
    const chartH = isVertical ? 54 : 62;
    const cx = W - pad - chartW - 4;
    const cy = topBracketY + 12;

    ctx.save();
    ctx.globalAlpha = 0.88 * Math.min(1, entrance);
    ctx.fillStyle = 'rgba(2, 6, 23, 0.56)';
    ctx.beginPath();
    ctx.roundRect(cx, cy, chartW, chartH, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.38)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Mini animated candlesticks / bars
    const barCount = 10;
    const revealRatio = interpolate(segProgress, [0, 0.75], [0.22, 1], easeOutCubic);
    const points: Array<[number, number]> = [];
    for (let i = 0; i < barCount; i++) {
      const ratio = i / (barCount - 1);
      if (ratio > revealRatio) break;
      const wave =
        Math.sin(i * 0.95 + tSec * 1.1) * 0.16 +
        Math.cos(i * 0.55) * 0.12 +
        ratio * 0.42;
      const px = cx + 10 + ratio * (chartW - 20);
      const py = cy + chartH - 12 - Math.max(0.08, Math.min(0.82, 0.2 + wave)) * (chartH - 22);
      points.push([px, py]);

      const barH = Math.max(4, cy + chartH - 8 - py) * 0.36;
      ctx.fillStyle = i % 3 === 1 ? 'rgba(245, 158, 11, 0.45)' : 'rgba(16, 185, 129, 0.48)';
      ctx.fillRect(px - 2.5, cy + chartH - 8 - barH, 5, barH);
    }

    if (points.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(points[0][0], points[0][1]);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i][0], points[i][1]);
      }
      ctx.strokeStyle = palette.primary;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Pulsing head dot
      const [lx, ly] = points[points.length - 1];
      ctx.beginPath();
      ctx.arc(lx, ly, 3.8 + Math.sin(tSec * 6) * 1.1, 0, Math.PI * 2);
      ctx.fillStyle = '#fde68a';
      ctx.fill();
    }
    ctx.restore();
  } else if (theme === 'energy') {
    // Animated clean-energy orbital pulse & sine waveform ribbon
    const cx = W - pad - (isVertical ? 34 : 46);
    const cy = topBracketY + (isVertical ? 34 : 40);
    const baseR = isVertical ? 20 : 24;

    ctx.save();
    ctx.globalAlpha = 0.85 * Math.min(1, entrance);
    // Outer dashed rotating ring
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(tSec * 0.65);
    ctx.setLineDash([7, 5]);
    ctx.strokeStyle = palette.primary;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, baseR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    // Inner sweeping clean-energy arc
    ctx.rotate(-tSec * 1.4);
    ctx.strokeStyle = palette.secondary;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, baseR * 0.64, 0, Math.PI * 1.35);
    ctx.stroke();
    ctx.restore();

    // Subtle animated energy wave line along top-right edge
    const waveW = isVertical ? 76 : 112;
    const waveX = cx - baseR - waveW - 10;
    ctx.beginPath();
    for (let x = 0; x <= waveW; x += 4) {
      const y = cy + Math.sin((x / waveW) * Math.PI * 3.5 - tSec * 4.2) * (5 + audioEnergy * 4);
      if (x === 0) ctx.moveTo(waveX + x, y);
      else ctx.lineTo(waveX + x, y);
    }
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.62)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
  } else if (theme === 'tech') {
    // Sleek futuristic HUD scan line + pulsing telemetry nodes
    ctx.save();
    ctx.globalAlpha = 0.72 * Math.min(1, entrance);
    const scanY =
      topBracketY + ((tSec * 52) % Math.max(40, botBracketY - topBracketY));
    const scanGrad = ctx.createLinearGradient(pad, scanY, W - pad, scanY);
    scanGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
    scanGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.35)');
    scanGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.strokeStyle = scanGrad;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pad, scanY);
    ctx.lineTo(W - pad, scanY);
    ctx.stroke();

    // Connected floating signal nodes in upper-right
    const ox = W - pad - (isVertical ? 54 : 74);
    const oy = topBracketY + 26;
    const pts: Array<[number, number]> = [
      [ox, oy],
      [ox + 26, oy - 10 + Math.sin(tSec * 2.4) * 4],
      [ox + 42, oy + 14 + Math.cos(tSec * 2.1) * 4],
      [ox + 12, oy + 24 + Math.sin(tSec * 1.9) * 3],
    ];
    ctx.strokeStyle = 'rgba(129, 140, 248, 0.52)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[(i + 1) % pts.length];
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
    }
    ctx.stroke();
    for (const [px, py] of pts) {
      ctx.beginPath();
      ctx.arc(px, py, 3, 0, Math.PI * 2);
      ctx.fillStyle = palette.primary;
      ctx.fill();
    }
    ctx.restore();
  } else if (theme === 'geopolitics') {
    // Rotating global meridian rings in upper-right
    const cx = W - pad - (isVertical ? 34 : 44);
    const cy = topBracketY + (isVertical ? 34 : 40);
    const r = isVertical ? 20 : 24;
    ctx.save();
    ctx.globalAlpha = 0.8 * Math.min(1, entrance);
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    // Animated longitude ellipse
    const rx = Math.max(3, Math.abs(Math.cos(tSec * 0.9)) * r);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, r, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Equator
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
    ctx.beginPath();
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
    ctx.stroke();
    ctx.restore();
  } else {
    // Breaking news kinetic diagonal accent bars sweeping in
    ctx.save();
    ctx.globalAlpha = 0.78 * Math.min(1, entrance);
    const ox = W - pad - (isVertical ? 54 : 74);
    const oy = topBracketY + 18;
    for (let i = 0; i < 3; i++) {
      const pulse = 0.45 + 0.55 * Math.sin(tSec * 4 - i * 0.75);
      ctx.fillStyle = i === 0 ? palette.primary : palette.secondary;
      ctx.globalAlpha = 0.35 + pulse * 0.45;
      ctx.beginPath();
      ctx.moveTo(ox + i * 16, oy + 16);
      ctx.lineTo(ox + i * 16 + 8, oy);
      ctx.lineTo(ox + i * 16 + 15, oy);
      ctx.lineTo(ox + i * 16 + 7, oy + 16);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // 4. Live Voiceover Audio Visualizer Mini-Equalizer (6 crisp animated bars beside bottom rail)
  const eqBars = 6;
  const eqBaseX = W - pad - eqBars * 5;
  const eqBaseY = botBracketY - 6;
  for (let i = 0; i < eqBars; i++) {
    const wave = Math.abs(Math.sin(tSec * 7.5 + i * 1.15));
    const h = 4 + wave * (10 + audioEnergy * 12);
    ctx.fillStyle = i % 2 === 0 ? palette.primary : 'rgba(255,255,255,0.75)';
    ctx.globalAlpha = 0.72;
    ctx.fillRect(eqBaseX + i * 5, eqBaseY - h, 3, h);
  }
  ctx.globalAlpha = 1;

  // 5. Sleek Remotion Total-Timeline Progress Rail along the very bottom edge
  const totalProgress = totalFrames > 0 ? Math.max(0, Math.min(1, frame / totalFrames)) : 0;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fillRect(0, H - 4, W, 4);
  const railGrad = ctx.createLinearGradient(0, 0, Math.max(1, W * totalProgress), 0);
  railGrad.addColorStop(0, palette.primary);
  railGrad.addColorStop(1, palette.secondary);
  ctx.fillStyle = railGrad;
  ctx.fillRect(0, H - 4, W * totalProgress, 4);

  ctx.restore();
}
