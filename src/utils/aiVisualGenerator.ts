export type AiVisualTheme =
  | 'energy'
  | 'finance'
  | 'tech'
  | 'politics'
  | 'law'
  | 'infrastructure'
  | 'health'
  | 'environment'
  | 'geopolitics'
  | 'breaking';

export interface AiVisualPromptOptions {
  query: string;
  headline?: string;
  narration?: string;
  category?: string;
  aspectRatio?: '16:9' | '9:16';
  variantIndex?: number;
}

export interface SanitizedSvgResult {
  valid: boolean;
  svg: string;
  primitiveCount: number;
}

const SHOT_DIRECTIONS = [
  'Wide cinematic establishing shot with dramatic golden-hour rim lighting, layered depth, and atmospheric horizon haze',
  'Dramatic low-angle editorial hero composition with crisp architectural foreground silhouettes and warm volumetric light beams',
  'Sweeping aerial documentary perspective with rich geometric depth, reflective surfaces, and moody filmic color grading',
  'Atmospheric close-up chiaroscuro composition with bokeh light orbs, high-contrast teal-and-amber studio lighting, and clean negative space in the lower third for subtitles',
];

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function matchThemeKeywords(input: string): AiVisualTheme | null {
  const s = input.toLowerCase();
  if (/\b(korupsi|kpk|tersangka|penyadapan|polisi|kejaksaan|sidang|hukum|pengadilan|pidana|peradilan|jaksa|hakim|mahkamah|kriminal|investigasi|skandal|law|court|justice|police|suspect)\b/.test(s)) {
    return 'law';
  }
  if (/\b(emas|antam|saham|ihsg|rupiah|inflasi|bank|bank sentral|fomc|ekonomi|pajak|apbn|investasi|pasar|bursa|kripto|bitcoin|dollar|ekspor|impor|keuangan|gold|bullion|finance|market|economy|stock|central bank)\b/.test(s)) {
    return 'finance';
  }
  if (/\b(plts|surya|solar|energi|listrik|pln|waduk|baterai|migas|minyak|bbm|panas bumi|nuklir|turbin|renewable|energy|power plant|grid|ev)\b/.test(s)) {
    return 'energy';
  }
  if (/\b(ai|kecerdasan buatan|chip|semikonduktor|siber|cyber|digital|aplikasi|startup|teknologi|satelit|internet|robot|data center|cloud|quantum|tech|software)\b/.test(s)) {
    return 'tech';
  }
  if (/\b(mrt|lrt|kereta|whoosh|tol|bandara|pelabuhan|ikn|jembatan|infrastruktur|transportasi|pembangunan|kota|gedung|properti|rail|highway|airport|infrastructure|bridge)\b/.test(s)) {
    return 'infrastructure';
  }
  if (/\b(dpr|presiden|menteri|istana|pemilu|koalisi|kabinet|politik|kebijakan|negara|pemerintah|parlemen|partai|gubernur|parliament|president|policy|election|politics)\b/.test(s)) {
    return 'politics';
  }
  if (/\b(asean|pbb|un|perang|gaza|israel|iran|rusia|ukraina|china|amerika|trump|diplomasi|ktt|internasional|geopolitik|dunia|global|foreign|diplomacy|summit|war)\b/.test(s)) {
    return 'geopolitics';
  }
  if (/\b(kesehatan|rumah sakit|vaksin|dokter|medis|obat|bpjs|virus|wabah|gizi|stunting|health|hospital|medical|vaccine)\b/.test(s)) {
    return 'health';
  }
  if (/\b(banjir|gempa|iklim|hutan|polusi|lingkungan|karbon|sampah|gunung|bencana|cuaca|bmkg|climate|forest|flood|environment|nature)\b/.test(s)) {
    return 'environment';
  }
  return null;
}

export function detectAiVisualTheme(text: string, category?: string): AiVisualTheme {
  return matchThemeKeywords(text || '') || matchThemeKeywords(category || '') || 'breaking';
}

export function getAiThemeDimensions(aspectRatio: '16:9' | '9:16' = '16:9'): {
  width: number;
  height: number;
} {
  return aspectRatio === '9:16' ? { width: 720, height: 1280 } : { width: 1280, height: 720 };
}

export function buildAiSceneVisualPrompt(opts: AiVisualPromptOptions): string {
  const { width, height } = getAiThemeDimensions(opts.aspectRatio || '16:9');
  const theme = detectAiVisualTheme(
    `${opts.query} ${opts.headline || ''} ${opts.narration || ''}`,
    opts.category,
  );
  const shot = SHOT_DIRECTIONS[(opts.variantIndex || 0) % SHOT_DIRECTIONS.length];

  return `You are a senior documentary film art director creating a museum-grade editorial illustration for a high-definition news video.

SCENE BRIEF:
- Subject / Visual Cue: ${opts.query}
- News Headline Context: ${opts.headline || opts.query}
- Narration Context: ${(opts.narration || '').slice(0, 260)}
- Visual Theme: ${theme}
- Camera & Composition: ${shot}
- Canvas Size: exact viewBox="0 0 ${width} ${height}"

STRICT DESIGN RULES:
1. Output ONLY one raw, valid SVG element starting with <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"> and ending with </svg>. No markdown fences, no commentary.
2. ZERO text, letters, numbers, logos, labels, or watermarks inside the SVG (NEVER use <text>, <tspan>, or fake typography — captions are rendered separately by the video engine).
3. ZERO <script>, <foreignObject>, event attributes, or external URLs (no http/https hrefs).
4. Build rich cinematic depth using 4 layered groups:
   - Layer 1 (Sky/Environment): multi-stop linearGradient & radialGradient backdrop with dramatic documentary color grading (deep slate/navy/charcoal shadows paired with luminous warm gold, amber, crimson, emerald, or electric cyan highlights matching the story mood).
   - Layer 2 (Distant Horizon): atmospheric mountain silhouettes, city skylines, clouds, institutional architecture, or ocean horizon with soft opacity gradients.
   - Layer 3 (Hero Subject): unmistakable, detailed, iconic editorial vector art directly depicting the exact news subject (e.g., floating solar arrays on shimmering water, glowing gold bullion bars & financial towers, classical courthouse columns & scales of justice, parliament dome & spotlight beams, semiconductor wafers & light nodes, high-speed train viaduct, diplomatic globe arcs, etc.).
   - Layer 4 (Cinematic Lighting & Depth): volumetric light shafts, soft radial bokeh circles, subtle filmic rim highlights, and darker tonal breathing room in the bottom 25% so bright white/yellow documentary subtitles pop cleanly.
5. Use at least 22–50 clean vector shapes (<path>, <polygon>, <rect>, <circle>, <ellipse>) with smooth gradients and layered opacity so it looks like a polished Netflix/Vox/Al Jazeera documentary frame, never flat clipart. Keep total SVG size under 28 KB.`;
}

export function sanitizeAndValidateAiSvg(
  rawInput: string,
  width = 1280,
  height = 720,
): SanitizedSvgResult {
  if (!rawInput || typeof rawInput !== 'string') {
    return { valid: false, svg: '', primitiveCount: 0 };
  }

  let cleaned = rawInput
    .replace(/```(?:svg|xml|html)?/gi, '')
    .replace(/```/g, '')
    .trim();

  const svgMatch = cleaned.match(/<svg\b[\s\S]*?<\/svg>/i);
  if (!svgMatch) {
    return { valid: false, svg: '', primitiveCount: 0 };
  }
  cleaned = svgMatch[0];

  // Strip unsafe or unwanted elements (scripts, foreignObject, embedded text/labels)
  cleaned = cleaned
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject\b[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe\b[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object\b[\s\S]*?<\/object>/gi, '')
    .replace(/<embed\b[\s\S]*?(?:\/>|<\/embed>)/gi, '')
    .replace(/<image\b[\s\S]*?(?:\/>|<\/image>)/gi, '')
    .replace(/<text\b[\s\S]*?<\/text>/gi, '')
    .replace(/<tspan\b[\s\S]*?<\/tspan>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '');

  // Strip inline event handlers & external/javascript URLs
  cleaned = cleaned
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(?:xlink:)?href\s*=\s*(?:"(?:https?:|javascript:|data:)[^"]*"|'(?:https?:|javascript:|data:)[^']*')/gi, '')
    .replace(/url\(\s*(?:"|')?(?:https?:|javascript:|data:)[^)]*\)/gi, 'none');

  // Normalize root <svg ...> opening tag
  cleaned = cleaned.replace(/<svg\b[^>]*>/i, (openTag) => {
    const hasXmlns = /xmlns\s*=/.test(openTag);
    let tag = openTag
      .replace(/\sviewBox\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
      .replace(/\swidth\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
      .replace(/\sheight\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
      .replace(/\spreserveAspectRatio\s*=\s*(?:"[^"]*"|'[^']*')/gi, '');
    const attrs = `${hasXmlns ? '' : ' xmlns="http://www.w3.org/2000/svg"'} viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice"`;
    return tag.replace(/>$/, `${attrs}>`);
  });

  const primitiveMatches = cleaned.match(/<(?:path|rect|circle|ellipse|polygon|polyline|line)\b/gi);
  const primitiveCount = primitiveMatches ? primitiveMatches.length : 0;

  if (primitiveCount < 8 || cleaned.length > 65000) {
    return { valid: false, svg: '', primitiveCount };
  }

  return {
    valid: true,
    svg: cleaned,
    primitiveCount,
  };
}

export function svgToDataUrl(svg: string): string {
  if (typeof Buffer !== 'undefined') {
    return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf-8').toString('base64')}`;
  }
  const bytes = new TextEncoder().encode(svg);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:image/svg+xml;base64,${btoa(binary)}`;
}

interface ThemePalette {
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  accent: string;
  accentWarm: string;
  glow: string;
  silhouetteFar: string;
  silhouetteNear: string;
}

const THEME_PALETTES: Record<AiVisualTheme, ThemePalette[]> = {
  energy: [
    {
      skyTop: '#061529',
      skyMid: '#0e3a5c',
      skyBottom: '#d97706',
      accent: '#38bdf8',
      accentWarm: '#fbbf24',
      glow: '#fde68a',
      silhouetteFar: '#0b2540',
      silhouetteNear: '#04101f',
    },
    {
      skyTop: '#041c24',
      skyMid: '#0f4c5c',
      skyBottom: '#10b981',
      accent: '#34d399',
      accentWarm: '#f59e0b',
      glow: '#a7f3d0',
      silhouetteFar: '#082c36',
      silhouetteNear: '#031318',
    },
  ],
  finance: [
    {
      skyTop: '#090b12',
      skyMid: '#1e1b2e',
      skyBottom: '#78350f',
      accent: '#f59e0b',
      accentWarm: '#fde047',
      glow: '#fef08a',
      silhouetteFar: '#161426',
      silhouetteNear: '#07080d',
    },
    {
      skyTop: '#050d14',
      skyMid: '#0c2738',
      skyBottom: '#166534',
      accent: '#22c55e',
      accentWarm: '#facc15',
      glow: '#bbf7d0',
      silhouetteFar: '#091c29',
      silhouetteNear: '#040a10',
    },
  ],
  law: [
    {
      skyTop: '#070b14',
      skyMid: '#172038',
      skyBottom: '#472d1c',
      accent: '#eab308',
      accentWarm: '#f97316',
      glow: '#fde68a',
      silhouetteFar: '#10182b',
      silhouetteNear: '#05080f',
    },
    {
      skyTop: '#0a0910',
      skyMid: '#261424',
      skyBottom: '#7f1d1d',
      accent: '#f43f5e',
      accentWarm: '#fbbf24',
      glow: '#fecdd3',
      silhouetteFar: '#190e1c',
      silhouetteNear: '#07060b',
    },
  ],
  politics: [
    {
      skyTop: '#081020',
      skyMid: '#1d3557',
      skyBottom: '#991b1b',
      accent: '#ef4444',
      accentWarm: '#fbbf24',
      glow: '#fde68a',
      silhouetteFar: '#12223b',
      silhouetteNear: '#060c18',
    },
    {
      skyTop: '#090d1a',
      skyMid: '#1e293b',
      skyBottom: '#b45309',
      accent: '#f59e0b',
      accentWarm: '#f8fafc',
      glow: '#fed7aa',
      silhouetteFar: '#111827',
      silhouetteNear: '#04070e',
    },
  ],
  tech: [
    {
      skyTop: '#030712',
      skyMid: '#0f172a',
      skyBottom: '#0e7490',
      accent: '#22d3ee',
      accentWarm: '#818cf8',
      glow: '#a5f3fc',
      silhouetteFar: '#0b132b',
      silhouetteNear: '#020617',
    },
    {
      skyTop: '#09041a',
      skyMid: '#1e1b4b',
      skyBottom: '#4338ca',
      accent: '#a78bfa',
      accentWarm: '#38bdf8',
      glow: '#ddd6fe',
      silhouetteFar: '#151236',
      silhouetteNear: '#050310',
    },
  ],
  infrastructure: [
    {
      skyTop: '#081224',
      skyMid: '#1e3a5f',
      skyBottom: '#c2410c',
      accent: '#fb923c',
      accentWarm: '#38bdf8',
      glow: '#ffedd5',
      silhouetteFar: '#122640',
      silhouetteNear: '#050c17',
    },
    {
      skyTop: '#06111c',
      skyMid: '#16344a',
      skyBottom: '#0284c7',
      accent: '#38bdf8',
      accentWarm: '#facc15',
      glow: '#bae6fd',
      silhouetteFar: '#0d2233',
      silhouetteNear: '#040b12',
    },
  ],
  geopolitics: [
    {
      skyTop: '#040a18',
      skyMid: '#0f294a',
      skyBottom: '#9a3412',
      accent: '#38bdf8',
      accentWarm: '#f97316',
      glow: '#fed7aa',
      silhouetteFar: '#0a1c36',
      silhouetteNear: '#030812',
    },
    {
      skyTop: '#070b14',
      skyMid: '#1b263b',
      skyBottom: '#991b1b',
      accent: '#f43f5e',
      accentWarm: '#38bdf8',
      glow: '#fecaca',
      silhouetteFar: '#111a2b',
      silhouetteNear: '#04070e',
    },
  ],
  environment: [
    {
      skyTop: '#041a18',
      skyMid: '#0f4c45',
      skyBottom: '#d97706',
      accent: '#34d399',
      accentWarm: '#fbbf24',
      glow: '#fef3c7',
      silhouetteFar: '#09302c',
      silhouetteNear: '#031211',
    },
    {
      skyTop: '#081526',
      skyMid: '#1c3d5a',
      skyBottom: '#0d9488',
      accent: '#2dd4bf',
      accentWarm: '#f59e0b',
      glow: '#ccfbf1',
      silhouetteFar: '#10283d',
      silhouetteNear: '#040e18',
    },
  ],
  health: [
    {
      skyTop: '#041524',
      skyMid: '#0e3c5c',
      skyBottom: '#0d9488',
      accent: '#2dd4bf',
      accentWarm: '#f43f5e',
      glow: '#ccfbf1',
      silhouetteFar: '#09283f',
      silhouetteNear: '#03101a',
    },
    {
      skyTop: '#0a1024',
      skyMid: '#1e3a6e',
      skyBottom: '#0284c7',
      accent: '#38bdf8',
      accentWarm: '#34d399',
      glow: '#e0f2fe',
      silhouetteFar: '#11254a',
      silhouetteNear: '#050a18',
    },
  ],
  breaking: [
    {
      skyTop: '#090912',
      skyMid: '#23162d',
      skyBottom: '#9f1239',
      accent: '#f43f5e',
      accentWarm: '#facc15',
      glow: '#fecdd3',
      silhouetteFar: '#160f20',
      silhouetteNear: '#06060b',
    },
    {
      skyTop: '#070d1c',
      skyMid: '#1b2c4f',
      skyBottom: '#b45309',
      accent: '#f59e0b',
      accentWarm: '#38bdf8',
      glow: '#fde68a',
      silhouetteFar: '#101d38',
      silhouetteNear: '#040812',
    },
  ],
};

/**
 * Deterministic high-craft documentary editorial vector artwork generator.
 * Used as zero-latency resilience if a single Gemini visual call times out,
 * ensuring every scene stays 100% AI/procedural with rich lighting & ZERO external stock photos.
 */
export function buildProceduralEditorialSvg(opts: AiVisualPromptOptions): string {
  const { width, height } = getAiThemeDimensions(opts.aspectRatio || '16:9');
  const theme = detectAiVisualTheme(
    `${opts.query} ${opts.headline || ''} ${opts.narration || ''}`,
    opts.category,
  );
  const variant = Math.abs(opts.variantIndex || 0);
  const seed = hashString(`${opts.query}:${opts.headline || ''}:${variant}`);
  const palettes = THEME_PALETTES[theme];
  const pal = palettes[(variant + (seed % 2)) % palettes.length];

  const sunX = Math.round(width * (0.24 + ((seed + variant * 173) % 52) / 100));
  const sunY = Math.round(height * (0.24 + ((seed + variant * 71) % 24) / 100));
  const horizonY = Math.round(height * (opts.aspectRatio === '9:16' ? 0.56 : 0.62));

  // Soft bokeh orbs
  const bokehCircles = Array.from({ length: 10 })
    .map((_, i) => {
      const bx = Math.round(((seed * (i + 3) + i * 197 + variant * 89) % (width - 80)) + 40);
      const by = Math.round(((seed * (i + 7) + i * 131 + variant * 53) % Math.round(height * 0.7)) + 30);
      const br = 8 + ((seed + i * 29) % 34);
      const op = (0.06 + ((i % 4) * 0.035)).toFixed(2);
      const fill = i % 2 === 0 ? pal.glow : pal.accent;
      return `<circle cx="${bx}" cy="${by}" r="${br}" fill="${fill}" opacity="${op}" />`;
    })
    .join('\n    ');

  // Distant mountain / skyline ridge
  const skylineBars = Array.from({ length: 18 })
    .map((_, i) => {
      const bw = Math.round(width / 18) + 6;
      const bx = i * Math.round(width / 18) - 2;
      const bh = 40 + ((seed + i * 47 + variant * 31) % Math.round(height * 0.24));
      return `<rect x="${bx}" y="${horizonY - bh}" width="${bw}" height="${bh + 12}" fill="${pal.silhouetteFar}" opacity="0.88" />`;
    })
    .join('\n    ');

  let heroArt = '';

  if (theme === 'energy') {
    // Floating solar array perspective grid on luminous water + distant hills
    const panelRows = Array.from({ length: 5 })
      .map((_, r) => {
        const y0 = horizonY + 18 + r * Math.round((height - horizonY) * 0.14);
        const h0 = Math.round((height - horizonY) * 0.085);
        const spread = 0.72 + r * 0.08;
        const left = Math.round(width * (0.5 - spread * 0.45));
        const right = Math.round(width * (0.5 + spread * 0.45));
        const cols = 6;
        const step = (right - left) / cols;
        return Array.from({ length: cols })
          .map((__, c) => {
            const x1 = Math.round(left + c * step + 5);
            const x2 = Math.round(left + (c + 1) * step - 5);
            const skew = Math.round((c - cols / 2 + 0.5) * (8 + r * 3));
            return `<polygon points="${x1},${y0} ${x2},${y0} ${x2 + skew},${y0 + h0} ${x1 + skew},${y0 + h0}" fill="url(#heroGrad)" stroke="${pal.accent}" stroke-opacity="0.55" stroke-width="1.5" />`;
          })
          .join('\n    ');
      })
      .join('\n    ');
    heroArt = `
    <path d="M0,${horizonY} Q${Math.round(width * 0.22)},${horizonY - 120} ${Math.round(width * 0.48)},${horizonY - 45} T${width},${horizonY - 75} L${width},${horizonY + 10} L0,${horizonY + 10} Z" fill="${pal.silhouetteFar}" />
    <rect x="0" y="${horizonY}" width="${width}" height="${height - horizonY}" fill="url(#waterGrad)" />
    <ellipse cx="${sunX}" cy="${horizonY + 34}" rx="${Math.round(width * 0.28)}" ry="26" fill="${pal.glow}" opacity="0.28" />
    ${panelRows}`;
  } else if (theme === 'finance') {
    // Stacked glowing gold bars + dramatic upward market skyline & candlestick pulse
    const cx = Math.round(width * 0.52);
    const cy = Math.round(horizonY - 10);
    const candlesticks = Array.from({ length: 12 })
      .map((_, i) => {
        const x = Math.round(width * 0.1 + i * (width * 0.072));
        const h = 45 + ((seed + i * 37) % 130);
        const y = Math.round(horizonY - 30 - i * 11 - ((seed + i * 19) % 35));
        const fill = i % 3 === 0 ? pal.accentWarm : pal.accent;
        return `<line x1="${x + 12}" y1="${y - 24}" x2="${x + 12}" y2="${y + h + 18}" stroke="${fill}" stroke-width="2" opacity="0.65" />
    <rect x="${x}" y="${y}" width="24" height="${h}" rx="3" fill="${fill}" opacity="0.42" />`;
      })
      .join('\n    ');
    heroArt = `
    ${skylineBars}
    ${candlesticks}
    <path d="M${Math.round(width * 0.08)},${horizonY - 25} L${Math.round(width * 0.28)},${horizonY - 75} L${Math.round(width * 0.45)},${horizonY - 52} L${Math.round(width * 0.68)},${horizonY - 145} L${Math.round(width * 0.88)},${horizonY - 210}" fill="none" stroke="${pal.accentWarm}" stroke-width="5" stroke-linecap="round" opacity="0.9" />
    <polygon points="${cx - 190},${cy + 85} ${cx - 150},${cy + 15} ${cx - 25},${cy + 15} ${cx + 15},${cy + 85}" fill="url(#heroGrad)" stroke="${pal.glow}" stroke-width="2" />
    <polygon points="${cx + 10},${cy + 85} ${cx + 50},${cy + 15} ${cx + 175},${cy + 15} ${cx + 215},${cy + 85}" fill="url(#heroGrad)" stroke="${pal.glow}" stroke-width="2" />
    <polygon points="${cx - 90},${cy + 18} ${cx - 50},${cy - 52} ${cx + 75},${cy - 52} ${cx + 115},${cy + 18}" fill="url(#heroGrad)" stroke="${pal.glow}" stroke-width="2.5" />`;
  } else if (theme === 'law' || theme === 'politics') {
    // Monumental neoclassical columns + institutional dome + balanced scales of justice in dramatic spotlight
    const cx = Math.round(width * 0.5);
    const cols = Array.from({ length: 6 })
      .map((_, i) => {
        const x = Math.round(width * 0.16 + i * (width * 0.13));
        return `<rect x="${x}" y="${horizonY - 230}" width="36" height="250" fill="${pal.silhouetteFar}" stroke="${pal.accent}" stroke-opacity="0.28" stroke-width="1.5" />
    <rect x="${x - 8}" y="${horizonY - 242}" width="52" height="14" fill="${pal.silhouetteNear}" />`;
      })
      .join('\n    ');
    heroArt = `
    <path d="M${cx - 240},${horizonY - 235} A240,175 0 0,1 ${cx + 240},${horizonY - 235} Z" fill="${pal.silhouetteFar}" opacity="0.92" />
    <polygon points="${Math.round(width * 0.12)},${horizonY - 242} ${cx},${horizonY - 315} ${Math.round(width * 0.88)},${horizonY - 242}" fill="${pal.silhouetteNear}" stroke="${pal.accent}" stroke-opacity="0.35" stroke-width="2" />
    ${cols}
    <rect x="${cx - 7}" y="${horizonY - 190}" width="14" height="215" fill="url(#heroGrad)" />
    <rect x="${cx - 165}" y="${horizonY - 170}" width="330" height="9" rx="4" fill="url(#heroGrad)" />
    <path d="M${cx - 150},${horizonY - 162} L${cx - 195},${horizonY - 68} L${cx - 105},${horizonY - 68} Z" fill="none" stroke="${pal.glow}" stroke-width="2.5" opacity="0.82" />
    <path d="M${cx - 205},${horizonY - 68} Q${cx - 150},${horizonY - 32} ${cx - 95},${horizonY - 68} Z" fill="url(#heroGrad)" />
    <path d="M${cx + 150},${horizonY - 162} L${cx + 105},${horizonY - 68} L${cx + 195},${horizonY - 68} Z" fill="none" stroke="${pal.glow}" stroke-width="2.5" opacity="0.82" />
    <path d="M${cx + 95},${horizonY - 68} Q${cx + 150},${horizonY - 32} ${cx + 205},${horizonY - 68} Z" fill="url(#heroGrad)" />`;
  } else if (theme === 'tech') {
    // Luminous AI semiconductor wafer + orbital data rings + circuit traces
    const cx = Math.round(width * 0.5);
    const cy = Math.round(height * 0.44);
    const traces = Array.from({ length: 12 })
      .map((_, i) => {
        const ang = (i * Math.PI * 2) / 12;
        const x1 = Math.round(cx + Math.cos(ang) * 95);
        const y1 = Math.round(cy + Math.sin(ang) * 95);
        const x2 = Math.round(cx + Math.cos(ang) * 290);
        const y2 = Math.round(cy + Math.sin(ang) * 210);
        return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${pal.accent}" stroke-width="2" opacity="0.48" />
    <circle cx="${x2}" cy="${y2}" r="6" fill="${pal.glow}" opacity="0.85" />`;
      })
      .join('\n    ');
    heroArt = `
    ${skylineBars}
    <circle cx="${cx}" cy="${cy}" r="225" fill="none" stroke="${pal.accent}" stroke-width="1.5" stroke-dasharray="10 8" opacity="0.42" />
    <circle cx="${cx}" cy="${cy}" r="158" fill="none" stroke="${pal.accentWarm}" stroke-width="2" opacity="0.52" />
    ${traces}
    <rect x="${cx - 88}" y="${cy - 88}" width="176" height="176" rx="18" fill="${pal.silhouetteNear}" stroke="url(#heroGrad)" stroke-width="4" />
    <rect x="${cx - 52}" y="${cy - 52}" width="104" height="104" rx="10" fill="url(#heroGrad)" opacity="0.86" />`;
  } else if (theme === 'infrastructure') {
    // Sweeping cable-stayed bridge + elevated transit viaduct + glowing evening metropolis
    const cx = Math.round(width * 0.5);
    const cables = Array.from({ length: 10 })
      .map((_, i) => {
        const dx = (i - 4.5) * 85;
        return `<line x1="${cx}" y1="${horizonY - 260}" x2="${Math.round(cx + dx)}" y2="${horizonY + 12}" stroke="${pal.glow}" stroke-width="1.6" opacity="0.55" />`;
      })
      .join('\n    ');
    heroArt = `
    ${skylineBars}
    ${cables}
    <polygon points="${cx - 18},${horizonY + 90} ${cx - 8},${horizonY - 275} ${cx + 8},${horizonY - 275} ${cx + 18},${horizonY + 90}" fill="${pal.silhouetteNear}" stroke="${pal.accent}" stroke-width="2" />
    <path d="M0,${horizonY + 26} Q${cx},${horizonY - 12} ${width},${horizonY + 26} L${width},${horizonY + 52} Q${cx},${horizonY + 14} 0,${horizonY + 52} Z" fill="url(#heroGrad)" />
    <path d="M0,${horizonY + 34} Q${cx},${horizonY - 2} ${width},${horizonY + 34}" fill="none" stroke="${pal.glow}" stroke-width="3" opacity="0.85" />`;
  } else {
    // Cinematic geopolitical globe / broadcast studio horizon + dramatic architecture
    const cx = Math.round(width * 0.5);
    const cy = Math.round(height * 0.44);
    heroArt = `
    ${skylineBars}
    <circle cx="${cx}" cy="${cy}" r="185" fill="url(#heroGrad)" opacity="0.24" stroke="${pal.accent}" stroke-width="2" />
    <ellipse cx="${cx}" cy="${cy}" rx="185" ry="62" fill="none" stroke="${pal.glow}" stroke-width="1.8" opacity="0.5" />
    <ellipse cx="${cx}" cy="${cy}" rx="74" ry="185" fill="none" stroke="${pal.accent}" stroke-width="1.8" opacity="0.55" />
    <path d="M${Math.round(width * 0.14)},${cy + 40} Q${cx},${cy - 180} ${Math.round(width * 0.86)},${cy + 10}" fill="none" stroke="${pal.accentWarm}" stroke-width="3.5" opacity="0.85" />
    <circle cx="${Math.round(width * 0.14)}" cy="${cy + 40}" r="8" fill="${pal.glow}" />
    <circle cx="${Math.round(width * 0.86)}" cy="${cy + 10}" r="8" fill="${pal.glow}" />`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="skyGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${pal.skyTop}" />
      <stop offset="56%" stop-color="${pal.skyMid}" />
      <stop offset="100%" stop-color="${pal.skyBottom}" />
    </linearGradient>
    <radialGradient id="sunGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${pal.glow}" stop-opacity="0.72" />
      <stop offset="45%" stop-color="${pal.accentWarm}" stop-opacity="0.28" />
      <stop offset="100%" stop-color="${pal.skyMid}" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="heroGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${pal.accentWarm}" />
      <stop offset="100%" stop-color="${pal.accent}" />
    </linearGradient>
    <linearGradient id="waterGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${pal.skyMid}" />
      <stop offset="100%" stop-color="${pal.silhouetteNear}" />
    </linearGradient>
    <linearGradient id="bottomScrim" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#020617" stop-opacity="0" />
      <stop offset="65%" stop-color="#020617" stop-opacity="0.58" />
      <stop offset="100%" stop-color="#020617" stop-opacity="0.92" />
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#skyGrad)" />
  <circle cx="${sunX}" cy="${sunY}" r="${Math.round(Math.max(width, height) * 0.34)}" fill="url(#sunGlow)" />
  <polygon points="${sunX},${sunY} ${sunX - 380},${height} ${sunX - 110},${height}" fill="${pal.glow}" opacity="0.08" />
  <polygon points="${sunX},${sunY} ${sunX + 90},${height} ${sunX + 410},${height}" fill="${pal.accent}" opacity="0.09" />
  <g>
    ${heroArt}
  </g>
  <g>
    ${bokehCircles}
  </g>
  <rect x="0" y="${Math.round(height * 0.56)}" width="${width}" height="${Math.round(height * 0.44)}" fill="url(#bottomScrim)" />
</svg>`;
}
