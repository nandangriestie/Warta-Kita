import 'dotenv/config';
import express from 'express';
import os from 'os';
import { createReadStream } from 'fs';
import fs from 'fs/promises';
import crypto from 'crypto';
import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type, type GenerateContentParameters, type GenerateContentResponse } from '@google/genai';
import {
  concatMp3Segments,
  normalizeAndMeasureWav,
  parseMp3Frames,
  splitTextForTtsChunks,
} from './src/utils/audioSync';
import {
  buildWavFromPcm,
  concatWavSegments,
  normalizeWavLoudness,
  parseWavBuffer,
  tightenParagraphGapsInWav,
  trimWavSilence,
} from './src/utils/wavSync';
import {
  alignWavBoundariesToBreathPauses,
  evaluateFreeLicense,
  extractSafePublicUrl,
  extractYoutubeVideoClipsFromInitialData,
  filterVideoOnlyClips,
  parseMixkitVideoCards,
  scoreMediaClipRelevance,
} from './src/utils/mediaRelevance';
import { buildNarrationIllustrationSpec } from './src/utils/remotionIllustration';
import {
  buildNonRepeatingBrollSequence,
  clampTargetDuration,
  DEFAULT_OUTRO_DURATION_SEC,
  scaleSegmentsToTargetDuration,
} from './src/utils/proEditorEngine';
import {
  buildAiSceneVisualPrompt,
  buildProceduralEditorialSvg,
  detectAiVisualTheme,
  getAiThemeDimensions,
  sanitizeAndValidateAiSvg,
  svgToDataUrl,
} from './src/utils/aiVisualGenerator';
import {
  buildFallbackThumbnailVariants,
  normalizeThumbnailCopy,
} from './src/utils/thumbnailStudio';
import {
  AI_PHOTOREALISTIC_NEWS_BANK,
  buildGeminiPhotoDirectorPrompt,
  getPhotoAssetById,
  selectPhotorealisticAiPhotos,
} from './src/utils/aiPhotoCurator';
import type {
  CameraPreset,
  LanguageCode,
  MediaClipAsset,
  ScriptSegment,
  ThumbnailLayoutMode,
  ThumbnailReactionIcon,
  ThumbnailStylePreset,
  VideoFormatMode,
  VideoThumbnailVariant,
  VisualLayoutStyle,
} from './src/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const isProd = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const PRIMARY_TEXT_MODEL = 'gemini-4-hydrogen';
const FALLBACK_TEXT_MODEL = 'gemini-3.5-flash-lite';

const ALLOWED_MEDIA_HOSTS = new Set([
  'assets.mixkit.co',
  'i.ytimg.com',
  'archive.org',
  'upload.wikimedia.org',
  'thumb.wikimedia.org',
  'commons.wikimedia.org',
  'images-assets.nasa.gov',
  'images.pexels.com',
  'videos.pexels.com',
  'cdn.pixabay.com',
  'pixabay.com',
]);

const ALLOWED_MEDIA_HOST_SUFFIXES = [
  '.wikimedia.org',
  '.archive.org',
  '.mixkit.co',
  '.ytimg.com',
  '.pexels.com',
];

interface RawNewsArticle {
  id: string;
  title: string;
  publisher: string;
  uri: string;
  publishedAt: string;
}

interface RawMediaClip {
  id: string;
  title: string;
  type: 'video' | 'image';
  url: string;
  posterUrl: string;
  credit: string;
  license: string;
  sourcePage: string;
  durationSec?: number;
  queryTag: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('DEADLINE_EXCEEDED') ||
    msg.includes('fetch failed')
  );
}

async function generateWithRetry(
  params: Omit<GenerateContentParameters, 'model'>,
  preferredModel = PRIMARY_TEXT_MODEL,
): Promise<GenerateContentResponse> {
  const modelsToTry =
    preferredModel === PRIMARY_TEXT_MODEL
      ? [PRIMARY_TEXT_MODEL, FALLBACK_TEXT_MODEL, FALLBACK_TEXT_MODEL]
      : [preferredModel, PRIMARY_TEXT_MODEL];

  let lastErr: unknown;
  for (let attempt = 0; attempt < modelsToTry.length; attempt++) {
    const model = modelsToTry[attempt];
    try {
      return await ai.models.generateContent({
        ...params,
        model,
      });
    } catch (err) {
      lastErr = err;
      if (!isTransientError(err) || attempt === modelsToTry.length - 1) {
        throw err;
      }
      await sleep(450 * (attempt + 1));
    }
  }
  throw lastErr;
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const firstBracket = candidate.indexOf('[');
  let start = -1;
  if (firstBrace !== -1 && firstBracket !== -1) {
    start = Math.min(firstBrace, firstBracket);
  } else {
    start = Math.max(firstBrace, firstBracket);
  }
  if (start === -1) {
    throw new Error('Respons AI tidak memuat format JSON yang valid.');
  }
  const openChar = candidate[start];
  const closeChar = openChar === '{' ? '}' : ']';
  const end = candidate.lastIndexOf(closeChar);
  if (end === -1 || end <= start) {
    throw new Error('Struktur JSON dari respons AI terpotong.');
  }
  return JSON.parse(candidate.slice(start, end + 1));
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, '')
    .trim();
}

function stripHtmlTags(raw: string): string {
  return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

async function fetchLiveNewsSources(
  queryText: string,
  options?: { language?: string; maxItems?: number },
): Promise<RawNewsArticle[]> {
  const maxItems = options?.maxItems ?? 8;
  const lang = options?.language === 'en' ? 'en' : 'id';
  const gl = lang === 'en' ? 'US' : 'ID';
  const ceid = lang === 'en' ? 'US:en' : 'ID:id';

  const cleanQuery = queryText
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 8)
    .join(' ');

  const rssUrl = cleanQuery
    ? `https://news.google.com/rss/search?q=${encodeURIComponent(cleanQuery)}&hl=${lang}&gl=${gl}&ceid=${ceid}`
    : `https://news.google.com/rss?hl=${lang}&gl=${gl}&ceid=${ceid}`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    const resp = await fetch(rssUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; WartaKlipStudio/1.0)',
        Accept: 'application/rss+xml, application/xml, text/xml',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) return [];
    const xml = await resp.text();
    const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
    const articles: RawNewsArticle[] = [];

    for (let i = 0; i < Math.min(itemMatches.length, maxItems); i++) {
      const item = itemMatches[i];
      const rawTitle = item.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '';
      const rawLink = item.match(/<link>([\s\S]*?)<\/link>/)?.[1] || '';
      const rawSource = item.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] || '';
      const rawPubDate = item.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || '';

      const decodedTitle = decodeXmlEntities(rawTitle);
      const publisherFromTitle = decodedTitle.includes(' - ')
        ? decodedTitle.split(' - ').pop()?.trim() || ''
        : '';
      const publisher = decodeXmlEntities(rawSource) || publisherFromTitle || 'Sumber Berita';
      const title = decodedTitle.includes(' - ')
        ? decodedTitle.slice(0, decodedTitle.lastIndexOf(' - ')).trim()
        : decodedTitle;
      const uri = decodeXmlEntities(rawLink);

      if (title && uri.startsWith('http')) {
        articles.push({
          id: `src-${Date.now()}-${i}`,
          title,
          publisher,
          uri,
          publishedAt: decodeXmlEntities(rawPubDate),
        });
      }
    }
    return articles;
  } catch {
    return [];
  }
}

function wrapProxyUrl(rawUrl: string): string {
  return `/api/media/proxy?url=${encodeURIComponent(rawUrl)}`;
}

function isAllowedMediaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (ALLOWED_MEDIA_HOSTS.has(host)) return true;
    return ALLOWED_MEDIA_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
  } catch {
    return false;
  }
}

interface ExtractedArticleInfo {
  url: string;
  publisher: string;
  title: string;
  description: string;
  bodyText: string;
  ogImage?: string;
}

/**
 * Safely fetches a user-supplied public news article URL to extract its real headline,
 * summary, lead paragraphs, and publisher name so generated videos strictly match the article.
 */
async function fetchArticleFromUrl(rawUrl: string): Promise<ExtractedArticleInfo | null> {
  const safeUrl = extractSafePublicUrl(rawUrl);
  if (!safeUrl) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    const resp = await fetch(safeUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
      redirect: 'follow',
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) return null;
    const contentType = resp.headers.get('content-type') || '';
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
      return null;
    }

    const html = (await resp.text()).slice(0, 220_000);
    const parsedUrl = new URL(safeUrl);
    const fallbackPublisher = parsedUrl.hostname.replace(/^www\./i, '');

    const getMeta = (attr: string, name: string): string => {
      const re1 = new RegExp(
        `<meta[^>]*${attr}=["']${name}["'][^>]*content=["']([^"']+)["'][^>]*>`,
        'i',
      );
      const re2 = new RegExp(
        `<meta[^>]*content=["']([^"']+)["'][^>]*${attr}=["']${name}["'][^>]*>`,
        'i',
      );
      return decodeXmlEntities(html.match(re1)?.[1] || html.match(re2)?.[1] || '');
    };

    const ogTitle = getMeta('property', 'og:title');
    const htmlTitle = decodeXmlEntities(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '');
    const title = (ogTitle || htmlTitle).trim().slice(0, 180);
    const description = (
      getMeta('property', 'og:description') || getMeta('name', 'description')
    ).trim();
    const publisher = (getMeta('property', 'og:site_name') || fallbackPublisher).trim();
    const ogImage = getMeta('property', 'og:image');

    const cleanedHtml = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
      .replace(/<footer[\s\S]*?<\/footer>/gi, ' ');
    const pMatches = cleanedHtml.match(/<p[^>]*>[\s\S]*?<\/p>/gi) || [];
    const paragraphs = pMatches
      .map((p) => decodeXmlEntities(stripHtmlTags(p)))
      .filter((t) => t.length >= 45 && !/cookie|subscribe|berlangganan|iklan|copyright/i.test(t))
      .slice(0, 14);
    const bodyText = paragraphs.join('\n').slice(0, 3200);

    if (!title && !bodyText) return null;
    return { url: safeUrl, publisher, title, description, bodyText, ogImage };
  } catch {
    return null;
  }
}

/**
 * Searches REAL YouTube videos related to the narration & news topic and extracts
 * their moving video preview clips (`i.ytimg.com/an_webp/...`) + HQ thumbnails + watch links.
 * Played smoothly at 30fps via WebCodecs ImageDecoder -> CanvasTexture on the video stage!
 */
async function queryYouTubeVideoClips(
  searchQuery: string,
  limit = 5,
  entityHint?: string,
  themeContext?: string,
  lang: 'id' | 'en' = 'id',
): Promise<Array<RawMediaClip & { _score: number }>> {
  const cleanQ = searchQuery
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  if (!cleanQ) return [];

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    const ytUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanQ)}`;
    const resp = await fetch(ytUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': lang === 'id' ? 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7' : 'en-US,en;q=0.9',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) return [];

    const html = await resp.text();
    const dataMatch = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
    if (!dataMatch) return [];

    const initialData = JSON.parse(dataMatch[1]);
    const clips = extractYoutubeVideoClipsFromInitialData(initialData, limit + 4);
    const out: Array<RawMediaClip & { _score: number }> = [];

    for (const clip of clips) {
      if (!isAllowedMediaUrl(clip.movingWebpUrl) || !isAllowedMediaUrl(clip.posterUrl)) continue;
      const score = scoreMediaClipRelevance(
        {
          title: clip.title,
          description: clip.channel,
          type: 'video',
          sourceKind: 'youtube-clip',
        },
        cleanQ,
        entityHint,
        themeContext,
      );
      if (score < 10.0) continue;

      out.push({
        id: `yt-${clip.videoId}`,
        title: clip.title.slice(0, 72),
        type: 'video',
        url: wrapProxyUrl(clip.movingWebpUrl),
        posterUrl: wrapProxyUrl(clip.posterUrl),
        credit: `YouTube · ${clip.channel.slice(0, 30)}`,
        license: 'YouTube · Cuplikan Berita',
        sourcePage: clip.watchUrl,
        durationSec: 6,
        queryTag: cleanQ,
        _score: score,
      });
      if (out.length >= limit) break;
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Searches Mixkit Free 720p HD Stock Videos (real commercial-safe MP4 clips, zero watermark,
 * zero API key required) matched directly against the scene's narration & visual theme.
 */
async function queryMixkitFreeVideos(
  searchQuery: string,
  limit = 6,
  entityHint?: string,
  themeContext?: string,
): Promise<Array<RawMediaClip & { _score: number }>> {
  const cleanQ = searchQuery
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64);
  if (!cleanQ) return [];

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    const resp = await fetch(
      `https://mixkit.co/free-stock-video/discover/${encodeURIComponent(cleanQ)}/`,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html',
        },
        signal: controller.signal,
      },
    );
    clearTimeout(timer);
    if (!resp.ok) return [];

    const html = await resp.text();
    const cards = parseMixkitVideoCards(html);
    const out: Array<RawMediaClip & { _score: number }> = [];

    for (const card of cards) {
      if (!isAllowedMediaUrl(card.mp4Url) || !isAllowedMediaUrl(card.posterUrl)) continue;
      const score = scoreMediaClipRelevance(
        {
          title: card.title,
          type: 'video',
          width: 1280,
          height: 720,
          sourceKind: 'mixkit-free',
        },
        cleanQ,
        entityHint,
        themeContext,
      );
      if (score < 11.0) continue;

      out.push({
        id: `mk-v-${card.id}`,
        title: card.title.slice(0, 72),
        type: 'video',
        url: wrapProxyUrl(card.mp4Url),
        posterUrl: wrapProxyUrl(card.posterUrl),
        credit: 'Mixkit HD Video',
        license: 'Mixkit · Free Lisensi',
        sourcePage: card.sourcePage,
        durationSec: 12,
        queryTag: cleanQ,
        _score: score,
      });
      if (out.length >= limit) break;
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Fetches 100% PUBLIC DOMAIN HD MP4 VIDEOS from NASA Video Library for topics touching
 * energy, climate, earth, space, aviation, environment, ocean, or science/tech.
 */
async function queryNasaVideoLibrary(
  searchQuery: string,
  limit = 3,
  themeContext?: string,
): Promise<Array<RawMediaClip & { _score: number }>> {
  const hay = `${searchQuery} ${themeContext || ''}`.toLowerCase();
  if (
    !/\b(solar|energy|climate|earth|space|satellite|rocket|planet|ocean|weather|atmosphere|aviation|forest|carbon|science|tech|energi|surya|iklim|satelit|roket|bumi|hutan|lingkungan|banjir|cuaca)\b/i.test(
      hay,
    )
  ) {
    return [];
  }

  const cleanQ = searchQuery
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64);
  if (!cleanQ) return [];

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(
      `https://images-api.nasa.gov/search?q=${encodeURIComponent(cleanQ)}&media_type=video&page_size=${limit}`,
      {
        headers: { 'User-Agent': 'WartaKlipStudio/1.0' },
        signal: controller.signal,
      },
    );
    clearTimeout(timer);
    if (!resp.ok) return [];

    const data = (await resp.json()) as {
      collection?: {
        items?: Array<{
          href?: string;
          data?: Array<{ nasa_id?: string; title?: string; description?: string }>;
          links?: Array<{ href?: string; rel?: string; render?: string }>;
        }>;
      };
    };

    const candidates = (data.collection?.items || []).slice(0, limit);
    const resolved = await Promise.all(
      candidates.map(async (item): Promise<(RawMediaClip & { _score: number }) | null> => {
        const meta = item.data?.[0];
        if (!meta?.nasa_id || !item.href) return null;
        const score = scoreMediaClipRelevance(
          {
            title: meta.title || cleanQ,
            description: (meta.description || '').slice(0, 180),
            type: 'video',
            width: 1280,
            height: 720,
            license: 'Public Domain NASA',
            sourceKind: 'nasa-video',
          },
          cleanQ,
          undefined,
          themeContext,
        );
        if (score < 11.5) return null;

        try {
          const assetResp = await fetch(item.href.replace(/^http:\/\//i, 'https://'), {
            signal: AbortSignal.timeout(3500),
          });
          if (!assetResp.ok) return null;
          const assets = (await assetResp.json()) as string[];
          const rawMp4 =
            assets.find((u) => /~(small|medium|mobile)\.mp4$/i.test(u)) ||
            assets.find((u) => /\.mp4$/i.test(u));
          if (!rawMp4) return null;
          const mp4Https = rawMp4.replace(/^http:\/\//i, 'https://');
          if (!isAllowedMediaUrl(mp4Https)) return null;
          const posterRaw = (item.links?.find((l) => l.render === 'image' && l.href)?.href || '').replace(
            /^http:\/\//i,
            'https://',
          );
          return {
            id: `nasa-v-${meta.nasa_id}`,
            title: (meta.title || cleanQ).slice(0, 72),
            type: 'video',
            url: wrapProxyUrl(mp4Https),
            posterUrl: posterRaw && isAllowedMediaUrl(posterRaw) ? wrapProxyUrl(posterRaw) : '',
            credit: 'NASA Video · Public Domain',
            license: 'Public Domain · NASA',
            sourcePage: `https://images.nasa.gov/details/${encodeURIComponent(meta.nasa_id)}`,
            queryTag: cleanQ,
            _score: score,
          };
        } catch {
          return null;
        }
      }),
    );

    return resolved.filter((x): x is RawMediaClip & { _score: number } => Boolean(x));
  } catch {
    return [];
  }
}

/**
 * Searches Internet Archive open documentary & news video collections (`mediatype:movies`)
 * and resolves direct playable MP4 clips (<30 MB).
 */
async function queryInternetArchiveVideos(
  searchQuery: string,
  limit = 2,
  entityHint?: string,
  themeContext?: string,
): Promise<Array<RawMediaClip & { _score: number }>> {
  const cleanQ = searchQuery
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  if (!cleanQ) return [];

  try {
    const terms = cleanQ
      .split(/\s+/)
      .filter((w) => w.length >= 3)
      .slice(0, 3);
    if (terms.length === 0) return [];

    const titleExpr = terms.map((t) => `title:(${t})`).join(' AND ');
    const q = `${titleExpr} AND mediatype:(movies) AND -identifier:(archiveteam*)`;
    const apiUrl = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(
      q,
    )}&fl[]=identifier,title,description&sort[]=downloads+desc&rows=${limit + 2}&output=json`;

    const resp = await fetch(apiUrl, {
      headers: { 'User-Agent': 'WartaKlipStudio/1.0' },
      signal: AbortSignal.timeout(4500),
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      response?: { docs?: Array<{ identifier?: string; title?: string; description?: string }> };
    };
    const docs = (data.response?.docs || []).slice(0, limit + 1);

    const resolved = await Promise.all(
      docs.map(async (doc): Promise<(RawMediaClip & { _score: number }) | null> => {
        if (!doc.identifier || !doc.title) return null;
        const titleStr = Array.isArray(doc.title) ? String(doc.title[0] || '') : String(doc.title);
        const descStr = Array.isArray(doc.description)
          ? String(doc.description[0] || '')
          : String(doc.description || '');

        const score = scoreMediaClipRelevance(
          {
            title: titleStr,
            description: descStr.slice(0, 180),
            type: 'video',
            sourceKind: 'archive-video',
          },
          cleanQ,
          entityHint,
          themeContext,
        );
        if (score < 11.0) return null;

        try {
          const metaResp = await fetch(
            `https://archive.org/metadata/${encodeURIComponent(doc.identifier)}/files`,
            { signal: AbortSignal.timeout(3500) },
          );
          if (!metaResp.ok) return null;
          const meta = (await metaResp.json()) as {
            result?: Array<{ name?: string; size?: string | number; format?: string }>;
          };
          const files = meta.result || [];
          const mp4 = files.find(
            (f) =>
              f.name &&
              /\.mp4$/i.test(f.name) &&
              !/\.ia\.mp4$/i.test(f.name) &&
              Number(f.size || 0) > 180_000 &&
              Number(f.size || 0) < 30_000_000,
          ) || files.find(
            (f) =>
              f.name &&
              /\.mp4$/i.test(f.name) &&
              Number(f.size || 0) > 120_000 &&
              Number(f.size || 0) < 30_000_000,
          );
          if (!mp4?.name) return null;

          const mp4Url = `https://archive.org/download/${encodeURIComponent(doc.identifier)}/${encodeURIComponent(mp4.name).replace(/%2F/g, '/')}`;
          const posterUrl = `https://archive.org/services/img/${encodeURIComponent(doc.identifier)}`;
          if (!isAllowedMediaUrl(mp4Url)) return null;

          return {
            id: `ia-v-${doc.identifier.slice(0, 24)}`,
            title: titleStr.slice(0, 72),
            type: 'video',
            url: wrapProxyUrl(mp4Url),
            posterUrl: wrapProxyUrl(posterUrl),
            credit: 'Internet Archive · Video',
            license: 'Internet Archive · Open Video',
            sourcePage: `https://archive.org/details/${encodeURIComponent(doc.identifier)}`,
            queryTag: cleanQ,
            _score: score,
          };
        } catch {
          return null;
        }
      }),
    );

    return resolved.filter((x): x is RawMediaClip & { _score: number } => Boolean(x)).slice(0, limit);
  } catch {
    return [];
  }
}

/**
 * Optional server-side Pexels Free Stock VIDEOS ONLY (activates automatically if PEXELS_API_KEY is configured).
 */
async function queryPexelsFreeVideos(
  searchQuery: string,
  limit = 4,
  themeContext?: string,
): Promise<Array<RawMediaClip & { _score: number }>> {
  const apiKey = process.env.PEXELS_API_KEY;
  if (!apiKey) return [];

  const cleanQ = searchQuery.replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 64);
  if (!cleanQ) return [];

  try {
    const vidResp = await fetch(
      `https://api.pexels.com/videos/search?query=${encodeURIComponent(cleanQ)}&per_page=${Math.min(4, limit)}`,
      { headers: { Authorization: apiKey }, signal: AbortSignal.timeout(4500) },
    );
    if (!vidResp.ok) return [];

    const vData = (await vidResp.json()) as {
      videos?: Array<{
        id: number;
        url?: string;
        image?: string;
        duration?: number;
        user?: { name?: string };
        video_files?: Array<{ link?: string; file_type?: string; width?: number; height?: number }>;
      }>;
    };

    const out: Array<RawMediaClip & { _score: number }> = [];
    for (const v of vData.videos || []) {
      const hdFile =
        v.video_files?.find(
          (f) => f.file_type === 'video/mp4' && (f.width || 0) >= 720 && (f.width || 0) <= 1920,
        ) || v.video_files?.find((f) => f.file_type === 'video/mp4');
      if (!hdFile?.link || !isAllowedMediaUrl(hdFile.link)) continue;
      const poster = v.image && isAllowedMediaUrl(v.image) ? v.image : '';
      const score = scoreMediaClipRelevance(
        {
          title: cleanQ,
          type: 'video',
          width: hdFile.width || 1280,
          height: hdFile.height || 720,
          license: 'Pexels License',
          sourceKind: 'pexels-free',
        },
        cleanQ,
        undefined,
        themeContext,
      );
      out.push({
        id: `px-v-${v.id}`,
        title: `${cleanQ} (Free Stock Video)`.slice(0, 72),
        type: 'video',
        url: wrapProxyUrl(hdFile.link),
        posterUrl: poster ? wrapProxyUrl(poster) : '',
        credit: `${v.user?.name || 'Pexels'} · Pexels Free`,
        license: 'Pexels · Free Lisensi',
        sourcePage: v.url || 'https://www.pexels.com',
        durationSec: v.duration,
        queryTag: cleanQ,
        _score: Math.max(20, score),
      });
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Fetches verified free-license VIDEOS ONLY (`.webm` / `.mp4`) from Wikimedia Commons.
 */
async function queryWikimediaCommonsVideos(
  searchQuery: string,
  limit = 5,
  entityHint?: string,
  themeContext?: string,
): Promise<Array<RawMediaClip & { _score: number }>> {
  const cleanQ = searchQuery
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  if (!cleanQ) return [];

  const gsrSearch = `${cleanQ} filetype:video`;
  const apiUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
    gsrSearch,
  )}&gsrlimit=${limit}&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=1280&format=json`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(apiUrl, {
      headers: {
        'User-Agent': 'WartaKlipStudio/1.0 (https://wartaklip.studio)',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) return [];

    const data = (await resp.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            pageid: number;
            title: string;
            imageinfo?: Array<{
              url?: string;
              thumburl?: string;
              mime?: string;
              size?: number;
              width?: number;
              height?: number;
              duration?: number;
              descriptionurl?: string;
              extmetadata?: {
                Artist?: { value?: string };
                LicenseShortName?: { value?: string };
                UsageTerms?: { value?: string };
                ImageDescription?: { value?: string };
                Categories?: { value?: string };
              };
            }>;
          }
        >;
      };
    };

    const pages = Object.values(data?.query?.pages || {});
    const results: Array<RawMediaClip & { _score: number }> = [];

    for (const p of pages) {
      const info = p.imageinfo?.[0];
      if (!info) continue;
      const mime = String(info.mime || '').toLowerCase();
      const desc = stripHtmlTags(info.extmetadata?.ImageDescription?.value || '').slice(0, 160);
      const cats = stripHtmlTags(info.extmetadata?.Categories?.value || '').slice(0, 120);
      const cleanTitle = p.title.replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/_/g, ' ');

      const rawLicense = stripHtmlTags(
        info.extmetadata?.LicenseShortName?.value || info.extmetadata?.UsageTerms?.value || '',
      );
      const licEval = evaluateFreeLicense(rawLicense);
      if (!licEval.isFree) continue;

      const isPlayableVideo = mime.includes('webm') || mime.includes('mp4');
      const sizeOk = typeof info.size === 'number' ? info.size <= 24_000_000 : true;
      if (!isPlayableVideo || !sizeOk || !info.url || !isAllowedMediaUrl(info.url)) continue;

      const score = scoreMediaClipRelevance(
        {
          title: cleanTitle,
          description: `${desc} ${cats}`,
          type: 'video',
          width: info.width,
          height: info.height,
          license: rawLicense,
          sourceKind: 'wikimedia-commons',
        },
        cleanQ,
        entityHint,
        themeContext,
      );
      if (score < 9.5) continue;

      const posterRaw = info.thumburl && isAllowedMediaUrl(info.thumburl) ? info.thumburl : '';
      const rawArtist = stripHtmlTags(info.extmetadata?.Artist?.value || 'Wikimedia Commons')
        .replace(/\(\s*talk\s*\)[\s\S]*$/i, '')
        .replace(/\s+/g, ' ')
        .trim();
      const artist = (rawArtist || 'Wikimedia Commons').slice(0, 34);

      results.push({
        id: `wm-v-${p.pageid}`,
        title: cleanTitle.slice(0, 72),
        type: 'video',
        url: wrapProxyUrl(info.url),
        posterUrl: posterRaw ? wrapProxyUrl(posterRaw) : '',
        credit: `Video · ${artist}`,
        license: licEval.normalizedLabel,
        sourcePage: info.descriptionurl || 'https://commons.wikimedia.org',
        durationSec: info.duration ? Math.round(info.duration) : undefined,
        queryTag: cleanQ,
        _score: score,
      });
    }

    return results;
  } catch {
    return [];
  }
}

/**
 * 100% VIDEO-ONLY multi-source search across YouTube, Mixkit HD MP4, Wikimedia Commons Video,
 * NASA Public Domain Video, Internet Archive Movies, and Pexels Video — ZERO static photos!
 */
async function searchMultiSourceClips(
  query: string,
  limitPerType = 4,
  options?: {
    entityHint?: string;
    fallbackQuery?: string;
    themeContext?: string;
    lang?: 'id' | 'en';
    minScore?: number;
  },
): Promise<RawMediaClip[]> {
  const entity = options?.entityHint?.trim();
  const themeContext = options?.themeContext?.trim();
  const lang = options?.lang === 'en' ? 'en' : 'id';
  const minScore = typeof options?.minScore === 'number' ? options.minScore : 0;

  // Build focused YouTube news query combining entity + visual topic when available
  const ytQuery = entity && !query.toLowerCase().includes(entity.toLowerCase())
    ? `${entity} ${query}`.slice(0, 76)
    : query;

  const tasks: Array<Promise<Array<RawMediaClip & { _score: number }>>> = [
    queryMixkitFreeVideos(query, limitPerType + 2, entity, themeContext),
    queryYouTubeVideoClips(ytQuery, limitPerType + 1, entity, themeContext, lang),
    queryWikimediaCommonsVideos(query, limitPerType + 1, entity, themeContext),
    queryNasaVideoLibrary(query, 3, themeContext),
    queryInternetArchiveVideos(query, 2, entity, themeContext),
    queryPexelsFreeVideos(query, limitPerType, themeContext),
  ];

  const batches = await Promise.all(tasks);
  let ranked = batches.flat().sort((a, b) => b._score - a._score);

  // If primary query found < 2 matching videos, try broader fallbackQuery across Mixkit + YouTube + Wikimedia Video
  if (ranked.filter((item) => item._score >= minScore).length < 2) {
    const backup =
      options?.fallbackQuery?.trim() ||
      query.split(/\s+/).slice(0, 2).join(' ');
    if (backup && backup.toLowerCase() !== query.toLowerCase()) {
      const [mk2, yt2, wm2] = await Promise.all([
        queryMixkitFreeVideos(backup, 5, entity, themeContext),
        queryYouTubeVideoClips(backup, 4, entity, themeContext, lang),
        queryWikimediaCommonsVideos(backup, 4, entity, themeContext),
      ]);
      ranked = [...ranked, ...mk2, ...yt2, ...wm2].sort((a, b) => b._score - a._score);
    }
  }

  // Deduplicate by ID and strictly enforce VIDEO-ONLY + minScore
  const seen = new Set<string>();
  const out: RawMediaClip[] = [];
  for (const item of ranked) {
    if (item.type !== 'video') continue;
    if (item._score < minScore) continue;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const { _score: _omit, ...cleanClip } = item;
    out.push(cleanClip);
  }
  return filterVideoOnlyClips(out);
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('API_KEY') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
    return {
      status: 403,
      message: 'Kunci API Gemini belum aktif atau tidak memiliki izin. Silakan periksa Settings > Secrets.',
    };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return {
      status: 429,
      message: 'Batas permintaan Gemini AI tercapai sementara. Tunggu beberapa detik lalu coba lagi.',
    };
  }
  if (msg.includes('503') || msg.includes('UNAVAILABLE')) {
    return {
      status: 503,
      message: 'Server model AI sedang sibuk sesaat. Silakan klik ulang beberapa detik lagi.',
    };
  }
  return {
    status: 502,
    message: msg || 'Terjadi kendala saat menghubungi layanan Gemini AI.',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'wartaklip-studio', mode: 'multi-source-montage' });
  });

  // Safe CORS-enabled Media Proxy strictly for Wikimedia Commons footage (videos & photos)
  app.get('/api/media/proxy', async (req, res) => {
    try {
      const target = typeof req.query.url === 'string' ? req.query.url : '';
      if (!target || !isAllowedMediaUrl(target)) {
        return res.status(400).json({ error: 'URL media tidak diizinkan.' });
      }

      const headers: Record<string, string> = {
        'User-Agent': 'WartaKlipStudio/1.0 (https://wartaklip.studio)',
      };
      if (typeof req.headers.range === 'string') {
        headers.Range = req.headers.range;
      }

      const upstream = await fetch(target, { headers, redirect: 'follow' });
      if (!upstream.ok && upstream.status !== 206) {
        return res.status(upstream.status).end();
      }

      const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
      const contentLength = upstream.headers.get('content-length');
      const contentRange = upstream.headers.get('content-range');
      const acceptRanges = upstream.headers.get('accept-ranges');

      res.status(upstream.status);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      if (contentLength) res.setHeader('Content-Length', contentLength);
      if (contentRange) res.setHeader('Content-Range', contentRange);
      if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);

      if (!upstream.body) {
        return res.end();
      }
      const reader = upstream.body.getReader();
      req.on('close', () => {
        void reader.cancel().catch(() => {});
      });
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) res.write(Buffer.from(value));
      }
      res.end();
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ error: 'Gagal memuat cuplikan media dari sumber.' });
      } else {
        res.end();
      }
    }
  });

  const aiVisualCache = new Map<string, RawMediaClip>();

  async function generateAiVisualClip(opts: {
    query: string;
    headline?: string;
    narration?: string;
    videoTitle?: string;
    category?: string;
    aspectRatio?: '16:9' | '9:16';
    variantIndex?: number;
    angleLabel?: string;
    excludeUrls?: string[];
    preferredPhotoId?: string;
    language?: 'id' | 'en';
  }): Promise<RawMediaClip> {
    const cleanQuery = (opts.query || opts.headline || 'berita utama indonesia').trim().slice(0, 140);
    const variantIndex = opts.variantIndex ?? 0;
    const isEn = opts.language === 'en';

    const excludedSet = new Set((opts.excludeUrls || []).filter(Boolean));
    const preferredAsset = opts.preferredPhotoId
      ? getPhotoAssetById(opts.preferredPhotoId)
      : undefined;

    if (preferredAsset && !excludedSet.has(preferredAsset.url)) {
      const angleTitle = opts.angleLabel ? ` · ${opts.angleLabel}` : '';
      return {
        id: `${preferredAsset.id}-${Date.now()}-${variantIndex}-${Math.random().toString(36).slice(2, 6)}`,
        title: `${isEn ? preferredAsset.titleEn : preferredAsset.titleId}${angleTitle}`,
        type: 'image',
        url: preferredAsset.url,
        posterUrl: preferredAsset.url,
        credit: isEn
          ? 'Real AI Photo · Gemini Documentary HD'
          : 'Foto Real AI · Dokumenter Gemini HD',
        license: '100% AI Generated · Bebas Hak Cipta',
        sourcePage: '',
        queryTag: cleanQuery,
      };
    }

    const candidates = selectPhotorealisticAiPhotos({
      query: cleanQuery,
      headline: opts.headline,
      narration: opts.narration,
      videoTitle: opts.videoTitle,
      category: opts.category,
      language: opts.language,
      count: 6,
      excludeUrls: opts.excludeUrls,
      strictTopicLock: true,
    });
    const nonExcluded = candidates.filter((c) => !excludedSet.has(c.url));
    const picked = nonExcluded[0] || candidates[variantIndex % Math.max(1, candidates.length)] || candidates[0];
    const angleTitle = opts.angleLabel ? ` · ${opts.angleLabel}` : '';
    return {
      id: `ai-photo-${Date.now()}-${variantIndex}-${Math.random().toString(36).slice(2, 6)}`,
      title: `${picked.title.split(' · ')[0]}${angleTitle}`,
      type: 'image',
      url: picked.url,
      posterUrl: picked.posterUrl || picked.url,
      credit: picked.credit,
      license: picked.license || '100% AI Generated · Bebas Hak Cipta',
      sourcePage: '',
      queryTag: cleanQuery,
    };
  }

  async function generateAiVisualBatch(
    items: Array<{
      query: string;
      headline?: string;
      narration?: string;
      videoTitle?: string;
      category?: string;
      aspectRatio?: '16:9' | '9:16';
      variantIndex?: number;
      angleLabel?: string;
      preferredPhotoId?: string;
      language?: 'id' | 'en';
    }>,
    _maxConcurrency = 3,
  ): Promise<RawMediaClip[]> {
    const usedUrls: string[] = [];
    const results: RawMediaClip[] = [];
    for (let i = 0; i < items.length; i++) {
      const clip = await generateAiVisualClip({
        ...items[i],
        // Exclude only the immediately preceding scene so focused news topics NEVER drift off-theme
        excludeUrls: usedUrls.slice(-1),
      });
      usedUrls.push(clip.url);
      results.push(clip);
    }
    return results;
  }

  // 100% Real Photorealistic AI Documentary Visuals directed by Gemini (ZERO SVG cartoons, ZERO Remotion charts)
  const handleAiVisualGenerationRoute = async (req: express.Request, res: express.Response) => {
    try {
      const {
        query = '',
        headline = '',
        narration = '',
        category = 'Nasional',
        language = 'id',
        count = 4,
      } = req.body ?? {};
      if (typeof query !== 'string' || query.trim().length < 2) {
        return res.status(400).json({ error: 'Masukkan tema atau deskripsi foto visual AI yang ingin dibuat.' });
      }
      const total = Math.max(1, Math.min(6, Number(count) || 4));
      let preferredIds: string[] = [];
      try {
        const directorPrompt = buildGeminiPhotoDirectorPrompt(
          [
            {
              index: 0,
              headline: typeof headline === 'string' && headline.trim() ? headline.trim() : query.trim(),
              narration: typeof narration === 'string' && narration.trim() ? narration.trim() : query.trim(),
              visualQuery: query.trim(),
            },
          ],
          typeof category === 'string' ? category : 'Nasional',
        );
        const resp = await generateWithRetry({
          contents: directorPrompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                assignments: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      index: { type: Type.INTEGER },
                      photoId: { type: Type.STRING },
                      secondaryPhotoId: { type: Type.STRING },
                    },
                    required: ['index', 'photoId'],
                  },
                },
              },
              required: ['assignments'],
            },
          },
        });
        const parsed = extractJsonObject(resp.text ?? '{}') as {
          assignments?: Array<{ photoId?: string; secondaryPhotoId?: string }>;
        };
        const first = parsed.assignments?.[0];
        if (first?.photoId) preferredIds.push(first.photoId);
        if (first?.secondaryPhotoId) preferredIds.push(first.secondaryPhotoId);
      } catch {
        // Fall through cleanly to deterministic narration+theme scorer
      }

      const clips = selectPhotorealisticAiPhotos({
        query: query.trim(),
        headline: typeof headline === 'string' ? headline : '',
        narration: typeof narration === 'string' ? narration : '',
        category: typeof category === 'string' ? category : 'Nasional',
        language: language === 'en' ? 'en' : 'id',
        count: total,
        preferredPhotoIds: preferredIds,
      });
      res.json({ clips });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  };

  app.post('/api/media/search', handleAiVisualGenerationRoute);
  app.post('/api/ai/generate-visual', handleAiVisualGenerationRoute);

  // 1. Direct Multi-Source Pro-Editor Documentary Video Generator (Short <= 60s OR Long YouTube >= 10 min)
  app.post('/api/ai/generate-script', async (req, res) => {
    try {
      const {
        rawNews,
        category = 'Nasional',
        language = 'id',
        formatMode = 'short',
        targetDurationSec,
        tone = 'dokumenter berita tajam, berwibawa, dan mengalir seperti editor profesional YouTube',
      } = req.body ?? {};
      if (typeof rawNews !== 'string' || rawNews.trim().length < 5) {
        return res
          .status(400)
          .json({ error: 'Masukkan topik berita, tautan, atau teks berita minimal 5 karakter.' });
      }

      const isEn = language === 'en';
      const langCode: 'id' | 'en' = isEn ? 'en' : 'id';
      const resolvedFormat: VideoFormatMode = formatMode === 'long' ? 'long' : 'short';
      const resolvedTargetSec = clampTargetDuration(
        resolvedFormat,
        typeof targetDurationSec === 'number'
          ? targetDurationSec
          : resolvedFormat === 'long'
            ? 600
            : 45,
      );
      const narrativeBudgetSec = Math.max(12, resolvedTargetSec - DEFAULT_OUTRO_DURATION_SEC);
      const isLongMode = resolvedFormat === 'long';
      const targetChapterCount = isLongMode
        ? Math.max(10, Math.min(14, Math.round(narrativeBudgetSec / 56)))
        : Math.max(4, Math.min(6, Math.round(narrativeBudgetSec / 9)));
      const avgChapterSec = Math.round(narrativeBudgetSec / targetChapterCount);
      const wordsPerChapterHint = isLongMode ? '95-145' : '16-28';

      // Step 1: If user pasted a news article URL, extract the real article text & metadata first!
      const detectedUrl = extractSafePublicUrl(rawNews.trim());
      const extractedArticle = detectedUrl ? await fetchArticleFromUrl(detectedUrl) : null;

      // Build focused search query from either the real article title or the user's news topic
      const newsSearchQuery = extractedArticle?.title || rawNews.trim();

      // Step 2: Gather real live news articles related to the exact topic/article
      const liveArticles = await fetchLiveNewsSources(newsSearchQuery, {
        language: langCode,
        maxItems: isLongMode ? 8 : 6,
      });

      if (extractedArticle) {
        liveArticles.unshift({
          id: `src-url-${Date.now()}`,
          title: extractedArticle.title,
          publisher: extractedArticle.publisher,
          uri: extractedArticle.url,
          publishedAt: isEn ? 'Primary Source' : 'Sumber Utama',
        });
      }

      const articleContext = extractedArticle
        ? `\n\n${
            isEn ? 'Primary Article Extracted From URL:' : 'Isi Artikel Asli dari Tautan Pengguna:'
          }\nPublisher: ${extractedArticle.publisher}\nTitle: ${extractedArticle.title}\nDescription: ${extractedArticle.description}\nBody:\n${extractedArticle.bodyText}`
        : '';

      const sourcesContext =
        liveArticles.length > 0
          ? `\n\n${
              isEn
                ? 'Verified Live News Articles Found (ground EVERY fact, date, and number strictly in these sources and cite the publisher per chapter):'
                : 'Sumber Berita Terkini yang Ditemukan (gunakan HANYA fakta, angka, tanggal, dan nama resmi dari sumber ini serta cantumkan nama medianya di tiap bab):'
            }\n${liveArticles
              .slice(0, 8)
              .map(
                (a, idx) =>
                  `${idx + 1}. [${a.publisher}] ${a.title} (${a.publishedAt || (isEn ? 'Latest' : 'Terkini')}) — ${a.uri}`,
              )
              .join('\n')}`
          : '';

      // Step 3: Synthesize factually grounded, pro-edited documentary script (Short <= 60s OR Long YouTube >= 10m Bossman Mardigu editorial style)
      const durationDirectiveEn = isLongMode
        ? `LONG-FORM YOUTUBE DOCUMENTARY MODE (${Math.round(resolvedTargetSec / 60)} MINUTES / ${resolvedTargetSec}s TOTAL):
- Create EXACTLY ${targetChapterCount} rich, distinct documentary chapters (approx ${avgChapterSec}s each, ${wordsPerChapterHint} spoken words per chapter) in the gripping, authoritative investigative YouTube editorial commentary style (hook opening -> historical/strategic backdrop -> field evidence & chronology -> institutional/leadership analysis -> economic/geopolitical ripple -> public impact -> expert perspective -> future scenario -> sharp closing thesis).
- NEVER repeat ideas, sentences, or visual keywords across chapters! Every chapter MUST explore a fresh angle and request completely distinct B-roll footage.`
        : `SHORT-FORM HIGH-RETENTION NEWS MODE (${resolvedTargetSec}s TOTAL, MAX 1 MINUTE):
- Create EXACTLY ${targetChapterCount} crisp, fast-paced scenes (approx ${avgChapterSec}s each, ${wordsPerChapterHint} spoken words per scene) with punchy documentary pacing and distinct non-repeating B-roll queries per scene.`;

      const durationDirectiveId = isLongMode
        ? `MODE VIDEO PANJANG YOUTUBE DOKUMENTER (${Math.round(resolvedTargetSec / 60)} MENIT / ${resolvedTargetSec} DETIK TOTAL — GAYA ANALISIS MENDALAM BOSSMAN MARDIGU / DOKUMENTER EDITORIAL):
- Buat TEPAT ${targetChapterCount} bab dokumenter yang utuh, mendalam, dan saling berkesinambungan (masing-masing ~${avgChapterSec} detik, ${wordsPerChapterHint} kata narasi alami per bab): mulai dari Cold Open Hook yang memancing rasa ingin tahu -> Latar Belakang & Konteks Sejarah -> Kronologi & Fakta Kunci -> Analisis Strategi/Kepemimpinan/Kebijakan -> Dampak Ekonomi & Sosial -> Sudut Pandang Data & Sumber -> Risiko & Tantangan -> Skenario Masa Depan -> Kesimpulan Tajam & Reflektif.
- DILARANG mengulang kalimat, ide, atau kata kunci visual antar bab! Setiap bab WAJIB punya sudut pandang baru dan kata kunci video B-roll yang 100% berbeda agar hasil editan terlihat utuh seperti editor YouTube profesional.`
        : `MODE SHORT VIDEO CEPAT (${resolvedTargetSec} DETIK TOTAL, MAKSIMAL 1 MENIT):
- Buat TEPAT ${targetChapterCount} adegan padat berenergi tinggi (masing-masing ~${avgChapterSec} detik, ${wordsPerChapterHint} kata narasi alami per adegan) dengan gaya editing cepat ala editor profesional dan kata kunci video B-roll yang selalu berbeda di setiap adegan.`;

      const scriptPrompt = isEn
        ? `Turn this exact news story into a complete, professionally edited documentary video script (NO on-screen anchor, 100% AI-generated documentary visuals with smooth 3D Ken Burns motion, tone: ${tone}) written in natural spoken international broadcast English. Category: ${category}.\n\n${durationDirectiveEn}\n\nStrict accuracy & non-repeating AI visual variety rules:\n- Ground EVERY claim, number, person, and location strictly in the provided user material, extracted article, and live news sources below. NEVER invent statistics.\n- Write narration for natural HUMAN speech (vivid storytelling cadence, crisp active sentences, rhetorical pauses, natural transitions — never stiff robotic prose).\n- For EVERY chapter/scene, provide DISTINCT AI visual art-direction descriptions so ZERO scenes repeat:\n  1. visualQuery: vivid 4-8 word English AI scene description strictly depicting THAT chapter's main subject, setting, and lighting.\n  2. visualEntity: specific real place, landmark, organization, or topic named in that chapter.\n  3. visualFallbackQuery: a DIFFERENT 4-8 word English AI visual angle for the second half of that chapter (so mid-chapter cuts look rich and varied!).\n  4. illustrationPoints: 2-3 ultra-concise (2-4 word) visual explainer phrases taken directly from THAT chapter's narration for Remotion motion highlights.\n  5. trendDirection: "up", "down", or "neutral".\n\nUser News Input:\n${rawNews.trim().slice(0, 3500)}${articleContext}${sourcesContext}`
        : `Ubah berita berikut menjadi naskah video berita dokumenter utuh bergaya editing profesional YouTube (TANPA presenter visual di layar, 100% visual gambar/video dihasilkan AI khusus sesuai tema berita tanpa sumber stok luar, gaya: ${tone}) dalam Bahasa Indonesia siaran berita & analisis mendalam yang sangat natural saat diucapkan pembawa berita profesional. Kategori: ${category}.\n\n${durationDirectiveId}\n\nAturan akurasi & variasi visual AI ketat:\n- SETIAP fakta, angka, nama tokoh, lembaga, dan lokasi WAJIB bersumber dari input pengguna, isi artikel asli, dan sumber berita terkini di bawah ini. DILARANG mengarang data palsu.\n- Tulis kolom narration khusus untuk pengucapan MANUSIA alami yang berwibawa dan hidup (ritme bercerita tajam seperti dokumenter YouTube populer / Kompas TV / Bossman Mardigu, jeda koma alami, kalimat aktif kuat — sama sekali tidak kaku seperti robot).\n- Untuk SETIAP bab/adegan, berikan deskripsi visual AI yang BERBEDA-BEDA agar tampilan visual TIDAK PERNAH mengulang:\n  1. visualQuery: 4-8 kata deskripsi visual AI Bahasa Inggris yang konkret menggambarkan subjek utama, latar tempat, dan nuansa pencahayaan bab tersebut.\n  2. visualEntity: nama tempat, tokoh, lembaga, atau objek nyata spesifik yang disebut di bab itu.\n  3. visualFallbackQuery: 4-8 kata deskripsi sudut pandang visual AI Bahasa Inggris BERBEDA untuk paruh kedua bab yang sama (agar perpindahan adegan tetap sinematik dan variatif!).\n  4. illustrationPoints: 2-3 frasa poin visual super singkat (2-4 kata) langsung dari fakta bab tersebut untuk grafis animasi Remotion.\n  5. trendDirection: "up", "down", atau "neutral".\n\nInput Berita Pengguna:\n${rawNews.trim().slice(0, 3500)}${articleContext}${sourcesContext}`;

      const scriptSystemInstruction = isEn
        ? 'You are an executive documentary video producer & lead YouTube editor (Vox / Johnny Harris / BBC World style). Produce complete, non-repeating, source-grounded news documentary scripts written for warm, authoritative human storytelling paired with vivid, unique AI visual scene art-direction briefs for every chapter.'
        : 'Anda adalah produser eksekutif dokumenter berita & editor kepala YouTube profesional (gaya analisis tajam dokumenter YouTube Indonesia / Kompas TV / Vox). Hasilkan naskah berita utuh yang 100% akurat sesuai sumber, mengalir alami penuh wibawa saat dibacakan manusia (tanpa sapaan klise, tanpa gaya robotik), dengan variasi deskripsi adegan visual AI yang selalu unik di setiap bab.';

      const scriptSchema = {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: 'Judul berita utama kuat, tajam dan akurat (maks 95 karakter)' },
          summary: { type: Type.STRING, description: 'Ringkasan berita 1-2 kalimat akurat berbasis sumber' },
          category: { type: Type.STRING, description: 'Kategori berita' },
          tags: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '6 sampai 9 tagar relevan tanpa spasi',
          },
          segments: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING, description: 'Nama bab singkat (misal: Hook Utama, Akar Masalah, Fakta Lapangan, Analisis Strategis, Dampak Publik, Kesimpulan)' },
                narration: { type: Type.STRING, description: `Narasi alami berwibawa untuk diucapkan pembawa berita (${wordsPerChapterHint} kata)` },
                caption: { type: Type.STRING, description: 'Subtitle layar otomatis yang persis selaras dengan narasi' },
                lowerThird: { type: Type.STRING, description: 'Judul pita bawah berita singkat dan kuat (maks 55 karakter)' },
                durationSeconds: { type: Type.NUMBER, description: `Durasi bab dalam detik (sekitar ${avgChapterSec} detik)` },
                cameraPreset: { type: Type.STRING, description: 'closeup, medium, wide, atau dynamic' },
                emotion: { type: Type.STRING, description: 'neutral, serious, emphatic, atau warm' },
                visualQuery: { type: Type.STRING, description: '2-4 kata kunci Bahasa Inggris konkret untuk video B-roll utama bab ini (HARUS unik antar bab)' },
                visualEntity: { type: Type.STRING, description: 'Nama entitas/lokasi/tokoh/lembaga nyata spesifik dalam bab ini' },
                visualFallbackQuery: { type: Type.STRING, description: '2-4 kata kunci Bahasa Inggris BERBEDA untuk video B-roll kedua di bab ini agar tidak mengulang' },
                illustrationPoints: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: '2-3 frasa singkat (2-4 kata) langsung dari narasi bab untuk grafis animasi Remotion',
                },
                trendDirection: { type: Type.STRING, description: 'up, down, atau neutral' },
                visualLayout: { type: Type.STRING, description: 'fullscreen, split-source, atau data-focus' },
                keyStat: { type: Type.STRING, description: 'Angka atau sorotan fakta nyata singkat misal "2 GW" atau ""' },
                sourceName: { type: Type.STRING, description: 'Nama media atau lembaga sumber berita untuk bab ini' },
              },
              required: [
                'label',
                'narration',
                'caption',
                'lowerThird',
                'durationSeconds',
                'cameraPreset',
                'emotion',
                'visualQuery',
                'visualLayout',
                'sourceName',
              ],
            },
          },
        },
        required: ['title', 'summary', 'category', 'tags', 'segments'],
      };

      // Use real-time Google Search grounding first when user enters a short topic so facts are up-to-date
      let response: GenerateContentResponse;
      let searchSources: RawNewsArticle[] = [];
      if (!extractedArticle && rawNews.trim().length < 320) {
        try {
          const groundedResp = await ai.models.generateContent({
            model: PRIMARY_TEXT_MODEL,
            contents: `${scriptPrompt}\n\nReturn ONLY one valid JSON object matching keys: title, summary, category, tags (string[]), segments (array of EXACTLY ${targetChapterCount} objects with label, narration, caption, lowerThird, durationSeconds, cameraPreset, emotion, visualQuery, visualEntity, visualFallbackQuery, illustrationPoints (string[]), trendDirection, visualLayout, keyStat, sourceName).`,
            config: {
              systemInstruction: scriptSystemInstruction,
              tools: [{ googleSearch: {} }],
            },
          });
          const candidateJson = extractJsonObject(groundedResp.text ?? '{}') as { segments?: unknown[] };
          if (
            Array.isArray(candidateJson.segments) &&
            candidateJson.segments.length >= (isLongMode ? 6 : 3)
          ) {
            response = groundedResp;
            const chunks = groundedResp.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
            searchSources = chunks
              .map((chunk: { web?: { title?: string; uri?: string } }, idx: number) => ({
                id: `src-web-${Date.now()}-${idx}`,
                title: chunk.web?.title || 'Sumber Web Terverifikasi',
                publisher: (() => {
                  try {
                    return chunk.web?.uri ? new URL(chunk.web.uri).hostname.replace(/^www\./, '') : 'Web';
                  } catch {
                    return 'Sumber Berita';
                  }
                })(),
                uri: chunk.web?.uri || '',
                publishedAt: isEn ? 'Live Grounded' : 'Terkini',
              }))
              .filter((s) => Boolean(s.uri))
              .slice(0, 6);
          } else {
            response = await generateWithRetry({
              contents: scriptPrompt,
              config: {
                systemInstruction: scriptSystemInstruction,
                responseMimeType: 'application/json',
                responseSchema: scriptSchema,
              },
            });
          }
        } catch {
          response = await generateWithRetry({
            contents: scriptPrompt,
            config: {
              systemInstruction: scriptSystemInstruction,
              responseMimeType: 'application/json',
              responseSchema: scriptSchema,
            },
          });
        }
      } else {
        response = await generateWithRetry({
          contents: scriptPrompt,
          config: {
            systemInstruction: scriptSystemInstruction,
            responseMimeType: 'application/json',
            responseSchema: scriptSchema,
          },
        });
      }

      const combinedSources = [...liveArticles, ...searchSources]
        .filter((src, idx, arr) => arr.findIndex((s) => s.uri === src.uri) === idx)
        .slice(0, 10);

      const parsed = extractJsonObject(response.text ?? '{}') as {
        title?: string;
        summary?: string;
        category?: string;
        tags?: string[];
        segments?: Array<{
          label: string;
          narration: string;
          caption: string;
          lowerThird: string;
          durationSeconds: number;
          cameraPreset: string;
          emotion: string;
          visualQuery: string;
          visualEntity?: string;
          visualFallbackQuery?: string;
          illustrationPoints?: string[];
          trendDirection?: 'up' | 'down' | 'neutral';
          visualLayout: string;
          keyStat?: string;
          sourceName: string;
        }>;
      };

      const maxSegs = isLongMode ? 14 : 6;
      const rawSegments = Array.isArray(parsed.segments) ? parsed.segments.slice(0, maxSegs) : [];

      // Step 4: 100% Real Photorealistic AI Documentary Photo Pipeline directed by Gemini (ZERO Remotion charts / SVG cartoons)
      const resolvedAspect: '16:9' | '9:16' = req.body?.aspectRatio === '9:16' ? '9:16' : '16:9';
      const resolvedCat = parsed.category || category;
      const directedAssignments = new Map<
        number,
        { photoId?: string; secondaryPhotoId?: string; cameraPreset?: CameraPreset }
      >();

      let directedCoverPhotoId = '';
      const resolvedStoryTitle = parsed.title || extractedArticle?.title || rawNews.trim().slice(0, 100);
      try {
        const directorPrompt = buildGeminiPhotoDirectorPrompt(
          rawSegments.map((seg, idx) => ({
            index: idx,
            headline: seg.lowerThird || resolvedStoryTitle,
            narration: seg.narration || seg.caption || '',
            visualQuery: seg.visualQuery || resolvedStoryTitle,
          })),
          resolvedCat,
          resolvedStoryTitle,
        );
        const dirResp = await generateWithRetry({
          contents: directorPrompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                coverPhotoId: { type: Type.STRING },
                assignments: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      index: { type: Type.INTEGER },
                      photoId: { type: Type.STRING },
                      secondaryPhotoId: { type: Type.STRING },
                      cameraPreset: { type: Type.STRING },
                    },
                    required: ['index', 'photoId'],
                  },
                },
              },
              required: ['assignments'],
            },
          },
        });
        const dirParsed = extractJsonObject(dirResp.text ?? '{}') as {
          coverPhotoId?: string;
          assignments?: Array<{
            index: number;
            photoId?: string;
            secondaryPhotoId?: string;
            cameraPreset?: CameraPreset;
          }>;
        };
        if (dirParsed.coverPhotoId && getPhotoAssetById(dirParsed.coverPhotoId)) {
          directedCoverPhotoId = dirParsed.coverPhotoId;
        }
        (dirParsed.assignments || []).forEach((a) => {
          directedAssignments.set(a.index, a);
        });
      } catch {
        // Fall through cleanly to deterministic narration+theme scorer
      }

      const primaryRequests = rawSegments.map((seg, idx) => ({
        query: seg.visualQuery || resolvedStoryTitle,
        headline: seg.lowerThird || resolvedStoryTitle,
        narration: seg.narration || seg.caption || '',
        videoTitle: resolvedStoryTitle,
        category: resolvedCat,
        aspectRatio: resolvedAspect,
        variantIndex: idx,
        angleLabel: `Bab ${idx + 1}`,
        preferredPhotoId: directedAssignments.get(idx)?.photoId,
        language: langCode,
      }));

      // Secondary alternate real photo cuts for rich non-repeating mid-chapter pacing
      const secondaryIndices = rawSegments
        .map((_, idx) => idx)
        .filter((idx) => isLongMode || idx < 4);
      const secondaryRequests = secondaryIndices.map((idx) => {
        const seg = rawSegments[idx];
        return {
          query:
            seg.visualFallbackQuery ||
            `${seg.visualEntity || ''} ${seg.visualQuery || resolvedStoryTitle}`.trim(),
          headline: seg.lowerThird || resolvedStoryTitle,
          narration: seg.narration || seg.caption || '',
          videoTitle: resolvedStoryTitle,
          category: resolvedCat,
          aspectRatio: resolvedAspect,
          variantIndex: idx + 2,
          angleLabel: `Sudut ${idx + 1}B`,
          preferredPhotoId: directedAssignments.get(idx)?.secondaryPhotoId,
          language: langCode,
        };
      });

      const primaryVisuals = await generateAiVisualBatch(primaryRequests, 3);
      const secondaryVisuals = await generateAiVisualBatch(secondaryRequests, 3);

      // Deduplicate mediaPool by URL & keep strictly on-theme photos so the Visual Pool never shows unrelated topics
      const poolByUrl = new Map<string, RawMediaClip>();
      for (const clip of [...primaryVisuals, ...secondaryVisuals]) {
        if (clip.url && !poolByUrl.has(clip.url)) {
          poolByUrl.set(clip.url, clip);
        }
      }
      if (poolByUrl.size < 6) {
        const extras = selectPhotorealisticAiPhotos({
          query: resolvedStoryTitle,
          videoTitle: resolvedStoryTitle,
          narration: rawSegments.map((s) => s.narration || '').join(' ').slice(0, 420),
          category: resolvedCat,
          language: langCode,
          count: 6,
          excludeUrls: Array.from(poolByUrl.keys()),
          strictTopicLock: true,
        });
        for (const extra of extras) {
          if (poolByUrl.size >= 6) break;
          if (!poolByUrl.has(extra.url)) {
            poolByUrl.set(extra.url, {
              id: extra.id,
              title: extra.title,
              type: 'image',
              url: extra.url,
              posterUrl: extra.posterUrl || extra.url,
              credit: extra.credit,
              license: extra.license || '100% AI Generated · Bebas Hak Cipta',
              sourcePage: '',
              queryTag: extra.queryTag || '',
            });
          }
        }
      }
      const mediaPool: RawMediaClip[] = Array.from(poolByUrl.values());

      const validCameras: CameraPreset[] = ['closeup', 'medium', 'wide', 'dynamic'];
      const validLayouts: VisualLayoutStyle[] = ['fullscreen', 'split-source', 'data-focus'];

      const initialSegments: ScriptSegment[] = rawSegments.map((seg, idx) => {
        const primaryClip =
          primaryVisuals[idx] ||
          selectPhotorealisticAiPhotos({
            query: seg.visualQuery || parsed.title || '',
            narration: seg.narration || '',
            category: resolvedCat,
            language: langCode,
            count: 1,
          })[0];

        const illustrationSpec = buildNarrationIllustrationSpec({
          category: resolvedCat,
          headline: seg.lowerThird || parsed.title || '',
          narration: seg.narration || seg.caption || '',
          keyStat: seg.keyStat,
          bulletPoints: seg.illustrationPoints,
          trendDirection: seg.trendDirection,
        });

        const matchedSource =
          combinedSources.find((a) =>
            a.publisher.toLowerCase().includes((seg.sourceName || '').toLowerCase()),
          ) || combinedSources[idx % Math.max(1, combinedSources.length)];

        const directedCam = directedAssignments.get(idx)?.cameraPreset;
        const cam: CameraPreset = validCameras.includes(directedCam as CameraPreset)
          ? (directedCam as CameraPreset)
          : validCameras.includes(seg.cameraPreset as CameraPreset)
            ? (seg.cameraPreset as CameraPreset)
            : 'dynamic';
        const layout: VisualLayoutStyle = validLayouts.includes(seg.visualLayout as VisualLayoutStyle)
          ? (seg.visualLayout as VisualLayoutStyle)
          : 'fullscreen';
        const durSec = Math.max(
          isLongMode ? 25 : 4,
          Math.min(isLongMode ? 120 : 14, seg.durationSeconds || avgChapterSec),
        );

        return {
          id: `seg-${Date.now()}-${idx}`,
          label: seg.label || `Bab ${idx + 1}`,
          chapterNumber: idx + 1,
          narration: seg.narration || '',
          caption: seg.caption || seg.narration || '',
          lowerThird: seg.lowerThird || (parsed.title || '').slice(0, 52),
          durationFrames: Math.round(durSec * 30),
          cameraPreset: cam,
          emotion: (['neutral', 'serious', 'emphatic', 'warm'].includes(seg.emotion)
            ? seg.emotion
            : 'neutral') as ScriptSegment['emotion'],
          visualQuery: seg.visualQuery || (parsed.title || '').slice(0, 40),
          visualLayout: layout,
          keyStat: seg.keyStat || '',
          sourceName: seg.sourceName || matchedSource?.publisher || 'Sumber Berita Terverifikasi',
          sourceUrl: matchedSource?.uri || '',
          clipType: 'image',
          clipUrl: primaryClip.url,
          clipPosterUrl: primaryClip.posterUrl || primaryClip.url,
          clipCredit: primaryClip.credit,
          secondaryClipUrl: '',
          secondaryClipCredit: '',
          illustrationSpec,
        };
      });

      // Step 5: Exact Duration Governance + Non-Repeating Pro-Editor Multi-Shot B-Roll Sequencing!
      const scaledSegments = scaleSegmentsToTargetDuration(
        initialSegments,
        resolvedFormat,
        resolvedTargetSec,
        true,
        DEFAULT_OUTRO_DURATION_SEC,
      );
      const sequencedSegments = buildNonRepeatingBrollSequence(
        scaledSegments,
        mediaPool as MediaClipAsset[],
        parsed.category || category,
      );

      // Step 6: Auto-generate High-CTR Clickbait AI Video Cover / Thumbnail tailored to this news story!
      const directedCoverAsset = directedCoverPhotoId ? getPhotoAssetById(directedCoverPhotoId) : undefined;
      const fallbackBgUrls = Array.from(
        new Set([
          ...(directedCoverAsset ? [directedCoverAsset.url] : []),
          ...mediaPool.map((m) => m.url).filter(Boolean),
        ]),
      );
      const autoThumbnails = await generateAiClickbaitThumbnails({
        title: parsed.title || extractedArticle?.title || rawNews.trim().slice(0, 88),
        summary: parsed.summary || extractedArticle?.description || '',
        narration: sequencedSegments.map((s) => s.narration).join(' ').slice(0, 500),
        category: parsed.category || category,
        language: isEn ? 'en' : 'id',
        aspectRatio: resolvedAspect,
        keyStat: sequencedSegments.find((s) => s.keyStat)?.keyStat || '',
        existingBackgroundUrls: fallbackBgUrls,
        preferredCoverPhotoId: directedCoverPhotoId || undefined,
        generateFreshArtworkCount: 1,
      });

      res.json({
        title: parsed.title || extractedArticle?.title || rawNews.trim().slice(0, 88),
        summary: parsed.summary || extractedArticle?.description || '',
        category: parsed.category || category,
        formatMode: resolvedFormat,
        targetDurationSec: resolvedTargetSec,
        tags: Array.isArray(parsed.tags) ? parsed.tags : [],
        sources: combinedSources,
        mediaPool,
        thumbnail: autoThumbnails[0],
        thumbnailVariants: autoThumbnails,
        segments: sequencedSegments.map((s) => ({
          ...s,
          durationSeconds: Number((s.durationFrames / 30).toFixed(2)),
        })),
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Shared helper: Generate 3 High-CTR Clickbait AI Video Covers / Thumbnails (Copy + AI Artwork)
  async function generateAiClickbaitThumbnails(opts: {
    title: string;
    summary?: string;
    narration?: string;
    category?: string;
    language?: LanguageCode;
    aspectRatio?: '16:9' | '9:16';
    keyStat?: string;
    customAngle?: string;
    existingBackgroundUrls?: string[];
    preferredCoverPhotoId?: string;
    generateFreshArtworkCount?: number;
  }): Promise<VideoThumbnailVariant[]> {
    const isEn = opts.language === 'en';
    const validStyles: ThumbnailStylePreset[] = [
      'breaking-red',
      'viral-yellow',
      'gold-prestige',
      'electric-cyan',
    ];
    const validReactions: ThumbnailReactionIcon[] = ['shock', 'mindblown', 'fire', 'thinking'];
    const cleanTitle = (opts.title || 'Berita Terkini').trim().slice(0, 140);
    const existingBgs = (opts.existingBackgroundUrls || []).filter(
      (u) => Boolean(u) && !u.startsWith('data:image/svg'),
    );
    const photoCatalogPrompt = AI_PHOTOREALISTIC_NEWS_BANK.map(
      (p) => `- "${p.id}": ${p.titleId} — ${p.moodDescription}`,
    ).join('\n');

    type RawThumbIdea = {
      kickerBadge?: string;
      headlineLine1?: string;
      headlineLine2?: string;
      shockBanner?: string;
      teaserExcerpt?: string;
      bottomHookLine1?: string;
      bottomHookLine2?: string;
      reactionIcon?: string;
      statCallout?: string;
      stylePreset?: string;
      ctrHookAngle?: string;
      visualCue?: string;
      photoId?: string;
    };

    let ideas: RawThumbIdea[] = [];
    let generatedByGemini = false;

    try {
      const prompt = isEn
        ? `You are an elite Viral News & YouTube Shorts/Video Cover Strategist (15%+ CTR).
Create 3 distinct, ultra-compelling, curiosity-gap viral news portal cover concepts modeled after viral smartphone breaking-news covers ("VIRAL!" red tag -> bold 3-line headline ending in "..." -> blazing red shock banner "POINT #3 SHOCKED EVERYONE!" -> real documentary photograph + teaser copy -> bottom ripped-black sticker "WAIT... WHAT IS POINT #3?"). Keep claims grounded in the real story (no false hoaxes), while maximizing curiosity and emotional pull!

VIDEO TITLE: ${cleanTitle}
SUMMARY: ${(opts.summary || '').slice(0, 260)}
NARRATION EXCERPT: ${(opts.narration || '').slice(0, 320)}
CATEGORY: ${opts.category || 'News'}
KEY STAT: ${opts.keyStat || 'None'}
${opts.customAngle ? `CUSTOM USER DIRECTION: ${opts.customAngle}` : ''}

AVAILABLE REAL HD PHOTOGRAPHS (pick the EXACT photoId matching this video's real subject):
${photoCatalogPrompt}

RULES FOR EACH OF THE 3 CONCEPTS:
1. "kickerBadge": 1–2 explosive uppercase words (e.g. "VIRAL!", "EXPOSED!", "SHOCKING!").
2. "headlineLine1": 3–4 punchy uppercase words (max 30 chars) opening a viral curiosity headline.
3. "headlineLine2": 3–4 uppercase words (max 30 chars) ending in "..." to complete the curiosity cliffhanger.
4. "shockBanner": 4–6 uppercase words (max 42 chars) for the blazing red banner (e.g. "POINT #3 SURPRISED ALMOST EVERYONE!").
5. "teaserExcerpt": 2 crisp engaging sentences (110–150 chars) for the editorial teaser column beside the photo.
6. "bottomHookLine1": 2–3 short uppercase words (max 16 chars) for the white line of the bottom black curiosity sticker.
7. "bottomHookLine2": 2–3 short uppercase words (max 16 chars) for the yellow highlight line.
8. "reactionIcon": one of "shock", "mindblown", "fire".
9. "statCallout": 1 short dramatic number/badge (max 14 chars).
10. "stylePreset": pick from "breaking-red", "viral-yellow", "gold-prestige", "electric-cyan" (vary across concepts).
11. "ctrHookAngle": 1 short sentence explaining the click psychology.
12. "visualCue": concise visual description matching the exact story subject.
13. "photoId": MUST be an exact ID from AVAILABLE REAL HD PHOTOGRAPHS whose subject LITERALLY matches this video's topic & custom user direction!

Return strict JSON matching the schema.`
        : `Kamu adalah Strategist Cover Berita Viral & YouTube Shorts/Video profesional dengan CTR di atas 15%.
Buat 3 konsep cover / thumbnail bergaya PORTAL BERITA VIRAL DI LAYAR HP (seperti: tag merah "VIRAL!" -> headline besar hitam 3 baris menggantung "..." -> banner merah menyala "NOMOR 3 PALING TAK TERDUGA!" -> foto jurnalistik realistik HD + paragraf cuplikan berita -> stiker hitam sobek di bawah "TAPI... APA NOMOR 3?").
Tetap jujur berdasar inti berita asli (bukan hoaks palsu), tetapi buat judul dan pancingannya SANGAT MENARIK, EMOSIONAL, dan KLIK-BAIT!

JUDUL VIDEO: ${cleanTitle}
RINGKASAN: ${(opts.summary || '').slice(0, 260)}
CUPLIKAN NARASI: ${(opts.narration || '').slice(0, 320)}
KATEGORI: ${opts.category || 'Nasional'}
ANGKA / DATA KUNCI: ${opts.keyStat || 'Tidak ada'}
${opts.customAngle ? `ARAHAN KHUSUS PENGGUNA: ${opts.customAngle}` : ''}

KATALOG FOTO REAL HD TERSEDIA (pilih photoId yang BENAR-BENAR sesuai tema berita & narasi):
${photoCatalogPrompt}

ATURAN KETAT UNTUK 3 KONSEP:
1. "kickerBadge": 1–2 kata HURUF BESAR pemancing klik (misal: "VIRAL!", "TERBONGKAR!", "GEGER!").
2. "headlineLine1": 3–4 kata HURUF BESAR pembuka judul viral (maks 30 karakter).
3. "headlineLine2": 3–4 kata HURUF BESAR lanjutan judul menggantung diakhiri "..." (maks 30 karakter).
4. "shockBanner": 4–6 kata HURUF BESAR untuk kotak merah menyala (maks 42 karakter).
5. "teaserExcerpt": 2 kalimat cuplikan berita berbahasa Indonesia yang mengalir dan memancing penasaran (110–150 karakter).
6. "bottomHookLine1": 2–3 kata singkat HURUF BESAR warna putih pada stiker hitam bawah (maks 16 karakter).
7. "bottomHookLine2": 2–3 kata singkat HURUF BESAR warna kuning pada stiker hitam bawah (maks 16 karakter).
8. "reactionIcon": pilih salah satu dari "shock", "mindblown", "fire".
9. "statCallout": 1 stempel angka singkat (maks 14 karakter).
10. "stylePreset": pilih dari "breaking-red", "viral-yellow", "gold-prestige", "electric-cyan" (berbeda tiap konsep).
11. "ctrHookAngle": 1 kalimat singkat Bahasa Indonesia menjelaskan daya tarik klik konsep ini.
12. "visualCue": deskripsi visual singkat sesuai inti berita.
13. "photoId": WAJIB memilih exact ID dari KATALOG FOTO REAL HD TERSEDIA yang subjek fotonya PALING COCOK dengan judul berita & arahan pengguna (JANGAN pernah memilih foto yang tidak relevan!).

Balas HANYA dalam format JSON valid sesuai skema.`;

      const resp = await generateWithRetry({
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              variants: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    kickerBadge: { type: Type.STRING },
                    headlineLine1: { type: Type.STRING },
                    headlineLine2: { type: Type.STRING },
                    shockBanner: { type: Type.STRING },
                    teaserExcerpt: { type: Type.STRING },
                    bottomHookLine1: { type: Type.STRING },
                    bottomHookLine2: { type: Type.STRING },
                    reactionIcon: { type: Type.STRING },
                    statCallout: { type: Type.STRING },
                    stylePreset: { type: Type.STRING },
                    ctrHookAngle: { type: Type.STRING },
                    visualCue: { type: Type.STRING },
                    photoId: { type: Type.STRING },
                  },
                  required: [
                    'kickerBadge',
                    'headlineLine1',
                    'headlineLine2',
                    'shockBanner',
                    'teaserExcerpt',
                    'bottomHookLine1',
                    'bottomHookLine2',
                    'stylePreset',
                    'visualCue',
                    'photoId',
                  ],
                },
              },
            },
            required: ['variants'],
          },
        },
      });
      const parsed = extractJsonObject(resp.text ?? '{}') as { variants?: RawThumbIdea[] };
      if (Array.isArray(parsed.variants) && parsed.variants.length > 0) {
        ideas = parsed.variants.slice(0, 3);
        generatedByGemini = true;
      }
    } catch {
      // Fall through cleanly to theme-matched fallback clickbait concepts
    }

    const fallbackList = buildFallbackThumbnailVariants({
      title: cleanTitle,
      summary: opts.summary,
      category: opts.category,
      language: opts.language,
      keyStat: opts.keyStat,
      backgroundUrl: existingBgs[0] || '',
      altBackgroundUrls: existingBgs.slice(1),
    });

    while (ideas.length < 3) {
      const fb = fallbackList[ideas.length] || fallbackList[0];
      ideas.push({
        kickerBadge: fb.kickerBadge,
        headlineLine1: fb.headlineLine1,
        headlineLine2: fb.headlineLine2,
        shockBanner: fb.shockBanner,
        teaserExcerpt: fb.teaserExcerpt,
        bottomHookLine1: fb.bottomHookLine1,
        bottomHookLine2: fb.bottomHookLine2,
        reactionIcon: fb.reactionIcon,
        statCallout: fb.statCallout,
        stylePreset: fb.stylePreset,
        ctrHookAngle: fb.ctrHookAngle,
        visualCue: `${cleanTitle} documentary editorial photo`,
        photoId: opts.preferredCoverPhotoId,
      });
    }

    // Strict topic-locked photorealistic documentary photos for each Cover AI variant
    const curatedCoverPhotos = selectPhotorealisticAiPhotos({
      query: `${opts.customAngle || ''} ${cleanTitle}`.trim(),
      headline: cleanTitle,
      videoTitle: cleanTitle,
      narration: `${opts.summary || ''} ${opts.narration || ''}`,
      category: opts.category || '',
      language: isEn ? 'en' : 'id',
      preferredPhotoIds: opts.preferredCoverPhotoId ? [opts.preferredCoverPhotoId] : undefined,
      count: 3,
      strictTopicLock: true,
    });

    return ideas.slice(0, 3).map((idea, idx) => {
      const norm = normalizeThumbnailCopy({
        kickerBadge: idea.kickerBadge,
        headlineLine1: idea.headlineLine1,
        headlineLine2: idea.headlineLine2,
        shockBanner: idea.shockBanner,
        teaserExcerpt: idea.teaserExcerpt,
        bottomHookLine1: idea.bottomHookLine1,
        bottomHookLine2: idea.bottomHookLine2,
        statCallout: idea.statCallout,
        fallbackTitle: cleanTitle,
        fallbackSummary: opts.summary,
        language: opts.language,
      });
      const preset: ThumbnailStylePreset = validStyles.includes(
        idea.stylePreset as ThumbnailStylePreset,
      )
        ? (idea.stylePreset as ThumbnailStylePreset)
        : validStyles[idx % validStyles.length];
      const reaction: ThumbnailReactionIcon = validReactions.includes(
        idea.reactionIcon as ThumbnailReactionIcon,
      )
        ? (idea.reactionIcon as ThumbnailReactionIcon)
        : idx === 0
          ? 'shock'
          : idx === 1
            ? 'mindblown'
            : 'fire';
      const layoutMode: ThumbnailLayoutMode = idx < 2 ? 'viral-portal' : 'cinematic-poster';
      const geminiPickedAsset = idea.photoId ? getPhotoAssetById(idea.photoId) : undefined;
      const bgUrl =
        geminiPickedAsset?.url ||
        curatedCoverPhotos[idx]?.url ||
        curatedCoverPhotos[0]?.url ||
        existingBgs[0] ||
        AI_PHOTOREALISTIC_NEWS_BANK[0].url;

      return {
        id: `thumb-${Date.now()}-${idx + 1}`,
        layoutMode,
        reactionIcon: reaction,
        ...norm,
        stylePreset: preset,
        backgroundUrl: bgUrl,
        ctrHookAngle:
          (idea.ctrHookAngle || '').trim() ||
          fallbackList[idx]?.ctrHookAngle ||
          'Desain portal berita viral dengan foto realistik AI & pancingan klik tinggi',
        visualPrompt: (idea.visualCue || cleanTitle).slice(0, 180),
        generatedBy: generatedByGemini ? 'gemini-ai' : 'ai-editorial',
      };
    });
  }

  // 1c. Dedicated AI Clickbait Cover / Thumbnail Generator Endpoint (3 concepts + 3 AI artworks)
  app.post('/api/ai/generate-thumbnail', async (req, res) => {
    try {
      const {
        title = '',
        summary = '',
        narration = '',
        category = 'Nasional',
        language = 'id',
        aspectRatio = '16:9',
        keyStat = '',
        customAngle = '',
        existingBackgroundUrls = [],
      } = req.body ?? {};

      const effectiveTitle = String(title || customAngle || '').trim();
      if (effectiveTitle.length < 3) {
        return res.status(400).json({
          error: 'Judul video atau tema cover minimal 3 karakter.',
        });
      }

      const variants = await generateAiClickbaitThumbnails({
        title: effectiveTitle,
        summary: String(summary || ''),
        narration: String(narration || ''),
        category: String(category || 'Nasional'),
        language: language === 'en' ? 'en' : 'id',
        aspectRatio: aspectRatio === '9:16' ? '9:16' : '16:9',
        keyStat: String(keyStat || ''),
        customAngle: String(customAngle || ''),
        existingBackgroundUrls: Array.isArray(existingBackgroundUrls)
          ? existingBackgroundUrls.map(String).slice(0, 6)
          : [],
        generateFreshArtworkCount: 3,
      });

      res.json({
        thumbnail: variants[0],
        variants,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 2. Real-time Fact-Check & Hoax Detection (Resilient live news grounding + retry, zero 429 crash)
  app.post('/api/ai/fact-check', async (req, res) => {
    try {
      const { headline = '', text } = req.body ?? {};
      if (typeof text !== 'string' || text.trim().length < 10) {
        return res.status(400).json({
          error: 'Masukkan teks berita atau klaim yang ingin diperiksa (minimal 10 karakter).',
        });
      }

      const queryForNews = `${String(headline)} ${text.trim().slice(0, 120)}`.trim();
      const liveArticles = await fetchLiveNewsSources(queryForNews, { maxItems: 6 });

      const rssEvidence =
        liveArticles.length > 0
          ? `\n\nHasil Pencarian Berita Real-Time dari Media Terkini:\n${liveArticles
              .map(
                (a, i) =>
                  `${i + 1}. [${a.publisher}] ${a.title} (${a.publishedAt || 'Terkini'}) — ${a.uri}`,
              )
              .join('\n')}`
          : '\n\n(Tidak ditemukan artikel berita arus utama yang cocok langsung dengan klaim ini; periksa apakah klaim berpola hoaks/pesan berantai.)';

      const prompt = `Lakukan pengecekan fakta dan deteksi hoaks secara real-time terhadap berita/klaim berikut dengan membandingkannya terhadap bukti pemberitaan terkini.

Judul: ${String(headline).slice(0, 200)}
Isi / Klaim Berita:
${text.trim().slice(0, 4000)}${rssEvidence}

Balas HANYA dalam satu blok JSON valid (Bahasa Indonesia):
{
  "verdict": "verified" | "needs_review" | "hoax",
  "accuracyScore": <angka 0 sampai 100>,
  "summary": "<ringkasan temuan verifikasi 2-3 kalimat yang jelas dan objektif>",
  "hoaxIndicators": ["<indikator misinformasi jika ada, atau array kosong jika valid>"],
  "claims": [
    {
      "claim": "<klaim spesifik yang diekstrak dari teks>",
      "status": "verified" | "disputed" | "hoax",
      "explanation": "<penjelasan singkat berdasarkan sumber terkini>"
    }
  ]
}`;

      let response: GenerateContentResponse;
      let groundingSources: Array<{ title: string; uri: string }> = [];

      // Try Gemini Google Search grounding first; gracefully fall back to RSS-grounded Gemini if quota 429
      try {
        response = await ai.models.generateContent({
          model: PRIMARY_TEXT_MODEL,
          contents: prompt,
          config: {
            tools: [{ googleSearch: {} }],
          },
        });
        const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
        groundingSources = chunks
          .map((chunk: { web?: { title?: string; uri?: string } }) => ({
            title: chunk.web?.title || 'Sumber Web Terverifikasi',
            uri: chunk.web?.uri || '',
          }))
          .filter((s: { uri: string }) => Boolean(s.uri))
          .slice(0, 6);
      } catch {
        response = await generateWithRetry({
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
          },
        });
      }

      const parsed = extractJsonObject(response.text ?? '{}') as Record<string, unknown>;
      const rssSources = liveArticles.map((a) => ({
        title: `${a.publisher} — ${a.title}`,
        uri: a.uri,
      }));
      const combinedSources = [...groundingSources, ...rssSources].slice(0, 6);

      res.json({
        verdict: ['verified', 'needs_review', 'hoax'].includes(String(parsed.verdict))
          ? parsed.verdict
          : 'needs_review',
        accuracyScore:
          typeof parsed.accuracyScore === 'number'
            ? Math.max(0, Math.min(100, Math.round(parsed.accuracyScore)))
            : 72,
        summary: String(
          parsed.summary || 'Verifikasi selesai dilakukan berdasarkan pembanding sumber berita terkini.',
        ),
        hoaxIndicators: Array.isArray(parsed.hoaxIndicators)
          ? parsed.hoaxIndicators.map(String).slice(0, 6)
          : [],
        claims: Array.isArray(parsed.claims) ? parsed.claims.slice(0, 6) : [],
        sources: combinedSources,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 3. Natural Professional News Broadcaster Voiceover
  // Tier 1: Gemini 3.8 TTS (v1beta with speechMetadata broadcast style)
  // Tier 2: Gemini 2.5 Flash Preview TTS (studio prime-time human anchor delivery — separate quota!)
  // Tier 3: Last-resort per-segment MP3 fallback so audio never disappears
  const ttsSegmentCache = new Map<string, Uint8Array>();
  const modelCooldownUntil = new Map<string, number>();

  async function synthesizeGeminiBroadcasterWav(
    spokenScript: string,
    voiceName: string,
    style: string,
    langCode: 'id' | 'en',
    options?: { lockedModel?: string },
  ): Promise<{ wavBytes: Uint8Array; modelUsed: string }> {
    const cleanScript = spokenScript.trim().slice(0, 2600);
    const lockedModel = options?.lockedModel;
    const cacheKey = `gemini-v4-consistent|${lockedModel || 'auto'}|${langCode}|${voiceName}|${style.slice(0, 48)}|${cleanScript}`;
    const cached = ttsSegmentCache.get(cacheKey);
    if (cached) return { wavBytes: cached, modelUsed: lockedModel || 'gemini-studio-cache' };

    const isEn = langCode === 'en';
    const shortStyle = style.trim().slice(0, 170);
    const isHorrorStyle = /horor|horror|mistis|misteri|merinding|berbisik|chilling|paranormal/i.test(
      `${shortStyle} ${voiceName}`,
    );
    const isSportStyle = /sport|olahraga|komentator|adrenalin|espn|stadium|gol/i.test(
      `${shortStyle} ${voiceName}`,
    );

    // Consistency-anchored natural studio persona (prevents mid-script pitch/timbre drift)
    const personaEn = isHorrorStyle
      ? 'calm midnight mystery storyteller with a deep, warm, natural voice, steady slow pacing, and completely consistent pitch and tone from the first sentence to the last'
      : isSportStyle
        ? 'natural upbeat sports desk anchor with a bright, clear voice, steady brisk pacing, and consistent pitch and controlled enthusiasm from start to finish'
        : 'warm, natural TV news anchor speaking smoothly in one steady, consistent pitch, volume, and natural conversational cadence from start to finish';
    const personaId = isHorrorStyle
      ? 'pencerita podcast misteri dan horor malam bersuara berat, tenang, dan natural dengan tempo pelan yang stabil serta warna suara dan nada yang konsisten penuh dari awal hingga akhir tanpa berubah-ubah'
      : isSportStyle
        ? 'pembawa berita olahraga TV nasional yang bersemangat namun natural, bersuara jelas dan tegas dengan tempo sigap stabil serta nada yang konsisten dari awal hingga akhir tanpa berubah-ubah'
        : 'pembawa berita TV nasional Indonesia yang natural, hangat, dan tenang dengan warna suara, nada, volume, serta tempo bicara yang stabil dan konsisten dari awal sampai akhir tanpa berubah-ubah';

    const consistencyDirectiveEn =
      'Maintain the exact same vocal timbre, pitch register, speaking speed, and calm natural human flow across every paragraph. Take only a brief, natural breath between paragraphs. Never suddenly shift voice pitch, volume, accent, or theatrical intensity.';
    const consistencyDirectiveId =
      'Jaga warna suara, tinggi nada, volume, dan kecepatan bicara tetap 100% sama dan konsisten di setiap paragraf dari awal sampai kalimat terakhir. Ambil jeda napas pendek yang alami di setiap pergantian paragraf. Jangan pernah mengubah nada suara secara mendadak atau terdengar seperti robot.';

    const gemini25Prompt = isEn
      ? `Read the following English script aloud verbatim in one continuous, natural studio take as a ${personaEn}${shortStyle ? ` (${shortStyle})` : ''}. ${consistencyDirectiveEn} Do NOT read these instructions or add greetings:\n\n${cleanScript}`
      : `Bacakan seluruh naskah Bahasa Indonesia berikut kata demi kata dalam satu rekaman studio yang mengalir natural sebagai ${personaId}${shortStyle ? ` (${shortStyle})` : ''}. ${consistencyDirectiveId} JANGAN membaca instruksi ini, JANGAN menerjemahkan, dan JANGAN menambahkan sapaan:\n\n${cleanScript}`;

    // Prefer Gemini 3.8 Flash Lite TTS first (fast, natural single-speaker reading with native speechMetadata)
    // followed by Gemini 2.5 Flash Preview TTS and Gemini 3.8 Flash TTS.
    // When lockedModel is passed (e.g. multi-batch Long YouTube), try that exact model FIRST so timbre never shifts!
    const defaultOrder = [
      'gemini-3.8-flash-lite-tts',
      'gemini-2.5-flash-preview-tts',
      'gemini-3.8-flash-tts',
    ];
    const candidateModels = lockedModel
      ? [lockedModel, ...defaultOrder.filter((m) => m !== lockedModel)]
      : defaultOrder;

    let lastErr: unknown;
    for (const modelName of candidateModels) {
      const cooldown = modelCooldownUntil.get(modelName) || 0;
      if (Date.now() < cooldown) continue;

      const isGemini38 = modelName.startsWith('gemini-3.8');
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await ttsAi.models.generateContent({
            model: modelName,
            contents: [
              {
                role: 'user',
                parts: isGemini38
                  ? [
                      {
                        text: cleanScript,
                        speechMetadata: {
                          style: (
                            isEn
                              ? `${personaEn}. ${consistencyDirectiveEn}`
                              : `${personaId}. ${consistencyDirectiveId}`
                          ).slice(0, 280),
                        },
                      },
                    ]
                  : [
                      {
                        text: gemini25Prompt,
                      },
                    ],
              },
            ],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
            },
          });

          const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
          if (!base64Audio) {
            throw new Error('Audio sulih suara tidak dikembalikan oleh model TTS.');
          }
          const rawBytes = new Uint8Array(Buffer.from(base64Audio, 'base64'));
          const { wavBytes } = normalizeAndMeasureWav(rawBytes);
          if (ttsSegmentCache.size >= 40) {
            const firstKey = ttsSegmentCache.keys().next().value;
            if (firstKey) ttsSegmentCache.delete(firstKey);
          }
          ttsSegmentCache.set(cacheKey, wavBytes);
          return { wavBytes, modelUsed: modelName };
        } catch (err) {
          lastErr = err;
          const msg = err instanceof Error ? err.message : String(err);
          const isRateLimit = /429|RESOURCE_EXHAUSTED|quota/i.test(msg);
          const isTransient = /503|UNAVAILABLE|overloaded|high demand|fetch failed|ECONNRESET/i.test(msg);
          if (isRateLimit) {
            modelCooldownUntil.set(modelName, Date.now() + 5 * 60 * 1000);
            break;
          }
          if (isTransient && attempt === 0) {
            await sleep(500);
            continue;
          }
          break;
        }
      }
    }
    throw lastErr || new Error('Semua model Gemini TTS sedang mencapai batas kuota sementara.');
  }

  /**
   * Last-resort fallback only if all 3 Gemini Neural Broadcaster models are simultaneously unavailable.
   */
  async function synthesizeSpeechChunkMp3(chunkText: string, lang: 'id' | 'en'): Promise<Uint8Array> {
    const cacheKey = `gtts|${lang}|${chunkText}`;
    const cached = ttsSegmentCache.get(cacheKey);
    if (cached) return cached;

    const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${lang}&q=${encodeURIComponent(chunkText)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const resp = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Referer: 'https://translate.google.com/',
        },
        signal: controller.signal,
      });
      if (!resp.ok) {
        throw new Error(`Fallback TTS HTTP ${resp.status}`);
      }
      const arrBuf = await resp.arrayBuffer();
      const bytes = new Uint8Array(arrBuf);
      if (bytes.byteLength < 256) {
        throw new Error('Fallback TTS returned empty audio');
      }
      if (ttsSegmentCache.size >= 80) {
        const firstKey = ttsSegmentCache.keys().next().value;
        if (firstKey) ttsSegmentCache.delete(firstKey);
      }
      ttsSegmentCache.set(cacheKey, bytes);
      return bytes;
    } finally {
      clearTimeout(timer);
    }
  }

  async function synthesizeSegmentMp3(text: string, lang: 'id' | 'en'): Promise<Uint8Array> {
    const chunks = splitTextForTtsChunks(text, 175);
    if (chunks.length === 0) return new Uint8Array(0);
    const buffers = await Promise.all(chunks.map((c) => synthesizeSpeechChunkMp3(c, lang)));
    if (buffers.length === 1) return buffers[0];
    const merged = concatMp3Segments(
      buffers.map((b, i) => ({ id: `c-${i}`, mp3Bytes: b })),
      { pauseMsBetweenSegments: 48, fps: 30 },
    );
    return merged.mp3Bytes;
  }

  function ensureParagraphPunctuation(raw: string): string {
    const clean = raw.replace(/\s+/g, ' ').trim();
    if (!clean) return clean;
    return /[.!?…]$/.test(clean) ? clean : `${clean}.`;
  }

  app.post('/api/ai/tts', async (req, res) => {
    try {
      const {
        text,
        segments,
        voiceName = 'Charon',
        language = 'id',
        style = '',
      } = req.body ?? {};
      const allowedVoices = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr', 'Enceladus', 'Orus'];
      const chosenVoice = allowedVoices.includes(voiceName) ? voiceName : 'Charon';
      const langCode: 'id' | 'en' = language === 'en' ? 'en' : 'id';

      // Synced multi-segment studio broadcaster mode (supports Short <=60s and Long YouTube >=10m!)
      if (Array.isArray(segments) && segments.length > 0) {
        const cleanSegs = segments
          .slice(0, 16)
          .map((s: { id?: string; text?: string }, i: number) => ({
            id: String(s?.id || `seg-${i}`),
            text: ensureParagraphPunctuation(String(s?.text || '')),
          }))
          .filter((s) => s.text.length >= 2);

        if (cleanSegs.length === 0) {
          return res.status(400).json({ error: 'Teks narasi segmen tidak boleh kosong.' });
        }

        // Primary: SINGLE CONTINUOUS STUDIO TAKE (1 uninterrupted Gemini TTS recording!)
        // Guarantees 100% consistent voice, pitch, timbre, volume, and natural flow from start to finish,
        // then locks every scene boundary onto real inter-paragraph breath valleys via Viterbi DP
        // and tightens overly long gaps + normalizes loudness with zero clicks or drift!
        try {
          const styleStr = String(style || '');
          const isHorrorPause = /horor|horror|mistis|misteri|chilling/i.test(`${styleStr} ${chosenVoice}`);
          const targetPauseMs = isHorrorPause ? 380 : 250;
          const fullText = cleanSegs.map((s) => s.text).join('\n\n');

          if (fullText.length <= 2400) {
            const { wavBytes, modelUsed } = await synthesizeGeminiBroadcasterWav(
              fullText,
              chosenVoice,
              styleStr,
              langCode,
            );
            const aligned = alignWavBoundariesToBreathPauses(wavBytes, cleanSegs, 30);
            const polished =
              aligned.matchedValleys.length === cleanSegs.length - 1
                ? tightenParagraphGapsInWav(
                    wavBytes,
                    cleanSegs.map((s) => s.id),
                    aligned.matchedValleys,
                    { targetPauseMs, fps: 30, normalizeLoudness: true },
                  )
                : (() => {
                    const p = parseWavBuffer(wavBytes);
                    const normPcm = normalizeWavLoudness(p.pcmData, p.sampleRate, p.numChannels, p.bitsPerSample);
                    const trimmedPcm = trimWavSilence(normPcm, p.sampleRate, p.numChannels, p.bitsPerSample, {
                      leadPadMs: 35,
                      trailPadMs: 70,
                    });
                    const cleanWav = buildWavFromPcm(trimmedPcm, p.sampleRate, p.numChannels, p.bitsPerSample);
                    const reAligned = alignWavBoundariesToBreathPauses(cleanWav, cleanSegs, 30);
                    return {
                      wavBytes: cleanWav,
                      totalDurationSec: reAligned.totalDurationSec,
                      segmentTimings: reAligned.segmentTimings,
                    };
                  })();

            return res.json({
              audioBase64: Buffer.from(polished.wavBytes).toString('base64'),
              mimeType: 'audio/wav',
              voiceName: chosenVoice,
              engine: `${modelUsed}-continuous-sync`,
              totalDurationSec: polished.totalDurationSec,
              segmentTimings: polished.segmentTimings,
            });
          }

          // Multi-batch studio synthesis for Long YouTube documentaries (>2,400 chars):
          // Lock ALL batches to the EXACT SAME TTS model & normalize loudness uniformly across batches!
          const batches: Array<Array<{ id: string; text: string }>> = [];
          let currentBatch: Array<{ id: string; text: string }> = [];
          let currentLen = 0;
          for (const seg of cleanSegs) {
            if (currentBatch.length > 0 && currentLen + seg.text.length > 2100) {
              batches.push(currentBatch);
              currentBatch = [seg];
              currentLen = seg.text.length;
            } else {
              currentBatch.push(seg);
              currentLen += seg.text.length + 2;
            }
          }
          if (currentBatch.length > 0) batches.push(currentBatch);

          const batchWavItems: Array<{ id: string; wavBytes: Uint8Array }> = [];
          const perBatchSegTimings: Array<Array<{ id: string; startSec: number; endSec: number; speechDurationSec: number; durationSec: number; durationFrames: number }>> = [];
          let lockedModel: string | undefined;

          for (let bIdx = 0; bIdx < batches.length; bIdx++) {
            const batch = batches[bIdx];
            const batchScript = batch.map((s) => s.text).join('\n\n');
            const { wavBytes, modelUsed } = await synthesizeGeminiBroadcasterWav(
              batchScript,
              chosenVoice,
              styleStr,
              langCode,
              { lockedModel },
            );
            if (!lockedModel && modelUsed !== 'gemini-studio-cache') {
              lockedModel = modelUsed;
            }
            const aligned = alignWavBoundariesToBreathPauses(wavBytes, batch, 30);
            const polishedBatch =
              aligned.matchedValleys.length === batch.length - 1
                ? tightenParagraphGapsInWav(
                    wavBytes,
                    batch.map((s) => s.id),
                    aligned.matchedValleys,
                    { targetPauseMs, fps: 30, normalizeLoudness: true },
                  )
                : {
                    wavBytes,
                    totalDurationSec: aligned.totalDurationSec,
                    segmentTimings: aligned.segmentTimings,
                  };
            batchWavItems.push({ id: `batch-${bIdx}`, wavBytes: polishedBatch.wavBytes });
            perBatchSegTimings.push(polishedBatch.segmentTimings);
          }

          const mergedWav = concatWavSegments(batchWavItems, {
            pauseMsBetweenSegments: targetPauseMs,
            fps: 30,
            trimDeadAir: false,
            normalizeLoudness: true,
          });
          const flatTimings: Array<{ id: string; startSec: number; endSec: number; speechDurationSec: number; durationSec: number; durationFrames: number }> = [];
          let cumulativeFrames = 0;
          for (let bIdx = 0; bIdx < perBatchSegTimings.length; bIdx++) {
            const batchOffset = mergedWav.segmentTimings[bIdx]?.startSec || 0;
            const batchSegs = perBatchSegTimings[bIdx];
            for (let sIdx = 0; sIdx < batchSegs.length; sIdx++) {
              const st = batchSegs[sIdx];
              const isLastInBatch = sIdx === batchSegs.length - 1;
              const isLastBatch = bIdx === perBatchSegTimings.length - 1;
              const startSec = Number((batchOffset + st.startSec).toFixed(3));
              const endSec =
                isLastInBatch && !isLastBatch
                  ? mergedWav.segmentTimings[bIdx].endSec
                  : Number((batchOffset + st.endSec).toFixed(3));
              const durationSec = Math.max(0.5, Number((endSec - startSec).toFixed(3)));
              const targetEndFrame = Math.round(endSec * 30);
              const durationFrames = Math.max(15, targetEndFrame - cumulativeFrames);
              cumulativeFrames += durationFrames;
              flatTimings.push({
                ...st,
                startSec,
                endSec,
                durationSec,
                durationFrames,
              });
            }
          }

          return res.json({
            audioBase64: Buffer.from(mergedWav.wavBytes).toString('base64'),
            mimeType: 'audio/wav',
            voiceName: chosenVoice,
            engine: `${lockedModel || 'gemini-studio'}-continuous-batched`,
            totalDurationSec: mergedWav.totalDurationSec,
            segmentTimings: flatTimings,
          });
        } catch {
          const mp3Items = await Promise.all(
            cleanSegs.map(async (seg) => ({
              id: seg.id,
              mp3Bytes: await synthesizeSegmentMp3(seg.text, langCode),
            })),
          );
          const combined = concatMp3Segments(mp3Items, {
            pauseMsBetweenSegments: 240,
            fps: 30,
          });

          return res.json({
            audioBase64: Buffer.from(combined.mp3Bytes).toString('base64'),
            mimeType: 'audio/mpeg',
            voiceName: chosenVoice,
            engine: 'fallback-mp3',
            totalDurationSec: combined.totalDurationSec,
            segmentTimings: combined.segmentTimings,
          });
        }
      }

      if (typeof text !== 'string' || text.trim().length < 2) {
        return res.status(400).json({ error: 'Teks narasi tidak boleh kosong.' });
      }

      try {
        const { wavBytes, modelUsed } = await synthesizeGeminiBroadcasterWav(
          text,
          chosenVoice,
          String(style || ''),
          langCode,
        );
        const p = parseWavBuffer(wavBytes);
        const normPcm = normalizeWavLoudness(p.pcmData, p.sampleRate, p.numChannels, p.bitsPerSample);
        const trimmedPcm = trimWavSilence(normPcm, p.sampleRate, p.numChannels, p.bitsPerSample, {
          leadPadMs: 35,
          trailPadMs: 70,
        });
        const cleanWav = buildWavFromPcm(trimmedPcm, p.sampleRate, p.numChannels, p.bitsPerSample);
        const { durationSec } = normalizeAndMeasureWav(cleanWav);
        return res.json({
          audioBase64: Buffer.from(cleanWav).toString('base64'),
          mimeType: 'audio/wav',
          voiceName: chosenVoice,
          engine: `${modelUsed}-continuous-sync`,
          totalDurationSec: durationSec,
          segmentTimings: [],
        });
      } catch {
        const mp3Bytes = await synthesizeSegmentMp3(text, langCode);
        const parsed = parseMp3Frames(mp3Bytes);
        return res.json({
          audioBase64: Buffer.from(parsed.frameBytes).toString('base64'),
          mimeType: 'audio/mpeg',
          voiceName: chosenVoice,
          engine: 'fallback-mp3',
          totalDurationSec: Number(parsed.durationSec.toFixed(3)),
          segmentTimings: [],
        });
      }
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 4. Multi-Language Auto-Translation
  app.post('/api/ai/translate', async (req, res) => {
    try {
      const { targetLanguage, targetLanguageName, title, summary, segments, tags } = req.body ?? {};
      if (!targetLanguage || !Array.isArray(segments)) {
        return res.status(400).json({ error: 'Parameter terjemahan tidak lengkap.' });
      }

      const compactSegments = segments.map((s: Record<string, unknown>) => ({
        id: String(s.id || ''),
        label: String(s.label || ''),
        narration: String(s.narration || ''),
        caption: String(s.caption || ''),
        lowerThird: String(s.lowerThird || ''),
        keyStat: String(s.keyStat || ''),
      }));

      const response = await generateWithRetry({
        contents: `Terjemahkan seluruh konten video berita ini secara natural dan jurnalistik ke bahasa ${targetLanguageName || targetLanguage} (kode: ${targetLanguage}). Pertahankan struktur, id, dan jumlah segmen yang sama persis.

ATURAN WAJIB UNTUK KOLOM "narration":
- Tulis seperti naskah siaran langsung pembawa berita TV profesional (kalimat aktif ringkas, jeda koma alami untuk bernapas, mengalir enak diucapkan, BUKAN terjemahan harfiah yang kaku atau berbelit).
- Jika targetnya English, gunakan gaya broadcast internasional BBC World / Reuters.
- Jika targetnya Indonesia, gunakan gaya pembawa berita prime-time Kompas TV / CNN Indonesia.

Data sumber:
${JSON.stringify({ title, summary, tags, segments: compactSegments })}`,
        config: {
          systemInstruction:
            'Anda adalah penerjemah dan penulis naskah siaran redaksi berita internasional dwibahasa (Indonesia <-> English). Hasilkan terjemahan yang alami, hidup, dan enak dilafalkan oleh pembawa berita manusia, lengkap dengan subtitle otomatis, pita lower-third ringkas, dan keyStat singkat.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              summary: { type: Type.STRING },
              tags: { type: Type.ARRAY, items: { type: Type.STRING } },
              segments: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    label: { type: Type.STRING },
                    narration: { type: Type.STRING },
                    caption: { type: Type.STRING },
                    lowerThird: { type: Type.STRING },
                    keyStat: { type: Type.STRING },
                  },
                  required: ['id', 'label', 'narration', 'caption', 'lowerThird', 'keyStat'],
                },
              },
            },
            required: ['title', 'summary', 'tags', 'segments'],
          },
        },
      });

      res.json(extractJsonObject(response.text ?? '{}'));
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 5. Auto Viral Titles & SEO Tags Generator
  app.post('/api/ai/metadata', async (req, res) => {
    try {
      const { scriptText, category = 'Berita', language = 'id' } = req.body ?? {};
      if (typeof scriptText !== 'string' || scriptText.trim().length < 5) {
        return res.status(400).json({ error: 'Skrip berita diperlukan untuk membuat judul dan tag.' });
      }

      const response = await generateWithRetry({
        contents: `Buat 4 variasi judul video pendek yang menarik (tetap akurat dan tidak clickbait menyesatkan), 1 deskripsi media sosial singkat, dan 8 tag/hashtag berkinerja tinggi dalam kode bahasa "${language}" untuk berita kategori ${category}:\n\n${scriptText.slice(0, 3000)}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              titles: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    headline: { type: Type.STRING },
                    hookStyle: { type: Type.STRING },
                    estimatedCtrLabel: { type: Type.STRING },
                  },
                  required: ['headline', 'hookStyle', 'estimatedCtrLabel'],
                },
              },
              socialCaption: { type: Type.STRING },
              tags: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['titles', 'socialCaption', 'tags'],
          },
        },
      });

      res.json(extractJsonObject(response.text ?? '{}'));
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 6. Audience Comment Sentiment Analysis
  app.post('/api/ai/sentiment', async (req, res) => {
    try {
      const { comments } = req.body ?? {};
      if (!Array.isArray(comments) || comments.length === 0) {
        return res.status(400).json({ error: 'Sertakan minimal satu komentar untuk dianalisis.' });
      }

      const response = await generateWithRetry({
        contents: `Analisis sentimen setiap komentar penonton video berita berikut dan berikan ringkasan tanggapan audiens dalam Bahasa Indonesia:\n\n${JSON.stringify(comments.slice(0, 30))}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    sentiment: { type: Type.STRING, description: 'positive, neutral, atau negative' },
                    score: { type: Type.NUMBER, description: 'Skor keyakinan 0 sampai 100' },
                    reason: { type: Type.STRING },
                  },
                  required: ['id', 'sentiment', 'score', 'reason'],
                },
              },
              overallTone: { type: Type.STRING },
              keyThemes: { type: Type.ARRAY, items: { type: Type.STRING } },
              suggestedReply: { type: Type.STRING },
            },
            required: ['items', 'overallTone', 'keyThemes', 'suggestedReply'],
          },
        },
      });

      res.json(extractJsonObject(response.text ?? '{}'));
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 7. Real-Time Trending Topics & Breaking Articles (Grounded in live Google News RSS + Gemini synthesis)
  app.post('/api/ai/trending', async (req, res) => {
    try {
      const { region = 'Indonesia & Global', category = 'Semua Kategori' } = req.body ?? {};
      const searchSeed =
        category && category !== 'Semua Kategori' ? `${category} Indonesia terkini` : '';
      const liveHeadlines = await fetchLiveNewsSources(searchSeed, { maxItems: 10 });

      const headlinesContext =
        liveHeadlines.length > 0
          ? `\n\nBerita Utama Terkini dari Sumber Real-Time:\n${liveHeadlines
              .map((h, i) => `${i + 1}. [${h.publisher}] ${h.title} — ${h.uri}`)
              .join('\n')}`
          : '';

      const prompt = `Dari daftar berita terkini di ${region} (fokus kategori: ${category}), pilihkan 5 topik berita paling relevan untuk dijadikan video pendek dokumenter berbasis sumber.${headlinesContext}

Balas HANYA dalam satu blok JSON valid (Bahasa Indonesia):
{
  "topics": [
    {
      "title": "<judul topik berita tren>",
      "category": "<Teknologi | Ekonomi | Nasional | Internasional | Lingkungan>",
      "searchVolume": "<misal 120 rb+ pencarian>",
      "velocity": "<misal +185% hari ini>",
      "summary": "<ringkasan fakta inti 2 kalimat>",
      "suggestedAngle": "<sudut pandang montase video pendek 35 detik tanpa anchor>",
      "publisher": "<nama media sumber>",
      "sourceUrl": "<url berita jika ada>"
    }
  ]
}`;

      const response = await generateWithRetry({
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
        },
      });

      const parsed = extractJsonObject(response.text ?? '{}') as { topics?: Array<Record<string, unknown>> };
      const topics = Array.isArray(parsed.topics)
        ? parsed.topics.slice(0, 6).map((t, idx) => ({
            ...t,
            publisher: t.publisher || liveHeadlines[idx]?.publisher || 'Sumber Berita',
            sourceUrl: t.sourceUrl || liveHeadlines[idx]?.uri || '',
          }))
        : [];
      res.json({ topics });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 8. Reliable Chunked MP4 Conversion & Direct Streaming Download via FFmpeg (Full HD H.264/AAC)
  // Chunked 4 MiB uploads avoid 32 MiB reverse-proxy/Cloud Run payload caps, and direct
  // GET streaming download with Content-Disposition + Range works reliably inside iframes!
  interface Mp4ExportJob {
    id: string;
    workDir: string;
    inputPath: string;
    outputPath: string;
    filename: string;
    status: 'uploading' | 'converting' | 'ready' | 'error';
    receivedBytes: number;
    sizeBytes: number;
    createdAt: number;
    error?: string;
  }

  const mp4ExportJobs = new Map<string, Mp4ExportJob>();
  const MP4_JOB_TTL_MS = 20 * 60 * 1000;

  function sanitizeSafeMp4Name(raw: unknown): string {
    const str = typeof raw === 'string' ? raw : 'wartaklip-video.mp4';
    const base = str
      .toLowerCase()
      .replace(/\.mp4$/i, '')
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 72);
    return `${base || 'wartaklip-video'}.mp4`;
  }

  async function pruneExpiredMp4Jobs(): Promise<void> {
    const now = Date.now();
    for (const [id, job] of mp4ExportJobs.entries()) {
      if (now - job.createdAt > MP4_JOB_TTL_MS) {
        mp4ExportJobs.delete(id);
        await fs.rm(job.workDir, { recursive: true, force: true }).catch(() => {});
      }
    }
  }

  async function transcodeWebmFileToMp4(
    inputPath: string,
    outputPath: string,
    quality: 'fhd1080' | 'hd720',
  ): Promise<void> {
    const crf = quality === 'fhd1080' ? '18' : '20';
    await new Promise<void>((resolve, reject) => {
      const ff = spawn(
        'ffmpeg',
        [
          '-y',
          '-fflags',
          '+genpts',
          '-i',
          inputPath,
          '-c:v',
          'libx264',
          '-preset',
          'fast',
          '-profile:v',
          'high',
          '-level',
          '4.2',
          '-crf',
          crf,
          '-pix_fmt',
          'yuv420p',
          '-r',
          '30',
          '-vf',
          'scale=trunc(iw/2)*2:trunc(ih/2)*2:flags=lanczos',
          '-c:a',
          'aac',
          '-b:a',
          '192k',
          '-ar',
          '48000',
          '-max_muxing_queue_size',
          '1024',
          '-movflags',
          '+faststart',
          outputPath,
        ],
        { stdio: ['ignore', 'ignore', 'pipe'] },
      );

      let stderrTail = '';
      ff.stderr.on('data', (chunk: Buffer) => {
        stderrTail = (stderrTail + chunk.toString('utf8')).slice(-600);
      });

      const timer = setTimeout(() => {
        ff.kill('SIGKILL');
        reject(new Error('Konversi MP4 HD melebihi batas waktu.'));
      }, 240_000);

      ff.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
      ff.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0) resolve();
        else reject(new Error(`FFmpeg keluar dengan kode ${code}: ${stderrTail.trim()}`));
      });
    });
  }

  app.post('/api/video/mp4-job/init', async (req, res) => {
    try {
      await pruneExpiredMp4Jobs();
      const jobId = crypto.randomUUID();
      const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wartaklip-mp4job-'));
      const inputPath = path.join(workDir, 'input.webm');
      const outputPath = path.join(workDir, 'output.mp4');
      const filename = sanitizeSafeMp4Name(req.body?.filename);
      await fs.writeFile(inputPath, Buffer.alloc(0));

      mp4ExportJobs.set(jobId, {
        id: jobId,
        workDir,
        inputPath,
        outputPath,
        filename,
        status: 'uploading',
        receivedBytes: 0,
        sizeBytes: 0,
        createdAt: Date.now(),
      });

      res.json({ ok: true, jobId, filename });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal memulai sesi konversi MP4.',
      });
    }
  });

  app.post(
    '/api/video/mp4-job/:jobId/chunk',
    express.raw({
      type: '*/*',
      limit: '16mb',
    }),
    async (req, res) => {
      const job = mp4ExportJobs.get(String(req.params.jobId || ''));
      if (!job || job.status !== 'uploading') {
        return res.status(404).json({ error: 'Sesi konversi MP4 tidak ditemukan atau sudah berakhir.' });
      }
      const chunkBuf = req.body;
      if (!Buffer.isBuffer(chunkBuf) || chunkBuf.byteLength === 0) {
        return res.status(400).json({ error: 'Potongan data video kosong.' });
      }
      try {
        await fs.appendFile(job.inputPath, chunkBuf);
        job.receivedBytes += chunkBuf.byteLength;
        res.json({ ok: true, receivedBytes: job.receivedBytes });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Gagal menyimpan potongan video.',
        });
      }
    },
  );

  app.post('/api/video/mp4-job/:jobId/finalize', async (req, res) => {
    const job = mp4ExportJobs.get(String(req.params.jobId || ''));
    if (!job) {
      return res.status(404).json({ error: 'Sesi konversi MP4 tidak ditemukan.' });
    }
    if (job.receivedBytes < 256) {
      return res.status(400).json({ error: 'Data rekaman video kosong atau tidak lengkap.' });
    }

    const quality = req.query.quality === 'hd720' || req.body?.quality === 'hd720' ? 'hd720' : 'fhd1080';
    if (req.body?.filename) {
      job.filename = sanitizeSafeMp4Name(req.body.filename);
    }

    job.status = 'converting';
    try {
      await transcodeWebmFileToMp4(job.inputPath, job.outputPath, quality);
      const stat = await fs.stat(job.outputPath);
      if (stat.size < 256) {
        throw new Error('Hasil konversi MP4 kosong.');
      }
      // Remove source WebM immediately to free temp disk while keeping MP4 ready for download
      await fs.rm(job.inputPath, { force: true }).catch(() => {});
      job.sizeBytes = stat.size;
      job.status = 'ready';
      job.createdAt = Date.now(); // Refresh 20-minute download window

      const encodedName = encodeURIComponent(job.filename);
      res.json({
        ok: true,
        jobId: job.id,
        filename: job.filename,
        sizeBytes: job.sizeBytes,
        mimeType: 'video/mp4',
        downloadUrl: `/api/video/mp4-job/${encodeURIComponent(job.id)}/download?filename=${encodedName}`,
        previewUrl: `/api/video/mp4-job/${encodeURIComponent(job.id)}/download?inline=1&filename=${encodedName}`,
      });
    } catch (err) {
      job.status = 'error';
      job.error = err instanceof Error ? err.message : 'Gagal mengonversi video ke MP4.';
      mp4ExportJobs.delete(job.id);
      await fs.rm(job.workDir, { recursive: true, force: true }).catch(() => {});
      res.status(500).json({ error: job.error });
    }
  });

  app.get('/api/video/mp4-job/:jobId/download', async (req, res) => {
    const job = mp4ExportJobs.get(String(req.params.jobId || ''));
    if (!job || job.status !== 'ready') {
      return res.status(404).json({ error: 'File MP4 tidak ditemukan atau sudah kedaluwarsa. Silakan render ulang.' });
    }
    try {
      const stat = await fs.stat(job.outputPath);
      const fileSize = stat.size;
      const isInline = req.query.inline === '1';
      const downloadName = sanitizeSafeMp4Name(req.query.filename || job.filename);

      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'private, max-age=600');
      res.setHeader(
        'Content-Disposition',
        `${isInline ? 'inline' : 'attachment'}; filename="${downloadName}"`,
      );

      const rangeHeader = req.headers.range;
      if (typeof rangeHeader === 'string' && rangeHeader.startsWith('bytes=')) {
        const [rawStart, rawEnd] = rangeHeader.replace(/^bytes=/, '').split('-');
        const start = Math.max(0, Number.parseInt(rawStart, 10) || 0);
        const end = rawEnd ? Math.min(fileSize - 1, Number.parseInt(rawEnd, 10)) : fileSize - 1;
        if (start >= fileSize || end < start) {
          res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
          return;
        }
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
        res.setHeader('Content-Length', String(end - start + 1));
        createReadStream(job.outputPath, { start, end }).pipe(res);
        return;
      }

      res.setHeader('Content-Length', String(fileSize));
      createReadStream(job.outputPath).pipe(res);
    } catch {
      res.status(404).json({ error: 'File video MP4 tidak lagi tersedia.' });
    }
  });

  // Legacy single-request MP4 conversion endpoint (kept compatible for smaller clips)
  app.post(
    '/api/video/convert-mp4',
    express.raw({
      type: '*/*',
      limit: '250mb',
    }),
    async (req, res) => {
      const rawBuf = req.body;
      if (!Buffer.isBuffer(rawBuf) || rawBuf.byteLength < 256) {
        return res.status(400).json({ error: 'Data video tidak valid atau kosong.' });
      }
      const quality = req.query.quality === 'hd720' ? 'hd720' : 'fhd1080';

      const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wartaklip-mp4-'));
      const inputPath = path.join(workDir, 'input.webm');
      const outputPath = path.join(workDir, 'output.mp4');

      try {
        await fs.writeFile(inputPath, rawBuf);
        await transcodeWebmFileToMp4(inputPath, outputPath, quality);

        const stat = await fs.stat(outputPath);
        if (stat.size < 256) {
          throw new Error('Hasil konversi MP4 kosong.');
        }

        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader('Content-Length', String(stat.size));
        res.setHeader('Content-Disposition', 'attachment; filename="wartaklip-video.mp4"');
        await new Promise<void>((resolve, reject) => {
          const stream = createReadStream(outputPath);
          stream.on('error', reject);
          res.on('finish', resolve);
          stream.pipe(res);
        });
      } catch (err) {
        if (!res.headersSent) {
          res.status(500).json({
            error: err instanceof Error ? err.message : 'Gagal mengonversi video ke MP4.',
          });
        }
      } finally {
        await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
      }
    },
  );

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WartaKlip Studio server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
