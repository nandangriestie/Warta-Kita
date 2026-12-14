export type AspectRatio = '9:16' | '16:9';
export type VideoFormatMode = 'short' | 'long';
export type VideoQualityPreset = 'hd720' | 'fhd1080';
export type VideoStylePreset = 'editorial-reference' | 'news-broadcast';
export type SceneTransitionType =
  | 'cross-dissolve'
  | 'whip-pan'
  | 'zoom-punch'
  | 'flash-cut'
  | 'film-wipe';
export type CameraPreset = 'closeup' | 'medium' | 'wide' | 'dynamic';
export type VisualLayoutStyle = 'fullscreen' | 'split-source' | 'pip-card' | 'data-focus';
export type BrandLogoPosition = 'top-right' | 'top-left' | 'bottom-right';
export type NewsBgmTrackId =
  | 'breaking-pulse'
  | 'investigative-depth'
  | 'tech-economy'
  | 'global-bulletin'
  | 'sport-anthem'
  | 'horror-suspense'
  | 'custom';
export type FactCheckVerdict = 'unchecked' | 'verified' | 'needs_review' | 'hoax';
export type SocialPlatform = 'youtube' | 'tiktok' | 'instagram' | 'x';
export type LanguageCode = 'id' | 'en';
export type StudioNavTab = 'studio' | 'factcheck' | 'calendar' | 'analytics' | 'trending';
export type AnchorEmotion = 'neutral' | 'serious' | 'emphatic' | 'warm';

export interface VoiceNarratorProfile {
  id: string;
  name: string;
  role: string;
  specialty: string;
  voiceName: 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr' | 'Enceladus' | 'Orus';
  voiceStyle: string;
  voiceStyleEn: string;
  accentColor: string;
  studioColor: string;
}

export interface BilingualSegmentText {
  id: string;
  label: string;
  narration: string;
  caption: string;
  lowerThird: string;
  keyStat?: string;
  durationFrames?: number;
  voiceStartSec?: number;
  voiceEndSec?: number;
  voiceSpeechDurationSec?: number;
}

export interface BilingualEdition {
  language: LanguageCode;
  title: string;
  summary: string;
  tags: string[];
  segments: BilingualSegmentText[];
  voiceAudioUrl?: string;
  voiceSynced?: boolean;
  voiceTotalDurationSec?: number;
  voiceFingerprint?: string;
  updatedAt: string;
}

export interface NewsSourceItem {
  id: string;
  title: string;
  publisher: string;
  uri: string;
  publishedAt?: string;
}

export interface MediaClipAsset {
  id: string;
  title: string;
  type: 'video' | 'image';
  url: string;
  posterUrl: string;
  credit: string;
  license?: string;
  sourcePage?: string;
  durationSec?: number;
  queryTag?: string;
}

export interface SegmentVoiceTiming {
  id: string;
  startSec: number;
  endSec: number;
  speechDurationSec: number;
  durationSec: number;
  durationFrames: number;
}

export type RemotionIllustrationMotif =
  | 'chart-up'
  | 'chart-down'
  | 'energy-grid'
  | 'ai-network'
  | 'globe-diplomacy'
  | 'infrastructure'
  | 'policy-impact'
  | 'breaking-timeline';

export interface RemotionIllustrationSpec {
  motif: RemotionIllustrationMotif;
  headline: string;
  highlightMetric?: string;
  bulletPoints: string[];
  trendDirection: 'up' | 'down' | 'neutral';
}

export interface SegmentBrollCut {
  id: string;
  clipType: 'video' | 'image' | 'remotion-illustration';
  clipUrl: string;
  clipPosterUrl?: string;
  clipCredit: string;
  transitionIn: SceneTransitionType;
  cameraPreset: CameraPreset;
  illustrationSpec?: RemotionIllustrationSpec;
}

export interface ScriptSegment {
  id: string;
  label: string;
  narration: string;
  caption: string;
  lowerThird: string;
  durationFrames: number; // at 30 fps
  cameraPreset: CameraPreset;
  emotion: AnchorEmotion;
  // Multi-source B-roll footage & source attribution (no anchor presenter)
  visualQuery: string;
  visualLayout: VisualLayoutStyle;
  keyStat?: string;
  sourceName: string;
  sourceUrl?: string;
  clipType: 'video' | 'image' | 'remotion-illustration';
  clipUrl: string;
  clipPosterUrl?: string;
  clipCredit: string;
  illustrationSpec?: RemotionIllustrationSpec;
  secondaryClipUrl?: string;
  secondaryClipCredit?: string;
  // Pro-editor varied non-repeating sub-cuts & transitions within each scene/chapter
  brollCuts?: SegmentBrollCut[];
  transitionIn?: SceneTransitionType;
  chapterNumber?: number;
  quoteCallout?: string;
  // Voiceover-to-caption exact synchronization metadata
  voiceStartSec?: number;
  voiceEndSec?: number;
  voiceSpeechDurationSec?: number;
}

export interface FactClaimAudit {
  claim: string;
  status: 'verified' | 'disputed' | 'hoax';
  explanation: string;
}

export interface FactSource {
  title: string;
  uri: string;
}

export interface FactCheckReport {
  id: string;
  headline: string;
  claimText: string;
  verdict: Exclude<FactCheckVerdict, 'unchecked'>;
  accuracyScore: number;
  summary: string;
  hoaxIndicators: string[];
  claims: FactClaimAudit[];
  sources: FactSource[];
  checkedAt: string;
}

export interface NewsProject {
  id: string;
  title: string;
  summary: string;
  category: string;
  language: LanguageCode;
  aspectRatio: AspectRatio;
  /** Short (max 60s) vs Long YouTube Documentary (min 10 min / 600s) */
  formatMode?: VideoFormatMode;
  targetDurationSec?: number;
  /** Full HD 1080p vs HD 720p export quality */
  videoQuality?: VideoQualityPreset;
  /** Visual typography & layout style: exact YouTube reference Editorial vs Broadcast News */
  videoStylePreset?: VideoStylePreset;
  editorialHashtagPrefix?: string;
  editorialHashtagAccent?: string;
  editorialChannelLabel?: string;
  editorialSignature?: string;
  editorialProductionDate?: string;
  /** Stored as narrator voice/montage profile ID (also synced cleanly to Firestore) */
  avatarId: string;
  suitColor: string;
  studioColor: string;
  cameraPreset: CameraPreset;
  gestureIntensity: number; // Controls 3D Ken Burns & parallax motion intensity (20-100)
  showCaptions: boolean;
  showLowerThird: boolean;
  showSourceBadge: boolean;
  // Embedded Brand Logo Watermark (default: attached Ruang Kisah Kita logo on every video)
  showBrandLogo: boolean;
  brandLogoUrl: string;
  brandLogoPosition: BrandLogoPosition;
  // Animated End-of-Video Logo Outro (default: attached black + neon-green Ruang Kisah Kita logo)
  outroEnabled?: boolean;
  outroLogoUrl?: string;
  outroDurationSec?: number;
  outroTagline?: string;
  // Non-Copyright News Background Music settings (default: active on every news video)
  bgmEnabled: boolean;
  bgmTrackId: NewsBgmTrackId;
  bgmVolume: number; // 0..1
  bgmAutoDuck: boolean;
  bgmCustomUrl?: string;
  bgmCustomName?: string;
  // Voiceover-to-text synchronization state
  syncCaptionsWithVoice: boolean;
  voiceSynced?: boolean;
  voiceTotalDurationSec?: number;
  voiceFingerprint?: string;
  factCheckStatus: FactCheckVerdict;
  accuracyScore: number;
  factReport?: FactCheckReport;
  tags: string[];
  sources: NewsSourceItem[];
  mediaPool: MediaClipAsset[];
  segments: ScriptSegment[];
  /** Auto-generated & editable AI Clickbait Video Cover / Thumbnail */
  thumbnail?: VideoThumbnailVariant;
  thumbnailVariants?: VideoThumbnailVariant[];
  voiceAudioUrl?: string;
  /** Independent Indonesian (id) & English (en) editions with separate synced voiceovers */
  editions?: Partial<Record<LanguageCode, BilingualEdition>>;
  updatedAt: string;
}

export type ThumbnailStylePreset =
  | 'viral-yellow'
  | 'breaking-red'
  | 'electric-cyan'
  | 'gold-prestige';

export type ThumbnailLayoutMode = 'viral-portal' | 'cinematic-poster';
export type ThumbnailReactionIcon = 'shock' | 'thinking' | 'fire' | 'mindblown';

export interface VideoThumbnailVariant {
  id: string;
  layoutMode?: ThumbnailLayoutMode;
  portalName?: string;
  kickerBadge: string;
  headlineLine1: string;
  headlineLine2: string;
  /** Red shock callout strip inside the viral news portal (e.g. "NOMOR 3 PALING SERING DILAKUKAN!") */
  shockBanner?: string;
  /** Compelling 3-5 sentence teaser paragraph beside the AI illustration */
  teaserExcerpt?: string;
  /** Bottom ripped-black curiosity sticker top line (white, e.g. "TAPI... APA") */
  bottomHookLine1?: string;
  /** Bottom ripped-black curiosity sticker accent line (yellow, e.g. "NOMOR 3?") */
  bottomHookLine2?: string;
  ctaLabel?: string;
  reactionIcon?: ThumbnailReactionIcon;
  statCallout?: string;
  stylePreset: ThumbnailStylePreset;
  backgroundUrl: string;
  ctrHookAngle?: string;
  visualPrompt?: string;
  generatedBy?: 'gemini-ai' | 'ai-editorial';
}

export interface ScheduledPost {
  id: string;
  projectId?: string;
  title: string;
  platform: SocialPlatform;
  scheduledDate: string; // YYYY-MM-DD
  scheduledTime: string; // HH:MM
  status: 'scheduled' | 'published' | 'cancelled';
  autoPublish: boolean;
  caption: string;
  tags: string[];
}

export interface SocialChannel {
  platform: SocialPlatform;
  name: string;
  handle: string;
  connected: boolean;
  followers: string;
  autoSync: boolean;
}

export interface AudienceComment {
  id: string;
  author: string;
  platform: SocialPlatform;
  videoTitle: string;
  text: string;
  likes: number;
  timestamp: string;
  sentiment: 'positive' | 'neutral' | 'negative';
  score: number;
  reason?: string;
}

export interface SentimentAnalysisResult {
  overallTone: string;
  keyThemes: string[];
  suggestedReply: string;
}

export interface TrendingTopic {
  id: string;
  title: string;
  category: string;
  searchVolume: string;
  velocity: string;
  summary: string;
  suggestedAngle: string;
  sourceUrl?: string;
  publisher?: string;
}

export interface PushNotificationItem {
  id: string;
  title: string;
  category: string;
  summary: string;
  timestamp: string;
  isRead: boolean;
}
