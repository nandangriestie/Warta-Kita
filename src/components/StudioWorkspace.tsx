import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Film,
  Globe,
  Image as ImageIcon,
  Mic,
  MonitorPlay,
  Music,
  Play,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import type {
  AspectRatio,
  BrandLogoPosition,
  CameraPreset,
  FactCheckReport,
  LanguageCode,
  MediaClipAsset,
  NewsBgmTrackId,
  NewsProject,
  SceneTransitionType,
  ScriptSegment,
  VideoFormatMode,
  VideoQualityPreset,
  VideoStylePreset,
  VisualLayoutStyle,
  VoiceNarratorProfile,
} from '../types';
import {
  DEFAULT_BRAND_LOGO_URL,
  SUPPORTED_LANGUAGES,
  VOICE_NARRATOR_PROFILES,
} from '../data/seedData';
import {
  applyEditionToProject,
  applyVoiceoverTimingsToSegments,
  computeVoiceFingerprint,
  evaluateExportGate,
  FPS,
  getActiveSegmentAtFrame,
  getNarratorVoiceDirection,
  isVoiceoverSyncedWithScript,
  snapshotCurrentEdition,
  switchCachedLanguageEdition,
} from '../utils/studioLogic';
import {
  buildNonRepeatingBrollSequence,
  clampTargetDuration,
  DEFAULT_OUTRO_DURATION_SEC,
  DEFAULT_OUTRO_LOGO_URL,
  getHdExportSpec,
  getOutroStateAtFrame,
  getTotalFramesWithOutro,
  scaleSegmentsToTargetDuration,
} from '../utils/proEditorEngine';
import { selectPhotorealisticAiPhotos } from '../utils/aiPhotoCurator';
import {
  assignUploadedClipsToSegments,
  buildLocalMediaClipAsset,
  classifyUploadedMediaFile,
  extractVideoPosterFrame,
} from '../utils/localMediaUpload';
import { buildNarrationIllustrationSpec } from '../utils/remotionIllustration';
import {
  DEFAULT_EDITORIAL_CHANNEL_LABEL,
  DEFAULT_EDITORIAL_HASHTAG_ACCENT,
  DEFAULT_EDITORIAL_HASHTAG_PREFIX,
  DEFAULT_EDITORIAL_SIGNATURE,
  formatProductionDateStamp,
} from '../utils/editorialReferenceStyle';
import { NEWS_BGM_PRESETS, NewsMusicPlayer } from '../utils/newsMusicEngine';
import {
  formatFileSizeLabel,
  sanitizeExportFilename,
  triggerSafeFileDownload,
} from '../utils/videoExportDownload';
import {
  convertWebmToServerMp4Job,
  generateNaturalVoiceover,
  generateNewsScript,
  generateViralMetadata,
  runRealTimeFactCheck,
  searchMediaClips,
  translateProjectContent,
} from '../services/aiClient';
import { ThreeNewsStage, type ThreeNewsStageHandle } from './ThreeNewsStage';
import { RemotionTimeline } from './RemotionTimeline';
import { AiThumbnailStudio } from './AiThumbnailStudio';

interface StudioWorkspaceProps {
  project: NewsProject;
  frame: number;
  isPlaying: boolean;
  isMuted: boolean;
  audioEnergyRef: React.MutableRefObject<number>;
  stageRef: React.RefObject<ThreeNewsStageHandle | null>;
  onUpdateProject: (updater: (prev: NewsProject) => NewsProject) => void;
  onSeekFrame: (frame: number) => void;
  onSetExportFrame?: (frame: number) => void;
  onTogglePlay: () => void;
  onResetPlayback: () => void;
  onToggleMute: () => void;
  onSaveFactReport: (report: FactCheckReport) => void;
  onScheduleProject: () => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

type InspectorTab = 'script' | 'media' | 'cover' | 'localize';

const ACCENT_SWATCHES = [
  { label: 'Crimson Berita', hex: '#e11d48' },
  { label: 'Biru Redaksi', hex: '#0284c7' },
  { label: 'Zamrud Energi', hex: '#059669' },
  { label: 'Amber Sorotan', hex: '#d97706' },
  { label: 'Indigo Global', hex: '#4f46e5' },
];

const STUDIO_SWATCHES = [
  { label: 'Midnight News', hex: '#0f172a' },
  { label: 'Charcoal Edit', hex: '#18181b' },
  { label: 'Deep Ocean', hex: '#0c192c' },
  { label: 'Teal Broadcast', hex: '#0d1f22' },
  { label: 'Crimson Night', hex: '#260c14' },
];

export const StudioWorkspace: React.FC<StudioWorkspaceProps> = ({
  project,
  frame,
  isPlaying,
  isMuted,
  audioEnergyRef,
  stageRef,
  onUpdateProject,
  onSeekFrame,
  onSetExportFrame,
  onTogglePlay,
  onResetPlayback,
  onToggleMute,
  onSaveFactReport,
  onScheduleProject,
  onToast,
}) => {
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('script');
  const [rawNewsInput, setRawNewsInput] = useState('');
  const [autoVoiceOnGenerate, setAutoVoiceOnGenerate] = useState(true);
  const [selectedSegmentId, setSelectedSegmentId] = useState<string>(
    project.segments[0]?.id || '',
  );
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [clipSearchQuery, setClipSearchQuery] = useState('');
  const [suggestedTitles, setSuggestedTitles] = useState<
    Array<{ headline: string; hookStyle: string; estimatedCtrLabel: string }>
  >([]);
  const [socialCaptionDraft, setSocialCaptionDraft] = useState('');
  const [exportProgress, setExportProgress] = useState<string | null>(null);
  const [previewingBgmId, setPreviewingBgmId] = useState<NewsBgmTrackId | null>(null);
  const [dragOverSegmentId, setDragOverSegmentId] = useState<string | null>(null);
  const audioPreviewRef = useRef<HTMLAudioElement | null>(null);
  const bgmAuditionRef = useRef<NewsMusicPlayer | null>(null);
  const fileUploadRef = useRef<HTMLInputElement | null>(null);
  const sceneDirectUploadRef = useRef<HTMLInputElement | null>(null);
  const batchUploadRef = useRef<HTMLInputElement | null>(null);
  const logoUploadRef = useRef<HTMLInputElement | null>(null);
  const outroLogoUploadRef = useRef<HTMLInputElement | null>(null);
  const bgmUploadRef = useRef<HTMLInputElement | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const [readyDownload, setReadyDownload] = useState<{
    format: 'mp4' | 'webm';
    filename: string;
    downloadUrl: string;
    previewUrl: string;
    sizeBytes: number;
    qualityLabel: string;
    isBlobUrl: boolean;
  } | null>(null);
  const [showRenderedPreview, setShowRenderedPreview] = useState(false);

  useEffect(() => {
    return () => {
      bgmAuditionRef.current?.dispose();
      bgmAuditionRef.current = null;
      exportAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (readyDownload?.isBlobUrl && readyDownload.downloadUrl.startsWith('blob:')) {
        URL.revokeObjectURL(readyDownload.downloadUrl);
      }
    };
  }, [readyDownload]);

  // Stop audition preview if main timeline playback begins
  useEffect(() => {
    if (isPlaying && previewingBgmId) {
      bgmAuditionRef.current?.stop();
      setPreviewingBgmId(null);
    }
  }, [isPlaying, previewingBgmId]);

  const narrator: VoiceNarratorProfile = useMemo(
    () =>
      VOICE_NARRATOR_PROFILES.find((v) => v.id === project.avatarId) ||
      VOICE_NARRATOR_PROFILES[0],
    [project.avatarId],
  );

  const activeFormatMode: VideoFormatMode = project.formatMode === 'long' ? 'long' : 'short';
  const activeTargetSec = clampTargetDuration(
    activeFormatMode,
    project.targetDurationSec ?? (activeFormatMode === 'long' ? 600 : 45),
  );
  const activeVideoQuality: VideoQualityPreset =
    project.videoQuality === 'hd720' ? 'hd720' : 'fhd1080';
  const outroEnabled = project.outroEnabled ?? true;
  const outroDurationSec = project.outroDurationSec ?? DEFAULT_OUTRO_DURATION_SEC;
  const outroLogoUrl = project.outroLogoUrl || DEFAULT_OUTRO_LOGO_URL;
  const outroTagline =
    project.outroTagline || 'TERIMA KASIH SUDAH MENONTON · SUBSCRIBE RUANG KISAH KITA';

  const totalFrames = useMemo(
    () => getTotalFramesWithOutro(project.segments, outroEnabled, outroDurationSec),
    [project.segments, outroEnabled, outroDurationSec],
  );
  const outroState = useMemo(
    () => getOutroStateAtFrame(project.segments, frame, outroEnabled, outroDurationSec),
    [project.segments, frame, outroEnabled, outroDurationSec],
  );
  const activeSegment = useMemo(
    () => getActiveSegmentAtFrame(project.segments, frame),
    [project.segments, frame],
  );
  const exportGate = useMemo(
    () => evaluateExportGate(project.factCheckStatus, project.accuracyScore),
    [project.factCheckStatus, project.accuracyScore],
  );

  const activeEditingSegment =
    project.segments.find((s) => s.id === selectedSegmentId) || project.segments[0];

  const formatDurationHuman = (sec: number) => {
    const s = Math.max(0, Math.round(sec));
    if (s < 60) return `${s} detik`;
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return rem === 0 ? `${mins} menit` : `${mins}m ${String(rem).padStart(2, '0')}d`;
  };

  const handleApplyFormatAndDuration = (
    nextMode: VideoFormatMode,
    requestedSec: number,
    showFeedback = true,
  ) => {
    const clampedSec = clampTargetDuration(nextMode, requestedSec);
    onUpdateProject((prev) => {
      const scaled = scaleSegmentsToTargetDuration(
        prev.segments,
        nextMode,
        clampedSec,
        prev.outroEnabled ?? true,
        prev.outroDurationSec ?? DEFAULT_OUTRO_DURATION_SEC,
      );
      const sequenced = buildNonRepeatingBrollSequence(scaled, prev.mediaPool, prev.category);
      return {
        ...prev,
        formatMode: nextMode,
        targetDurationSec: clampedSec,
        aspectRatio: nextMode === 'long' ? '16:9' : '9:16',
        videoQuality: nextMode === 'long' ? 'fhd1080' : prev.videoQuality || 'fhd1080',
        segments: sequenced,
        updatedAt: new Date().toISOString(),
      };
    });
    onSeekFrame(0);
    if (showFeedback) {
      onToast(
        nextMode === 'long'
          ? `Mode Long Video YouTube (${formatDurationHuman(clampedSec)}, 16:9 Full HD) aktif dengan potongan klip bervariasi tanpa pengulangan.`
          : `Mode Short Video (${formatDurationHuman(clampedSec)}, 9:16 HD) aktif termasuk animasi logo akhir video.`,
        'success',
      );
    }
  };

  const handleUploadOutroLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) {
      onToast('Unggah file gambar logo outro (.png, .webp, .svg, atau .jpg).', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateProject((prev) => ({
          ...prev,
          outroEnabled: true,
          outroLogoUrl: reader.result as string,
          updatedAt: new Date().toISOString(),
        }));
        onToast('Logo animasi akhir video (Outro) berhasil diperbarui.', 'success');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handlePreviewOutro = () => {
    const targetOutroFrame = Math.min(
      Math.max(0, totalFrames - 1),
      outroState.outroStartFrame + Math.round(outroState.outroDurationFrames * 0.42),
    );
    onUpdateProject((prev) => ({ ...prev, outroEnabled: true }));
    onSeekFrame(targetOutroFrame);
    onToast('Menampilkan pratinjau animasi logo akhir video (Outro). Tekan Putar untuk melihat animasinya.', 'info');
  };

  const handleGenerateNewsVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rawNewsInput.trim().length < 5) {
      onToast('Masukkan topik, tautan, atau bahan berita minimal 5 karakter.', 'error');
      return;
    }
    setBusyAction('script');
    try {
      const result = await generateNewsScript({
        rawNews: rawNewsInput,
        category: project.category,
        language: project.language,
        aspectRatio: activeFormatMode === 'long' ? '16:9' : project.aspectRatio,
        formatMode: activeFormatMode,
        targetDurationSec: activeTargetSec,
      });

      let nextSegments = result.segments.length ? result.segments : project.segments;
      let voiceUrl: string | undefined = undefined;
      let voiceSynced = false;
      let voiceTotalDurationSec: number | undefined = undefined;

      let voiceErrorMsg: string | null = null;

      // Detect genre-matched narrator & BGM for Sport / Horror stories so voice & mood lock automatically
      const storyGenreProbe = `${result.category || project.category} ${result.title || ''} ${rawNewsInput}`;
      const isHorrorStory = /horor|horror|mistis|misteri|hantu|angker|gaib|seram|kuntilanak|pocong|paranormal/i.test(
        storyGenreProbe,
      );
      const isSportStory =
        !isHorrorStory &&
        /olahraga|sport|timnas|sepak bola|badminton|bulu tangkis|basket|motogp|liga|stadion|turnamen/i.test(
          storyGenreProbe,
        );
      const effectiveNarrator =
        isHorrorStory && narrator.id !== 'narrator-horor'
          ? VOICE_NARRATOR_PROFILES.find((v) => v.id === 'narrator-horor') || narrator
          : isSportStory && narrator.id !== 'narrator-sport'
            ? VOICE_NARRATOR_PROFILES.find((v) => v.id === 'narrator-sport') || narrator
            : narrator;
      const effectiveBgmTrackId: NewsBgmTrackId = isHorrorStory
        ? 'horror-suspense'
        : isSportStory
          ? 'sport-anthem'
          : project.bgmTrackId;

      // Synthesize per-segment natural voiceover & auto-sync exact durations + captions
      if (autoVoiceOnGenerate && nextSegments.length > 0) {
        setBusyAction('tts-auto');
        try {
          const ttsRes = await generateNaturalVoiceover({
            segments: nextSegments.map((s) => ({ id: s.id, text: s.narration })),
            voiceName: effectiveNarrator.voiceName,
            language: project.language,
            style: getNarratorVoiceDirection(effectiveNarrator, project.language),
          });
          voiceUrl = ttsRes.audioDataUrl;
          voiceTotalDurationSec = ttsRes.totalDurationSec;
          if (ttsRes.segmentTimings.length > 0) {
            nextSegments = applyVoiceoverTimingsToSegments(
              nextSegments,
              ttsRes.segmentTimings,
              project.syncCaptionsWithVoice ?? true,
            );
            // Keep non-repeating multi-cut visual variety WITHOUT altering voice-locked durationFrames!
            if (activeFormatMode === 'long') {
              nextSegments = buildNonRepeatingBrollSequence(
                nextSegments,
                result.mediaPool.length ? result.mediaPool : project.mediaPool,
                result.category || project.category,
              );
            }
            voiceSynced = true;
          }
        } catch (ttsErr) {
          voiceErrorMsg =
            ttsErr instanceof Error ? ttsErr.message : 'Sintesis suara gagal sementara.';
        }
      }

      onUpdateProject((prev) => {
        const nowIso = new Date().toISOString();
        const nextProject: NewsProject = {
          ...prev,
          id: `proj-${Date.now()}`,
          title: result.title,
          summary: result.summary,
          category: result.category,
          tags: result.tags,
          sources: result.sources,
          mediaPool: result.mediaPool.length ? result.mediaPool : prev.mediaPool,
          segments: nextSegments,
          thumbnail: result.thumbnail,
          thumbnailVariants: result.thumbnailVariants,
          formatMode: activeFormatMode,
          targetDurationSec: activeTargetSec,
          aspectRatio: activeFormatMode === 'long' ? '16:9' : prev.aspectRatio,
          videoQuality: activeVideoQuality,
          outroEnabled: prev.outroEnabled ?? true,
          outroLogoUrl: prev.outroLogoUrl || DEFAULT_OUTRO_LOGO_URL,
          outroDurationSec: prev.outroDurationSec ?? DEFAULT_OUTRO_DURATION_SEC,
          outroTagline: prev.outroTagline || outroTagline,
          factCheckStatus: 'unchecked',
          accuracyScore: 0,
          avatarId: effectiveNarrator.id,
          suitColor: effectiveNarrator.accentColor,
          studioColor: effectiveNarrator.studioColor,
          bgmTrackId: effectiveBgmTrackId,
          voiceAudioUrl: voiceUrl,
          voiceSynced,
          voiceTotalDurationSec,
          voiceFingerprint: voiceUrl
            ? computeVoiceFingerprint(nextSegments, prev.language, effectiveNarrator.id)
            : undefined,
          editions: undefined,
          showBrandLogo: prev.showBrandLogo ?? true,
          brandLogoUrl: prev.brandLogoUrl || DEFAULT_BRAND_LOGO_URL,
          bgmEnabled: prev.bgmEnabled ?? true,
          updatedAt: nowIso,
        };
        nextProject.editions = {
          [nextProject.language]: snapshotCurrentEdition(nextProject),
        };
        return nextProject;
      });

      if (nextSegments[0]) {
        setSelectedSegmentId(nextSegments[0].id);
      }
      onSeekFrame(0);
      if (voiceErrorMsg) {
        onToast(
          `Video, visual AI & cover thumbnail siap, tetapi voiceover gagal dibuat (${voiceErrorMsg}). Klik "Buat Voiceover" untuk mencoba lagi.`,
          'error',
        );
      } else {
        onToast(
          `${activeFormatMode === 'long' ? `Video Long YouTube (${formatDurationHuman(activeTargetSec)})` : `Short Video (${formatDurationHuman(activeTargetSec)})`} siap dengan ${nextSegments.length} bab, visual AI penuh, cover thumbnail klik-bait & animasi logo akhir video.`,
          'success',
        );
      }
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Gagal membuat video berita dari sumber.',
        'error',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSearchClips = async (e: React.FormEvent) => {
    e.preventDefault();
    const hasCustomPrompt = clipSearchQuery.trim().length >= 2;
    const q = hasCustomPrompt
      ? clipSearchQuery.trim()
      : activeEditingSegment?.visualQuery || project.title;
    if (q.length < 2) {
      onToast('Masukkan tema atau deskripsi visual AI yang ingin digenerate.', 'error');
      return;
    }
    setBusyAction('media-search');
    try {
      const clips = await searchMediaClips(q, {
        headline: hasCustomPrompt ? q : activeEditingSegment?.lowerThird || project.title,
        narration: hasCustomPrompt ? '' : activeEditingSegment?.narration || '',
        category: hasCustomPrompt ? '' : project.category,
        aspectRatio: project.aspectRatio,
        count: 4,
      });
      if (clips.length === 0) {
        onToast('Visual AI belum berhasil dibuat. Coba masukkan deskripsi tema yang lebih jelas.', 'info');
        return;
      }
      onUpdateProject((prev) => {
        const existingIds = new Set(prev.mediaPool.map((c) => c.id));
        const merged = [...clips.filter((c) => !existingIds.has(c.id)), ...prev.mediaPool].slice(0, 24);
        return {
          ...prev,
          mediaPool: merged,
          updatedAt: new Date().toISOString(),
        };
      });
      onToast(
        `${clips.length} visual AI baru berhasil digenerate sesuai tema "${q.slice(0, 40)}". Klik salah satu untuk memasang ke adegan.`,
        'success',
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal membuat visual AI.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAssignClipToSegment = (clip: MediaClipAsset) => {
    if (!activeEditingSegment) return;
    updateSegment(activeEditingSegment.id, {
      clipType: clip.type,
      clipUrl: clip.url,
      clipPosterUrl: clip.posterUrl || clip.url,
      clipCredit: clip.credit,
      brollCuts: undefined,
      secondaryClipUrl: '',
      secondaryClipCredit: '',
      visualLayout:
        activeEditingSegment.visualLayout === 'pip-card'
          ? 'fullscreen'
          : activeEditingSegment.visualLayout,
    });
    onToast(`Visual AI untuk adegan "${activeEditingSegment.label}" berhasil dipasang.`, 'success');
  };

  const handleUploadFilesForSegment = (
    fileList: FileList | File[] | null,
    targetSegmentId: string | null,
  ) => {
    const files = fileList ? Array.from(fileList) : [];
    if (files.length === 0) return;

    const prepared: Array<{ clip: MediaClipAsset; kind: 'video' | 'image'; fileName: string }> = [];
    files.forEach((file, idx) => {
      const kind = classifyUploadedMediaFile(file.name, file.type);
      if (!kind) return;
      const blobUrl = URL.createObjectURL(file);
      const clip = buildLocalMediaClipAsset({
        fileName: file.name,
        kind,
        blobUrl,
        idSuffix: `${Date.now()}-${idx}`,
      });
      prepared.push({ clip, kind, fileName: file.name });
    });

    if (prepared.length === 0) {
      onToast(
        'Unggah file foto (.jpg, .png, .webp) atau video (.mp4, .webm, .mov).',
        'error',
      );
      return;
    }

    const clipsToAssign = prepared.map((p) => p.clip);
    const previewResult = assignUploadedClipsToSegments(
      project.segments,
      targetSegmentId,
      clipsToAssign,
    );

    onUpdateProject((prev) => {
      const assigned = assignUploadedClipsToSegments(
        prev.segments,
        targetSegmentId,
        clipsToAssign,
      );
      return {
        ...prev,
        mediaPool: [...clipsToAssign, ...prev.mediaPool].slice(0, 28),
        segments: assigned.segments,
        updatedAt: new Date().toISOString(),
      };
    });

    // Jump stage to the uploaded scene so user immediately sees their uploaded photo/video
    if (previewResult.firstAssignedSegmentId) {
      setSelectedSegmentId(previewResult.firstAssignedSegmentId);
      const targetIdx = project.segments.findIndex(
        (s) => s.id === previewResult.firstAssignedSegmentId,
      );
      if (targetIdx >= 0) {
        const startFrame = project.segments
          .slice(0, targetIdx)
          .reduce((acc, s) => acc + s.durationFrames, 0);
        onSeekFrame(startFrame);
      }
    }

    if (prepared.length === 1) {
      const only = prepared[0];
      const sceneLabel = previewResult.targetLabels[0] || 'aktif';
      onToast(
        `${only.kind === 'video' ? 'Video' : 'Foto'} "${only.fileName}" berhasil dipasang ke Adegan "${sceneLabel}".`,
        'success',
      );
    } else {
      onToast(
        `${previewResult.assignedCount} media berhasil dipasang ke ${previewResult.assignedCount} adegan (${previewResult.targetLabels.join(', ')}).`,
        'success',
      );
    }

    // Extract real thumbnail poster frames for uploaded videos asynchronously
    prepared
      .filter((p) => p.kind === 'video')
      .forEach((p) => {
        void extractVideoPosterFrame(p.clip.url).then((posterDataUrl) => {
          if (!posterDataUrl) return;
          onUpdateProject((prev) => ({
            ...prev,
            mediaPool: prev.mediaPool.map((m) =>
              m.url === p.clip.url ? { ...m, posterUrl: posterDataUrl } : m,
            ),
            segments: prev.segments.map((s) =>
              s.clipUrl === p.clip.url ? { ...s, clipPosterUrl: posterDataUrl } : s,
            ),
          }));
        });
      });
  };

  const handleUploadLocalClip = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleUploadFilesForSegment(e.target.files, activeEditingSegment?.id || null);
    e.target.value = '';
  };

  const handleUploadForSpecificSegment = (
    segmentId: string | null,
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    handleUploadFilesForSegment(e.target.files, segmentId);
    e.target.value = '';
  };

  const handleSegmentFileDrop = (
    segmentId: string,
    e: React.DragEvent<HTMLDivElement>,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverSegmentId(null);
    if (e.dataTransfer?.files?.length) {
      handleUploadFilesForSegment(e.dataTransfer.files, segmentId);
    }
  };

  const handleInlineFactCheck = async () => {
    const combinedText = project.segments.map((s) => s.narration).join(' ');
    if (combinedText.trim().length < 10) {
      onToast('Skrip terlalu singkat untuk diperiksa.', 'error');
      return;
    }
    setBusyAction('factcheck');
    try {
      const report = await runRealTimeFactCheck({
        headline: project.title,
        text: combinedText,
      });
      onUpdateProject((prev) => ({
        ...prev,
        factCheckStatus: report.verdict,
        accuracyScore: report.accuracyScore,
        factReport: report,
        updatedAt: new Date().toISOString(),
      }));
      onSaveFactReport(report);
      onToast(
        report.verdict === 'verified'
          ? `Berita terverifikasi real-time (${report.accuracyScore}% akurasi).`
          : report.verdict === 'hoax'
            ? 'Peringatan: Terdeteksi indikasi hoaks! Perbaiki klaim sebelum merender.'
            : `Verifikasi selesai (${report.accuracyScore}%). Beberapa klaim perlu klarifikasi.`,
        report.verdict === 'hoax' ? 'error' : 'success',
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal memeriksa fakta berita.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateVoiceover = async (targetLangOverride?: LanguageCode) => {
    const activeLang = targetLangOverride || project.language;
    const langMeta = SUPPORTED_LANGUAGES.find((l) => l.code === activeLang) || SUPPORTED_LANGUAGES[0];

    // If user requested voiceover for the other language, switch/translate first
    let workingProject = project;
    if (activeLang !== project.language) {
      const switched = await ensureAndSwitchLanguage(activeLang, false);
      if (!switched) return;
      workingProject = switched;
    }

    const validSegments = workingProject.segments
      .map((s) => ({ id: s.id, text: s.narration.trim() }))
      .filter((s) => s.text.length >= 2);
    if (validSegments.length === 0) {
      onToast('Narasi masih kosong.', 'error');
      return;
    }
    setBusyAction('tts');
    try {
      const res = await generateNaturalVoiceover({
        segments: validSegments,
        voiceName: narrator.voiceName,
        language: activeLang,
        style: getNarratorVoiceDirection(narrator, activeLang),
      });
      onUpdateProject((prev) => {
        const syncedSegments =
          res.segmentTimings.length > 0
            ? applyVoiceoverTimingsToSegments(
                prev.segments,
                res.segmentTimings,
                prev.syncCaptionsWithVoice ?? true,
              )
            : prev.segments;
        const updated: NewsProject = {
          ...prev,
          language: activeLang,
          segments: syncedSegments,
          voiceAudioUrl: res.audioDataUrl,
          voiceSynced: res.segmentTimings.length > 0,
          voiceTotalDurationSec: res.totalDurationSec,
          voiceFingerprint: computeVoiceFingerprint(syncedSegments, activeLang, prev.avatarId),
          updatedAt: new Date().toISOString(),
        };
        updated.editions = {
          ...(prev.editions || {}),
          [activeLang]: snapshotCurrentEdition(updated),
        };
        return updated;
      });
      onSeekFrame(0);
      onToast(
        `Voiceover ${langMeta.nativeLabel} (${narrator.name}) tersinkronisasi presisi dengan teks & ${res.segmentTimings.length || validSegments.length} adegan (${res.totalDurationSec.toFixed(1)} detik).`,
        'success',
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal membuat sulih suara AI.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateBilingualVoiceovers = async () => {
    setBusyAction('tts-dual');
    try {
      const currentLang = project.language;
      const otherLang: LanguageCode = currentLang === 'id' ? 'en' : 'id';
      const otherMeta = SUPPORTED_LANGUAGES.find((l) => l.code === otherLang)!;

      // 1. Synthesize current language voiceover
      const currentSegments = project.segments
        .map((s) => ({ id: s.id, text: s.narration.trim() }))
        .filter((s) => s.text.length >= 2);
      if (currentSegments.length === 0) {
        onToast('Narasi masih kosong.', 'error');
        return;
      }

      const currTts = await generateNaturalVoiceover({
        segments: currentSegments,
        voiceName: narrator.voiceName,
        language: currentLang,
        style: getNarratorVoiceDirection(narrator, currentLang),
      });

      const currSyncedSegs =
        currTts.segmentTimings.length > 0
          ? applyVoiceoverTimingsToSegments(
              project.segments,
              currTts.segmentTimings,
              project.syncCaptionsWithVoice ?? true,
            )
          : project.segments;

      const currFingerprint = computeVoiceFingerprint(
        currSyncedSegs,
        currentLang,
        project.avatarId,
      );
      const updatedCurrentProject: NewsProject = {
        ...project,
        segments: currSyncedSegs,
        voiceAudioUrl: currTts.audioDataUrl,
        voiceSynced: currTts.segmentTimings.length > 0,
        voiceTotalDurationSec: currTts.totalDurationSec,
        voiceFingerprint: currFingerprint,
        updatedAt: new Date().toISOString(),
      };
      const currEdition = snapshotCurrentEdition(updatedCurrentProject);

      // 2. Ensure the other language edition exists (use cached edition or translate via AI)
      let otherEdition = project.editions?.[otherLang];
      if (!otherEdition || !otherEdition.segments?.length) {
        const translated = await translateProjectContent({
          targetLanguage: otherLang,
          targetLanguageName: otherMeta.name,
          title: project.title,
          summary: project.summary,
          tags: project.tags,
          segments: project.segments,
        });
        otherEdition = {
          language: otherLang,
          title: translated.title || project.title,
          summary: translated.summary || project.summary,
          tags: translated.tags?.length ? translated.tags : project.tags,
          segments: project.segments.map((seg, i) => {
            const m = translated.segments?.[i];
            return {
              id: seg.id,
              label: m?.label || seg.label,
              narration: m?.narration || seg.narration,
              caption: m?.caption || seg.caption,
              lowerThird: m?.lowerThird || seg.lowerThird,
              keyStat: m?.keyStat !== undefined ? m.keyStat : seg.keyStat,
              durationFrames: seg.durationFrames,
            };
          }),
          updatedAt: new Date().toISOString(),
        };
      }

      // 3. Synthesize the other language voiceover
      const otherSegInput = otherEdition.segments
        .map((s) => ({ id: s.id, text: s.narration.trim() }))
        .filter((s) => s.text.length >= 2);
      const otherTts = await generateNaturalVoiceover({
        segments: otherSegInput,
        voiceName: narrator.voiceName,
        language: otherLang,
        style: getNarratorVoiceDirection(narrator, otherLang),
      });

      const otherTimingById = new Map(otherTts.segmentTimings.map((t) => [t.id, t]));
      const syncedOtherSegments = otherEdition.segments.map((seg, idx) => {
        const match = otherTimingById.get(seg.id) || otherTts.segmentTimings[idx];
        if (!match) return seg;
        return {
          ...seg,
          durationFrames: Math.max(30, match.durationFrames),
          voiceStartSec: match.startSec,
          voiceEndSec: match.endSec,
          voiceSpeechDurationSec: match.speechDurationSec,
          caption:
            (project.syncCaptionsWithVoice ?? true) && seg.narration.trim()
              ? seg.narration.trim()
              : seg.caption,
        };
      });
      const syncedOtherEdition = {
        ...otherEdition,
        voiceAudioUrl: otherTts.audioDataUrl,
        voiceSynced: otherTts.segmentTimings.length > 0,
        voiceTotalDurationSec: otherTts.totalDurationSec,
        voiceFingerprint: computeVoiceFingerprint(
          syncedOtherSegments,
          otherLang,
          project.avatarId,
        ),
        segments: syncedOtherSegments,
        updatedAt: new Date().toISOString(),
      };

      onUpdateProject((prev) => ({
        ...prev,
        segments: currSyncedSegs,
        voiceAudioUrl: currTts.audioDataUrl,
        voiceSynced: currTts.segmentTimings.length > 0,
        voiceTotalDurationSec: currTts.totalDurationSec,
        voiceFingerprint: currFingerprint,
        editions: {
          ...(prev.editions || {}),
          [currentLang]: currEdition,
          [otherLang]: syncedOtherEdition,
        },
        updatedAt: new Date().toISOString(),
      }));

      onSeekFrame(0);
      onToast(
        `Voiceover Dual Bahasa siap! Bahasa Indonesia & English keduanya tersinkronisasi dengan teks — ganti tombol ID / EN kapan saja.`,
        'success',
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Gagal membuat voiceover dual bahasa (ID + EN).',
        'error',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleAuditionBgm = (trackId: Exclude<NewsBgmTrackId, 'custom'>) => {
    if (previewingBgmId === trackId) {
      bgmAuditionRef.current?.stop();
      setPreviewingBgmId(null);
      return;
    }
    if (!bgmAuditionRef.current) {
      bgmAuditionRef.current = new NewsMusicPlayer();
    }
    bgmAuditionRef.current.stop();
    bgmAuditionRef.current.start({
      trackId,
      volume: project.bgmVolume ?? 0.28,
      ducked: false,
    });
    setPreviewingBgmId(trackId);
  };

  const handleUploadBrandLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) {
      onToast('Unggah file logo gambar (.png, .webp, .svg, atau .jpg).', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateProject((prev) => ({
          ...prev,
          showBrandLogo: true,
          brandLogoUrl: reader.result as string,
          updatedAt: new Date().toISOString(),
        }));
        onToast('Logo watermark video berhasil diperbarui.', 'success');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleUploadCustomBgm = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('audio/')) {
      onToast('Unggah file audio backsound (.mp3, .wav, atau .ogg).', 'error');
      return;
    }
    const blobUrl = URL.createObjectURL(file);
    bgmAuditionRef.current?.stop();
    setPreviewingBgmId(null);
    onUpdateProject((prev) => ({
      ...prev,
      bgmEnabled: true,
      bgmTrackId: 'custom',
      bgmCustomUrl: blobUrl,
      bgmCustomName: file.name.slice(0, 40),
      updatedAt: new Date().toISOString(),
    }));
    onToast(`Musik latar "${file.name}" aktif untuk video berita.`, 'success');
    e.target.value = '';
  };

  const ensureAndSwitchLanguage = async (
    targetLang: LanguageCode,
    forceRetranslate = false,
  ): Promise<NewsProject | null> => {
    const langMeta = SUPPORTED_LANGUAGES.find((l) => l.code === targetLang);
    if (!langMeta) return null;
    if (targetLang === project.language && !forceRetranslate) return project;

    // 1. Instant local switch if target edition is already cached & not forcing re-translation
    if (!forceRetranslate) {
      const cached = switchCachedLanguageEdition(project, targetLang);
      if (cached.hitCache) {
        onUpdateProject(() => cached.project);
        onSeekFrame(0);
        onToast(
          `Beralih ke edisi ${langMeta.nativeLabel}${cached.project.voiceAudioUrl ? ' (voiceover tersinkronisasi siap diputar)' : ''}.`,
          'success',
        );
        return cached.project;
      }
    }

    // 2. Otherwise translate seamlessly via Gemini AI & preserve both language editions
    setBusyAction('translate');
    try {
      const translated = await translateProjectContent({
        targetLanguage: targetLang,
        targetLanguageName: langMeta.name,
        title: project.title,
        summary: project.summary,
        tags: project.tags,
        segments: project.segments,
      });

      const newEdition = {
        language: targetLang,
        title: translated.title || project.title,
        summary: translated.summary || project.summary,
        tags: translated.tags?.length ? translated.tags : project.tags,
        segments: project.segments.map((seg, i) => {
          const match = translated.segments?.[i];
          return {
            id: seg.id,
            label: match?.label || seg.label,
            narration: match?.narration || seg.narration,
            caption: match?.caption || seg.caption,
            lowerThird: match?.lowerThird || seg.lowerThird,
            keyStat: match?.keyStat !== undefined ? match.keyStat : seg.keyStat,
            durationFrames: seg.durationFrames,
          };
        }),
        voiceAudioUrl: undefined,
        voiceSynced: false,
        voiceTotalDurationSec: undefined,
        updatedAt: new Date().toISOString(),
      };

      const nextProj = applyEditionToProject(project, targetLang, newEdition);
      onUpdateProject(() => nextProj);
      onSeekFrame(0);
      onToast(
        `Seluruh skrip, subtitle & pita berita diterjemahkan ke ${langMeta.nativeLabel}. Klik Buat Voiceover ${langMeta.shortLabel} untuk menyintesis suara ${langMeta.name}.`,
        'success',
      );
      return nextProj;
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal menerjemahkan proyek.', 'error');
      return null;
    } finally {
      setBusyAction(null);
    }
  };

  const handleTranslate = async (targetLang: LanguageCode, forceRetranslate = false) => {
    await ensureAndSwitchLanguage(targetLang, forceRetranslate);
  };

  const handleGenerateMetadata = async () => {
    const fullNarration = project.segments.map((s) => s.narration).join(' ');
    setBusyAction('metadata');
    try {
      const meta = await generateViralMetadata({
        scriptText: `${project.title}\n${fullNarration}`,
        category: project.category,
        language: project.language,
      });
      setSuggestedTitles(meta.titles || []);
      setSocialCaptionDraft(meta.socialCaption || '');
      if (meta.tags?.length) {
        onUpdateProject((prev) => ({
          ...prev,
          tags: meta.tags.slice(0, 10),
          updatedAt: new Date().toISOString(),
        }));
      }
      onToast('Variasi judul menarik & tagar SEO otomatis berhasil dibuat.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal menghasilkan judul dan tag.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRenderVideo = async (format: 'mp4' | 'webm' = 'mp4') => {
    if (!exportGate.allowed) {
      onToast(exportGate.message, 'error');
      return;
    }
    if (!stageRef.current) return;

    // Pause live preview and reset to frame 0 so export audio & video lock 1:1 from 00:00:00
    if (isPlaying) onTogglePlay();
    onSeekFrame(0);

    try {
      setReadyDownload(null);
      setShowRenderedPreview(false);
      let exportVoiceUrl = project.voiceAudioUrl;
      let exportSegments = project.segments;

      // Auto-synthesize voiceover first if missing OR out-of-sync with edited script/narrator!
      if (!exportVoiceUrl || !isVoiceoverSyncedWithScript(project)) {
        setExportProgress(
          `Menyintesis ulang voiceover ${project.language === 'en' ? 'English' : 'Bahasa Indonesia'} agar 100% sesuai naskah...`,
        );
        const validSegs = project.segments
          .map((s) => ({ id: s.id, text: s.narration.trim() }))
          .filter((s) => s.text.length >= 2);
        if (validSegs.length > 0) {
          const ttsRes = await generateNaturalVoiceover({
            segments: validSegs,
            voiceName: narrator.voiceName,
            language: project.language,
            style: getNarratorVoiceDirection(narrator, project.language),
          });
          exportVoiceUrl = ttsRes.audioDataUrl;
          if (ttsRes.segmentTimings.length > 0) {
            exportSegments = applyVoiceoverTimingsToSegments(
              project.segments,
              ttsRes.segmentTimings,
              project.syncCaptionsWithVoice ?? true,
            );
          }
          onUpdateProject((prev) => {
            const updated: NewsProject = {
              ...prev,
              segments: exportSegments,
              voiceAudioUrl: exportVoiceUrl,
              voiceSynced: ttsRes.segmentTimings.length > 0,
              voiceTotalDurationSec: ttsRes.totalDurationSec,
              voiceFingerprint: computeVoiceFingerprint(
                exportSegments,
                prev.language,
                prev.avatarId,
              ),
              updatedAt: new Date().toISOString(),
            };
            updated.editions = {
              ...(prev.editions || {}),
              [prev.language]: snapshotCurrentEdition(updated),
            };
            return updated;
          });
        }
      }

      const hdSpec = getHdExportSpec(project.aspectRatio, activeVideoQuality);
      const exportTotalFrames = getTotalFramesWithOutro(
        exportSegments,
        outroEnabled,
        outroDurationSec,
      );
      const recordDurationMs = Math.max(
        4000,
        Math.min(1_850_000, Math.round((exportTotalFrames / FPS) * 1000)),
      );

      exportAbortRef.current?.abort();
      const abortCtrl = new AbortController();
      exportAbortRef.current = abortCtrl;

      setExportProgress(
        `Merender ${hdSpec.label} (${formatDurationHuman(exportTotalFrames / FPS)}) termasuk animasi logo akhir video...`,
      );

      const webmBlob = await stageRef.current.recordShortVideo({
        durationMs: recordDurationMs,
        voiceAudioUrl: exportVoiceUrl,
        segments: exportSegments,
        videoQuality: activeVideoQuality,
        outroEnabled,
        outroLogoUrl,
        outroDurationSec,
        outroTagline,
        onExportFrame: (f) => onSetExportFrame?.(f),
        onProgress: (elapsedSec, totalSec) => {
          const pct = Math.min(99, Math.round((elapsedSec / Math.max(1, totalSec)) * 100));
          setExportProgress(
            `Merender ${hdSpec.label} · ${pct}% (${formatDurationHuman(elapsedSec)} / ${formatDurationHuman(totalSec)})...`,
          );
        },
        abortSignal: abortCtrl.signal,
        bgmEnabled: project.bgmEnabled ?? true,
        bgmTrackId: project.bgmTrackId || 'breaking-pulse',
        bgmVolume: project.bgmVolume ?? 0.28,
        bgmAutoDuck: project.bgmAutoDuck ?? true,
        bgmCustomUrl: project.bgmCustomUrl,
      });

      const exportFilename = sanitizeExportFilename(
        `wartaklip-${project.id}-${activeFormatMode}-${activeVideoQuality}-${project.language}`,
        format,
      );

      let finalDownloadUrl = '';
      let finalPreviewUrl = '';
      let finalSizeBytes = webmBlob.size;
      let finalFilename = exportFilename;
      let isBlobUrl = false;

      if (format === 'mp4') {
        setExportProgress(`Menyiapkan konversi ${hdSpec.label} ke format MP4 (H.264 High Profile / AAC)...`);
        const mp4Job = await convertWebmToServerMp4Job(webmBlob, {
          quality: activeVideoQuality,
          filename: exportFilename,
          abortSignal: abortCtrl.signal,
          onProgress: (stage, chunkIdx, totalChunks) => {
            if (stage === 'uploading') {
              setExportProgress(
                `Mengunggah rekaman ${hdSpec.label} ke konverter MP4 (${chunkIdx}/${totalChunks})...`,
              );
            } else {
              setExportProgress(
                `Mengonversi ${hdSpec.label} ke MP4 siap pakai (H.264 / AAC)...`,
              );
            }
          },
        });
        finalDownloadUrl = mp4Job.downloadUrl;
        finalPreviewUrl = mp4Job.previewUrl;
        finalSizeBytes = mp4Job.sizeBytes;
        finalFilename = mp4Job.filename;
        isBlobUrl = false;
      } else {
        const blobUrl = URL.createObjectURL(webmBlob);
        finalDownloadUrl = blobUrl;
        finalPreviewUrl = blobUrl;
        finalSizeBytes = webmBlob.size;
        isBlobUrl = true;
      }

      onSeekFrame(0);
      setShowRenderedPreview(false);
      setReadyDownload({
        format,
        filename: finalFilename,
        downloadUrl: finalDownloadUrl,
        previewUrl: finalPreviewUrl,
        sizeBytes: finalSizeBytes,
        qualityLabel: hdSpec.label,
        isBlobUrl,
      });

      // Attempt immediate download via DOM-attached link; persistent button below guarantees
      // 1-click download even if the browser/iframe blocks delayed automatic downloads.
      triggerSafeFileDownload(finalDownloadUrl, finalFilename);

      onToast(
        `Video berita ${hdSpec.label} (.${format}, ${formatFileSizeLabel(finalSizeBytes)}) selesai dirender! Jika unduhan otomatis tidak muncul, klik tombol "Unduh Video ${format.toUpperCase()}" di bawah.`,
        'success',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal merender atau mengonversi video.';
      onToast(msg, msg.toLowerCase().includes('dibatalkan') ? 'info' : 'error');
    } finally {
      exportAbortRef.current = null;
      setExportProgress(null);
    }
  };

  const updateSegment = (segId: string, patch: Partial<ScriptSegment>) => {
    onUpdateProject((prev) => {
      const narrationChanged = patch.narration !== undefined;
      const nextSegments = prev.segments.map((s) => {
        if (s.id !== segId) return s;
        const nextSeg = { ...s, ...patch };
        if (narrationChanged && (prev.syncCaptionsWithVoice ?? true)) {
          nextSeg.caption = patch.narration || '';
        }
        if (
          patch.narration !== undefined ||
          patch.keyStat !== undefined ||
          patch.lowerThird !== undefined
        ) {
          nextSeg.illustrationSpec = buildNarrationIllustrationSpec({
            category: prev.category,
            headline: nextSeg.lowerThird || prev.title,
            narration: nextSeg.narration || nextSeg.caption,
            keyStat: nextSeg.keyStat,
          });
        }
        return nextSeg;
      });
      return {
        ...prev,
        segments: nextSegments,
        ...(narrationChanged
          ? {
              voiceAudioUrl: undefined,
              voiceSynced: false,
              voiceFingerprint: undefined,
            }
          : {}),
        updatedAt: new Date().toISOString(),
      };
    });
  };

  const addSegment = () => {
    const realPool = project.mediaPool.filter(
      (m) => Boolean(m.url) && !m.url.startsWith('data:image/svg'),
    );
    const fallbackClip =
      realPool[project.segments.length % Math.max(1, realPool.length)] ||
      selectPhotorealisticAiPhotos({
        query: project.title,
        category: project.category,
        narration: project.summary,
        language: project.language,
        count: 1,
        excludeUrls: project.segments.map((s) => s.clipUrl).filter(Boolean),
      })[0];
    const defaultNarration =
      'Tambahkan fakta lanjutan atau kutipan data resmi dari sumber berita terkait di sini.';
    const defaultLowerThird = `UPDATE · ${project.category.toUpperCase()}`;
    const newSeg: ScriptSegment = {
      id: `seg-${Date.now()}`,
      label: `Adegan ${project.segments.length + 1}`,
      narration: defaultNarration,
      caption: defaultNarration,
      lowerThird: defaultLowerThird,
      durationFrames: 150,
      cameraPreset: 'dynamic',
      emotion: 'neutral',
      visualQuery: project.title.slice(0, 36),
      visualLayout: 'fullscreen',
      keyStat: '',
      sourceName: project.sources[0]?.publisher || 'Sumber Berita',
      sourceUrl: project.sources[0]?.uri || '',
      clipType: fallbackClip.type,
      clipUrl: fallbackClip.url,
      clipPosterUrl: fallbackClip.posterUrl || fallbackClip.url,
      clipCredit: fallbackClip.credit || 'Foto Real AI HD · Gemini',
      illustrationSpec: buildNarrationIllustrationSpec({
        category: project.category,
        headline: defaultLowerThird,
        narration: defaultNarration,
      }),
    };
    onUpdateProject((prev) => ({
      ...prev,
      segments: [...prev.segments, newSeg],
      voiceAudioUrl: undefined,
      voiceSynced: false,
      voiceFingerprint: undefined,
      updatedAt: new Date().toISOString(),
    }));
    setSelectedSegmentId(newSeg.id);
  };

  const removeSegment = (segId: string) => {
    if (project.segments.length <= 1) return;
    const remaining = project.segments.filter((s) => s.id !== segId);
    onUpdateProject((prev) => ({
      ...prev,
      segments: remaining,
      voiceAudioUrl: undefined,
      voiceSynced: false,
      voiceFingerprint: undefined,
      updatedAt: new Date().toISOString(),
    }));
    setSelectedSegmentId(remaining[0].id);
  };

  const handleSelectNarrator = (profile: VoiceNarratorProfile) => {
    onUpdateProject((prev) => {
      const changed = prev.avatarId !== profile.id;
      return {
        ...prev,
        avatarId: profile.id,
        suitColor: profile.accentColor,
        studioColor: profile.studioColor,
        ...(changed
          ? {
              voiceAudioUrl: undefined,
              voiceSynced: false,
              voiceFingerprint: undefined,
            }
          : {}),
        updatedAt: new Date().toISOString(),
      };
    });
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left 7 cols: Multi-Source 3D Video Stage + Pre-Render Verification Gate + Remotion Timeline */}
      <div className="xl:col-span-7 space-y-4">
        {/* Stage Header & Quick Format Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white truncate">
              {project.title}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              <span>{project.category}</span>
              <span aria-hidden="true">·</span>
              <span>100% Visual AI ({project.segments.length} adegan)</span>
              <span aria-hidden="true">·</span>
              <span>
                Bahasa: {SUPPORTED_LANGUAGES.find((l) => l.code === project.language)?.nativeLabel || project.language}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {formatDurationHuman(totalFrames / FPS)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-emerald-700 dark:text-emerald-400">
                {activeVideoQuality === 'fhd1080' ? 'Full HD 1080p' : 'HD 720p'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 max-w-full">
            {/* Dedicated 2-Language Switcher: Bahasa Indonesia (ID) & English (EN) */}
            <div
              data-testid="language-switcher"
              role="group"
              aria-label="Pilihan Bahasa Video & Voiceover"
              className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            >
              {SUPPORTED_LANGUAGES.map((lang) => {
                const active = project.language === lang.code;
                const hasVoice =
                  active
                    ? Boolean(project.voiceAudioUrl)
                    : Boolean(project.editions?.[lang.code]?.voiceAudioUrl);
                return (
                  <button
                    key={lang.code}
                    type="button"
                    data-testid={`lang-btn-${lang.code}`}
                    disabled={busyAction === 'translate'}
                    onClick={() => void handleTranslate(lang.code)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                      active
                        ? 'bg-rose-600 text-white shadow-sm'
                        : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    <Globe className="w-3 h-3 shrink-0" />
                    <span>{lang.code === 'id' ? 'ID Indonesia' : 'EN English'}</span>
                    {hasVoice && (
                      <span
                        title={`Voiceover ${lang.shortLabel} siap`}
                        className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-emerald-300' : 'bg-emerald-500'}`}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              {(['9:16', '16:9'] as AspectRatio[]).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() =>
                    onUpdateProject((prev) => ({ ...prev, aspectRatio: ratio }))
                  }
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    project.aspectRatio === ratio
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {ratio === '9:16' ? '9:16 Vertikal' : '16:9 Layar Lebar'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Format Durasi (Short <= 1 mnt vs Long YouTube >= 10 mnt) & Kualitas HD Bar */}
        <div
          data-testid="duration-quality-bar"
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2.5"
        >
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Mode Format Durasi Video"
              className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            >
              <button
                type="button"
                data-testid="format-mode-short"
                onClick={() => handleApplyFormatAndDuration('short', Math.min(60, activeFormatMode === 'short' ? activeTargetSec : 45))}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  activeFormatMode === 'short'
                    ? 'bg-rose-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Clock className="w-3 h-3 shrink-0" />
                <span>Short (≤ 1 mnt)</span>
              </button>
              <button
                type="button"
                data-testid="format-mode-long"
                onClick={() => handleApplyFormatAndDuration('long', Math.max(600, activeFormatMode === 'long' ? activeTargetSec : 600))}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  activeFormatMode === 'long'
                    ? 'bg-slate-900 dark:bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <MonitorPlay className="w-3 h-3 shrink-0" />
                <span>Long YouTube (≥ 10 mnt)</span>
              </button>
            </div>

            {/* Quick Duration Presets */}
            <div className="flex items-center gap-1">
              {(activeFormatMode === 'short'
                ? [
                    { label: '30d', sec: 30 },
                    { label: '45d', sec: 45 },
                    { label: '60d', sec: 60 },
                  ]
                : [
                    { label: '10 mnt', sec: 600 },
                    { label: '12 mnt', sec: 720 },
                    { label: '15 mnt', sec: 900 },
                    { label: '20 mnt', sec: 1200 },
                  ]
              ).map((preset) => {
                const isSelected = Math.abs(activeTargetSec - preset.sec) <= 5;
                return (
                  <button
                    key={preset.sec}
                    type="button"
                    data-testid={`duration-preset-${preset.sec}`}
                    onClick={() => handleApplyFormatAndDuration(activeFormatMode, preset.sec)}
                    className={`px-2 py-1 text-[11px] font-mono font-semibold rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-rose-400'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}

              <label htmlFor="custom-target-duration" className="sr-only">
                Durasi Kustom ({activeFormatMode === 'short' ? 'detik, maks 60' : 'menit, min 10'})
              </label>
              <input
                id="custom-target-duration"
                type="number"
                min={activeFormatMode === 'short' ? 15 : 10}
                max={activeFormatMode === 'short' ? 60 : 30}
                value={activeFormatMode === 'short' ? activeTargetSec : Math.round(activeTargetSec / 60)}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (!Number.isFinite(val)) return;
                  const nextSec = activeFormatMode === 'short' ? val : val * 60;
                  handleApplyFormatAndDuration(activeFormatMode, nextSec, false);
                }}
                aria-label={activeFormatMode === 'short' ? 'Durasi Short dalam detik' : 'Durasi Long YouTube dalam menit'}
                className="w-14 px-2 py-1 text-[11px] font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {activeFormatMode === 'short' ? 'dtk' : 'mnt'}
              </span>
            </div>
          </div>

          {/* Video Style Preset & HD Quality Toggle */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Gaya Tampilan Video"
              className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            >
              {(
                [
                  { id: 'editorial-reference', label: 'Gaya Referensi' },
                  { id: 'news-broadcast', label: 'Berita TV' },
                ] as { id: VideoStylePreset; label: string }[]
              ).map((styleOpt) => {
                const activeStyle =
                  (project.videoStylePreset || 'editorial-reference') === styleOpt.id;
                return (
                  <button
                    key={styleOpt.id}
                    type="button"
                    data-testid={`style-${styleOpt.id}`}
                    onClick={() =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        videoStylePreset: styleOpt.id,
                      }))
                    }
                    className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      activeStyle
                        ? 'bg-amber-500 text-slate-950 shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {styleOpt.label}
                  </button>
                );
              })}
            </div>

            <div
              role="group"
              aria-label="Kualitas Resolusi Video HD"
              className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            >
              {(
                [
                  { id: 'fhd1080', label: 'Full HD 1080p' },
                  { id: 'hd720', label: 'HD 720p' },
                ] as { id: VideoQualityPreset; label: string }[]
              ).map((q) => (
                <button
                  key={q.id}
                  type="button"
                  data-testid={`quality-${q.id}`}
                  onClick={() => onUpdateProject((prev) => ({ ...prev, videoQuality: q.id }))}
                  className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    activeVideoQuality === q.id
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Anchor-Free Three.js Multi-Source B-Roll Montage Stage + Editorial Reference Typography + Animated Logo Outro */}
        <ThreeNewsStage
          ref={stageRef}
          frame={frame}
          totalFrames={totalFrames}
          isPlaying={isPlaying}
          activeSegment={activeSegment}
          outroState={outroState}
          outroEnabled={outroEnabled}
          outroLogoUrl={outroLogoUrl}
          outroDurationSec={outroDurationSec}
          outroTagline={outroTagline}
          videoQuality={activeVideoQuality}
          videoStylePreset={project.videoStylePreset || 'editorial-reference'}
          editorialHashtagPrefix={
            project.editorialHashtagPrefix ?? DEFAULT_EDITORIAL_HASHTAG_PREFIX
          }
          editorialHashtagAccent={
            project.editorialHashtagAccent ?? DEFAULT_EDITORIAL_HASHTAG_ACCENT
          }
          editorialChannelLabel={
            project.editorialChannelLabel ?? DEFAULT_EDITORIAL_CHANNEL_LABEL
          }
          editorialSignature={
            project.editorialSignature ?? DEFAULT_EDITORIAL_SIGNATURE
          }
          editorialProductionDate={
            project.editorialProductionDate || formatProductionDateStamp()
          }
          narrator={narrator}
          accentColor={project.suitColor}
          studioColor={project.studioColor}
          cameraPreset={project.cameraPreset}
          aspectRatio={project.aspectRatio}
          motionIntensity={project.gestureIntensity}
          showCaptions={project.showCaptions}
          showLowerThird={project.showLowerThird}
          showSourceBadge={project.showSourceBadge ?? true}
          showBrandLogo={project.showBrandLogo ?? true}
          brandLogoUrl={project.brandLogoUrl || DEFAULT_BRAND_LOGO_URL}
          brandLogoPosition={project.brandLogoPosition || 'top-left'}
          voiceSynced={project.voiceSynced}
          bgmEnabled={project.bgmEnabled ?? true}
          bgmTrackId={project.bgmTrackId || 'breaking-pulse'}
          factCheckStatus={project.factCheckStatus}
          accuracyScore={project.accuracyScore}
          category={project.category}
          language={project.language}
          audioEnergyRef={audioEnergyRef}
        />

        {/* Pre-Render Fact-Check Gate & Render Actions */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 shrink-0">
              {exportGate.severity === 'ok' ? (
                <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              ) : exportGate.severity === 'blocked' ? (
                <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                Gerbang Verifikasi Pra-Render
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                {exportGate.message}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleInlineFactCheck}
              disabled={busyAction === 'factcheck'}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{busyAction === 'factcheck' ? 'Memeriksa...' : 'Cek Fakta Real-Time'}</span>
            </button>

            <button
              type="button"
              data-testid="render-mp4-btn"
              onClick={() => void handleRenderVideo('mp4')}
              disabled={!exportGate.allowed || Boolean(exportProgress)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-rose-600 text-white hover:bg-slate-800 dark:hover:bg-rose-700 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {exportProgress
                  ? 'Memproses HD MP4...'
                  : `Render ${activeVideoQuality === 'fhd1080' ? 'Full HD' : 'HD'} (.mp4)`}
              </span>
            </button>

            <button
              type="button"
              data-testid="render-webm-btn"
              onClick={() => void handleRenderVideo('webm')}
              disabled={!exportGate.allowed || Boolean(exportProgress)}
              title="Unduh langsung format WebM HD tanpa konversi MP4"
              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3 h-3" />
              <span>.webm</span>
            </button>

            {exportProgress && (
              <button
                type="button"
                onClick={() => exportAbortRef.current?.abort()}
                className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" />
                <span>Batalkan</span>
              </button>
            )}

            <button
              type="button"
              data-testid="open-cover-ai-btn"
              onClick={() => setInspectorTab('cover')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-amber-300 dark:border-amber-800/80 text-amber-800 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/80 dark:hover:bg-amber-950/50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Cover AI</span>
            </button>

            <button
              type="button"
              onClick={onScheduleProject}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-rose-200 dark:border-rose-900/70 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Video className="w-3.5 h-3.5" />
              <span>Jadwalkan</span>
            </button>
          </div>

          {exportProgress && (
            <div
              data-testid="export-progress-banner"
              className="rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              {exportProgress}
            </div>
          )}

          {readyDownload && !exportProgress && (
            <div
              data-testid="rendered-download-ready"
              className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 p-3 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>
                      Video {readyDownload.format.toUpperCase()} Siap Diunduh ({readyDownload.qualityLabel})
                    </span>
                  </div>
                  <div className="text-[11px] text-emerald-800/85 dark:text-emerald-300/80 truncate mt-0.5">
                    {readyDownload.filename} · {formatFileSizeLabel(readyDownload.sizeBytes)}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <a
                    data-testid="download-ready-video-link"
                    href={readyDownload.downloadUrl}
                    download={readyDownload.filename}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh Video {readyDownload.format.toUpperCase()}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setShowRenderedPreview((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Video className="w-3.5 h-3.5" />
                    <span>{showRenderedPreview ? 'Tutup Pratinjau' : 'Putar Hasil'}</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Tutup panel unduhan video"
                    onClick={() => {
                      setShowRenderedPreview(false);
                      setReadyDownload(null);
                    }}
                    className="p-1.5 rounded-lg text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              {showRenderedPreview && (
                <video
                  src={readyDownload.previewUrl}
                  controls
                  playsInline
                  className="w-full max-h-64 rounded-lg bg-black border border-emerald-200 dark:border-emerald-800"
                />
              )}
            </div>
          )}
        </div>

        {/* Remotion Multi-Track Timeline */}
        <RemotionTimeline
          segments={project.segments}
          frame={frame}
          isPlaying={isPlaying}
          language={project.language}
          hasVoiceover={Boolean(project.voiceAudioUrl)}
          voiceSynced={project.voiceSynced}
          bgmEnabled={project.bgmEnabled ?? true}
          bgmTrackId={project.bgmTrackId || 'breaking-pulse'}
          bgmCustomName={project.bgmCustomName}
          bgmVolume={project.bgmVolume ?? 0.28}
          outroEnabled={outroEnabled}
          outroDurationSec={outroDurationSec}
          isMuted={isMuted}
          selectedSegmentId={activeSegment?.segment.id || selectedSegmentId}
          onTogglePlay={onTogglePlay}
          onSeekFrame={onSeekFrame}
          onReset={onResetPlayback}
          onToggleMute={onToggleMute}
          onSelectSegment={(segId, startFrame) => {
            setSelectedSegmentId(segId);
            onSeekFrame(startFrame);
          }}
          onSelectOutro={(outroFrame) => onSeekFrame(outroFrame)}
        />
      </div>

      {/* Right 5 cols: Direct News-to-Video Generator, Multi-Source Footage Pool & Localization */}
      <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {/* Inspector Segmented Tabs */}
        <div
          role="tablist"
          aria-label="Panel Pengaturan Studio"
          className="grid grid-cols-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60"
        >
          {[
            { id: 'script' as const, label: 'Adegan', icon: FileText },
            { id: 'media' as const, label: 'Visual & Suara', icon: Film },
            { id: 'cover' as const, label: 'Cover AI', icon: ImageIcon },
            { id: 'localize' as const, label: 'Bahasa & SEO', icon: Globe },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = inspectorTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setInspectorTab(tab.id)}
                className={`flex items-center justify-center gap-1 py-3 px-1.5 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap border-b-2 ${
                  active
                    ? 'border-rose-600 text-rose-700 dark:text-rose-400 bg-white dark:bg-slate-900'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="p-4 space-y-5 max-h-[780px] overflow-y-auto">
          {/* === TAB 1: DIRECT NEWS-TO-VIDEO GENERATOR & SCENE EDITOR === */}
          {inspectorTab === 'script' && (
            <>
              <form
                onSubmit={handleGenerateNewsVideo}
                className="space-y-3 pb-4 border-b border-slate-200 dark:border-slate-800"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="raw-news-input"
                    className="text-sm font-semibold text-slate-900 dark:text-white"
                  >
                    Generate Video Langsung dari Sumber Berita
                  </label>
                  <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                    {activeFormatMode === 'long'
                      ? `YouTube Long · ${formatDurationHuman(activeTargetSec)}`
                      : `Short · ${formatDurationHuman(activeTargetSec)}`}
                  </span>
                </div>
                <textarea
                  id="raw-news-input"
                  name="rawNewsInput"
                  rows={3}
                  value={rawNewsInput}
                  onChange={(e) => setRawNewsInput(e.target.value)}
                  placeholder={
                    activeFormatMode === 'long'
                      ? 'Tulis topik dokumenter / ulasan YouTube mendalam (misal: Analisis Kebijakan Ekonomi & Kepemimpinan Nasional)... AI akan menyusun 10-12 bab editorial lengkap (≥10 menit) dengan 100% visual AI bervariasi sesuai tema + animasi logo akhir video.'
                      : 'Tulis topik berita atau tempel isi berita (misal: Ekspansi kendaraan listrik Indonesia 2026)... AI akan merangkum fakta berita terkini & menghasilkan 100% visual AI sesuai tema berita + animasi logo akhir video.'
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500"
                />

                <label htmlFor="auto-voice-generate" className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                  <input
                    id="auto-voice-generate"
                    name="autoVoiceOnGenerate"
                    type="checkbox"
                    checked={autoVoiceOnGenerate}
                    onChange={(e) => setAutoVoiceOnGenerate(e.target.checked)}
                    className="rounded accent-rose-600"
                  />
                  <span>
                    Otomatis buat voiceover ({project.language === 'en' ? 'English' : 'Bahasa Indonesia'}) tersinkronisasi saat generate
                  </span>
                </label>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <select
                      id="news-category"
                      name="newsCategory"
                      aria-label="Kategori Berita"
                      value={project.category}
                      onChange={(e) => {
                        const nextCat = e.target.value;
                        const isSportCat = /olahraga|sport/i.test(nextCat);
                        const isHorrorCat = /horor|misteri/i.test(nextCat);
                        onUpdateProject((prev) => {
                          const matchedNarrator = isHorrorCat
                            ? VOICE_NARRATOR_PROFILES.find((v) => v.id === 'narrator-horor')
                            : isSportCat
                              ? VOICE_NARRATOR_PROFILES.find((v) => v.id === 'narrator-sport')
                              : undefined;
                          const matchedBgPool =
                            isSportCat || isHorrorCat
                              ? selectPhotorealisticAiPhotos({
                                  query: isHorrorCat
                                    ? 'cerita horor rumah angker lorong gelap hutan mistis'
                                    : 'berita sport stadion sepak bola badminton basket arena',
                                  category: nextCat,
                                  language: prev.language,
                                  count: 4,
                                })
                              : [];
                          const nextPool = matchedBgPool.length
                            ? [
                                ...matchedBgPool,
                                ...prev.mediaPool.filter(
                                  (m) => !matchedBgPool.some((b) => b.url === m.url),
                                ),
                              ].slice(0, 28)
                            : prev.mediaPool;
                          return {
                            ...prev,
                            category: nextCat,
                            mediaPool: nextPool,
                            ...(matchedNarrator
                              ? {
                                  avatarId: matchedNarrator.id,
                                  suitColor: matchedNarrator.accentColor,
                                  studioColor: matchedNarrator.studioColor,
                                  bgmTrackId: isHorrorCat ? 'horror-suspense' : 'sport-anthem',
                                  voiceAudioUrl: undefined,
                                  voiceSynced: false,
                                  voiceFingerprint: undefined,
                                }
                              : {}),
                            updatedAt: new Date().toISOString(),
                          };
                        });
                        if (isHorrorCat) {
                          onToast(
                            'Mode Horor & Misteri aktif: background horor, BGM Horor & Misteri Malam, dan suara Narator Cerita Horor siap dipakai.',
                            'info',
                          );
                        } else if (isSportCat) {
                          onToast(
                            'Mode Olahraga / Sport aktif: background arena sport, BGM Arena Sport & Aksi, dan suara Komentator Berita Sport siap dipakai.',
                            'info',
                          );
                        }
                      }}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200"
                    >
                      <option value="Nasional">Nasional</option>
                      <option value="Energi & Ekonomi">Energi & Ekonomi</option>
                      <option value="Olahraga / Sport">Olahraga / Sport</option>
                      <option value="Horor & Misteri">Horor & Misteri</option>
                      <option value="Teknologi">Teknologi</option>
                      <option value="Internasional">Internasional</option>
                      <option value="Cek Fakta">Cek Fakta</option>
                      <option value="Lingkungan">Lingkungan</option>
                    </select>

                    <select
                      id="news-language"
                      name="newsLanguage"
                      aria-label="Bahasa Video & Voiceover"
                      value={project.language}
                      onChange={(e) => void handleTranslate(e.target.value as LanguageCode)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200"
                    >
                      <option value="id">ID · Indonesia</option>
                      <option value="en">EN · English</option>
                    </select>
                  </div>

                  <button
                    type="submit"
                    disabled={busyAction === 'script' || busyAction === 'tts-auto'}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      {busyAction === 'script'
                        ? 'Menyusun Bab & Klip Unik...'
                        : busyAction === 'tts-auto'
                          ? 'Menyintesis Suara...'
                          : activeFormatMode === 'long'
                            ? 'Generate Long Video YouTube'
                            : 'Generate Video Berita'}
                    </span>
                  </button>
                </div>
              </form>

              {/* Cited News Sources Section */}
              {project.sources.length > 0 && (
                <div className="space-y-2 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Sumber Berita Terhubung ({project.sources.length})
                    </h2>
                  </div>
                  <div className="space-y-1.5">
                    {project.sources.slice(0, 4).map((src) => (
                      <a
                        key={src.id}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-rose-400 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {src.title}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            {src.publisher}
                            {src.publishedAt ? ` · ${src.publishedAt}` : ''}
                          </div>
                        </div>
                        <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Segment Selector & Editor */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Susunan Adegan & Cuplikan Sumber
                  </h2>
                  <button
                    type="button"
                    onClick={addSegment}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Adegan</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {project.segments.map((seg, i) => {
                    const isSel = seg.id === activeEditingSegment?.id;
                    return (
                      <button
                        key={seg.id}
                        type="button"
                        onClick={() => {
                          setSelectedSegmentId(seg.id);
                          const start = project.segments
                            .slice(0, i)
                            .reduce((acc, s) => acc + s.durationFrames, 0);
                          onSeekFrame(start);
                        }}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          isSel
                            ? 'bg-slate-900 dark:bg-rose-600 text-white border-slate-900 dark:border-rose-600'
                            : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-400'
                        }`}
                      >
                        {i + 1}. {seg.label}
                      </button>
                    );
                  })}
                </div>

                {activeEditingSegment && (
                  <div className="space-y-3 pt-1">
                    {/* Active scene attached clip summary + direct manual upload / drag-and-drop */}
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragOverSegmentId(activeEditingSegment.id);
                      }}
                      onDragLeave={() => setDragOverSegmentId(null)}
                      onDrop={(e) => handleSegmentFileDrop(activeEditingSegment.id, e)}
                      className={`p-2.5 rounded-lg border transition-colors space-y-2 ${
                        dragOverSegmentId === activeEditingSegment.id
                          ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-500 border-dashed'
                          : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="w-16 h-10 rounded overflow-hidden bg-slate-900 shrink-0 relative flex items-center justify-center">
                          {activeEditingSegment.clipType === 'video' &&
                          !activeEditingSegment.clipPosterUrl &&
                          activeEditingSegment.clipUrl ? (
                            <video
                              src={activeEditingSegment.clipUrl}
                              muted
                              playsInline
                              className="w-full h-full object-cover"
                            />
                          ) : !activeEditingSegment.clipPosterUrl && !activeEditingSegment.clipUrl ? (
                            <div className="w-full h-full bg-slate-900 flex flex-col items-center justify-center border border-slate-700 rounded">
                              <ImageIcon className="w-3.5 h-3.5 text-slate-400" />
                            </div>
                          ) : (
                            <img
                              src={activeEditingSegment.clipPosterUrl || activeEditingSegment.clipUrl}
                              alt={activeEditingSegment.label}
                              className="w-full h-full object-cover"
                            />
                          )}
                          <span className="absolute bottom-0.5 left-0.5 px-1 rounded text-[8px] font-mono font-bold bg-black/75 text-white">
                            {activeEditingSegment.clipType === 'video' ? 'VID' : 'IMG'}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {activeEditingSegment.clipCredit}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {activeEditingSegment.clipType === 'video'
                              ? 'Klip Video'
                              : 'Foto Visual'}{' '}
                            · Seret file ke sini atau klik Upload
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          ref={sceneDirectUploadRef}
                          data-testid="scene-direct-upload-input"
                          type="file"
                          accept="image/*,video/mp4,video/webm,video/quicktime,video/*"
                          onChange={(e) =>
                            handleUploadForSpecificSegment(activeEditingSegment.id, e)
                          }
                          className="hidden"
                        />
                        <button
                          type="button"
                          data-testid="scene-direct-upload-btn"
                          onClick={() => sceneDirectUploadRef.current?.click()}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-md bg-slate-900 dark:bg-rose-600 text-white hover:opacity-90 cursor-pointer whitespace-nowrap"
                        >
                          <Upload className="w-3 h-3" />
                          <span>Upload Foto / Video</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setInspectorTab('media')}
                          className="px-2.5 py-1.5 text-[11px] font-semibold rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                        >
                          Upload Per Adegan
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="seg-narration" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Narasi Voiceover ({activeEditingSegment.label})
                      </label>
                      {project.segments.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeSegment(activeEditingSegment.id)}
                          aria-label={`Hapus adegan ${activeEditingSegment.label}`}
                          className="text-xs text-slate-500 hover:text-rose-600 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Hapus</span>
                        </button>
                      )}
                    </div>
                    <textarea
                      id="seg-narration"
                      name="segNarration"
                      rows={3}
                      value={activeEditingSegment.narration}
                      onChange={(e) =>
                        updateSegment(activeEditingSegment.id, { narration: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500"
                    />

                    <div>
                      <label htmlFor="seg-caption" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Subtitle Layar Otomatis
                      </label>
                      <input
                        id="seg-caption"
                        name="segCaption"
                        type="text"
                        value={activeEditingSegment.caption}
                        onChange={(e) =>
                          updateSegment(activeEditingSegment.id, { caption: e.target.value })
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label htmlFor="seg-source" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Kredit Sumber Berita
                        </label>
                        <input
                          id="seg-source"
                          name="segSource"
                          type="text"
                          value={activeEditingSegment.sourceName}
                          onChange={(e) =>
                            updateSegment(activeEditingSegment.id, { sourceName: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label htmlFor="seg-stat" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Sorotan Data / Angka
                        </label>
                        <input
                          id="seg-stat"
                          name="segStat"
                          type="text"
                          value={activeEditingSegment.keyStat || ''}
                          placeholder="Misal: TARGET 2 GW"
                          onChange={(e) =>
                            updateSegment(activeEditingSegment.id, { keyStat: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="seg-lowerthird" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Judul Pita Bawah (Lower-Third)
                      </label>
                      <input
                        id="seg-lowerthird"
                        name="segLowerThird"
                        type="text"
                        value={activeEditingSegment.lowerThird}
                        onChange={(e) =>
                          updateSegment(activeEditingSegment.id, { lowerThird: e.target.value })
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div>
                        <label htmlFor="seg-dur" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                          Durasi (detik)
                        </label>
                        <input
                          id="seg-dur"
                          name="segDuration"
                          type="number"
                          min={3}
                          max={120}
                          step={0.5}
                          value={(activeEditingSegment.durationFrames / FPS).toFixed(1)}
                          onChange={(e) => {
                            const sec = Math.max(3, Math.min(120, Number(e.target.value) || 5));
                            updateSegment(activeEditingSegment.id, {
                              durationFrames: Math.round(sec * FPS),
                            });
                          }}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
                        />
                      </div>

                      <div>
                        <label htmlFor="seg-cam" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                          Gerak Kamera
                        </label>
                        <select
                          id="seg-cam"
                          name="segCamera"
                          value={activeEditingSegment.cameraPreset}
                          onChange={(e) =>
                            updateSegment(activeEditingSegment.id, {
                              cameraPreset: e.target.value as CameraPreset,
                            })
                          }
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                        >
                          <option value="closeup">Zoom Dekat</option>
                          <option value="medium">Stabil</option>
                          <option value="wide">Layar Luas</option>
                          <option value="dynamic">Dinamis 3D</option>
                        </select>
                      </div>

                      <div>
                        <label htmlFor="seg-trans" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                          Transisi Pro
                        </label>
                        <select
                          id="seg-trans"
                          name="segTransition"
                          value={activeEditingSegment.transitionIn || 'zoom-punch'}
                          onChange={(e) =>
                            updateSegment(activeEditingSegment.id, {
                              transitionIn: e.target.value as SceneTransitionType,
                            })
                          }
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                        >
                          <option value="zoom-punch">Zoom Punch</option>
                          <option value="whip-pan">Whip Pan</option>
                          <option value="flash-cut">Flash Cut</option>
                          <option value="film-wipe">Film Wipe</option>
                          <option value="cross-dissolve">Dissolve</option>
                        </select>
                      </div>

                      <div>
                        <label htmlFor="seg-layout" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                          Tata Letak
                        </label>
                        <select
                          id="seg-layout"
                          name="segLayout"
                          value={
                            activeEditingSegment.visualLayout === 'pip-card'
                              ? 'fullscreen'
                              : activeEditingSegment.visualLayout
                          }
                          onChange={(e) =>
                            updateSegment(activeEditingSegment.id, {
                              visualLayout: e.target.value as VisualLayoutStyle,
                            })
                          }
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                        >
                          <option value="fullscreen">Layar Penuh</option>
                          <option value="split-source">Split Sumber</option>
                          <option value="data-focus">Fokus Data</option>
                        </select>
                      </div>
                    </div>

                    {activeEditingSegment.brollCuts && activeEditingSegment.brollCuts.length > 1 && (
                      <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 px-3 py-2 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2">
                        <span>
                          Auto-Cut Editor Pro: <strong>{activeEditingSegment.brollCuts.length} klip B-roll unik</strong> berganti otomatis tanpa pengulangan.
                        </span>
                        <span className="font-mono text-[10px] shrink-0">~7d/klip</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}

          {/* === TAB 2: MULTI-SOURCE FOOTAGE CLIPS & NATURAL NARRATOR VOICEOVER === */}
          {inspectorTab === 'media' && (
            <>
              {/* Manual Per-Scene Video & Photo Upload Manager */}
              <div
                data-testid="per-scene-upload-panel"
                className="space-y-2.5 pb-4 border-b border-slate-200 dark:border-slate-800"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Upload Manual Foto / Video Per Adegan
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Unggah foto (.jpg, .png, .webp) atau video (.mp4, .webm, .mov) langsung ke tiap adegan, atau seret file ke baris adegan.
                    </p>
                  </div>
                  <div className="shrink-0">
                    <input
                      ref={batchUploadRef}
                      data-testid="batch-upload-segments-input"
                      type="file"
                      multiple
                      accept="image/*,video/mp4,video/webm,video/quicktime,video/*"
                      onChange={(e) => handleUploadForSpecificSegment(project.segments[0]?.id || null, e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      data-testid="batch-upload-segments-btn"
                      onClick={() => batchUploadRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 dark:bg-rose-600 text-white hover:opacity-90 cursor-pointer whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Banyak</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 max-h-[280px] overflow-y-auto pr-0.5">
                  {project.segments.map((seg, i) => {
                    const isSelected = seg.id === activeEditingSegment?.id;
                    const isDragTarget = dragOverSegmentId === seg.id;
                    const isVideo = seg.clipType === 'video';
                    return (
                      <div
                        key={seg.id}
                        data-testid={`per-scene-upload-row-${i}`}
                        onClick={() => {
                          setSelectedSegmentId(seg.id);
                          const start = project.segments
                            .slice(0, i)
                            .reduce((acc, s) => acc + s.durationFrames, 0);
                          onSeekFrame(start);
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragOverSegmentId(seg.id);
                        }}
                        onDragLeave={() => setDragOverSegmentId(null)}
                        onDrop={(e) => handleSegmentFileDrop(seg.id, e)}
                        className={`flex items-center gap-2.5 p-2 rounded-lg border transition-colors cursor-pointer ${
                          isDragTarget
                            ? 'border-rose-500 border-dashed bg-rose-50/70 dark:bg-rose-950/30'
                            : isSelected
                              ? 'border-rose-500/70 bg-rose-50/40 dark:bg-rose-950/20'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="w-14 h-9 rounded overflow-hidden bg-slate-900 shrink-0 relative flex items-center justify-center">
                          {isVideo && !seg.clipPosterUrl && seg.clipUrl ? (
                            <video
                              src={seg.clipUrl}
                              muted
                              playsInline
                              className="w-full h-full object-cover"
                            />
                          ) : seg.clipPosterUrl || seg.clipUrl ? (
                            <img
                              src={seg.clipPosterUrl || seg.clipUrl}
                              alt={seg.label}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
                          )}
                          <span className="absolute bottom-0.5 left-0.5 px-1 rounded text-[8px] font-mono font-bold bg-black/75 text-white">
                            {isVideo ? 'VID' : 'IMG'}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {i + 1}. {seg.label}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            {seg.clipCredit}
                          </div>
                        </div>
                        <label
                          data-testid={`upload-segment-btn-${i}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Upload className="w-3 h-3" />
                          <span>Upload</span>
                          <input
                            data-testid={`upload-segment-input-${i}`}
                            type="file"
                            accept="image/*,video/mp4,video/webm,video/quicktime,video/*"
                            onChange={(e) => handleUploadForSpecificSegment(seg.id, e)}
                            className="hidden"
                          />
                        </label>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Multi-Source Video Search & Local Upload */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Foto Real AI Dokumenter HD (Gemini Photo Director)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Foto Jurnalistik Realistis · Adegan Aktif:{' '}
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{activeEditingSegment?.label}</span>
                    </p>
                  </div>
                  <div>
                    <input
                      id="upload-local-clip"
                      name="uploadLocalClip"
                      ref={fileUploadRef}
                      type="file"
                      accept="image/*,video/mp4,video/webm,video/quicktime,video/*"
                      onChange={handleUploadLocalClip}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileUploadRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Unggah Media</span>
                    </button>
                  </div>
                </div>

                <form onSubmit={handleSearchClips} className="flex items-center gap-2">
                  <input
                    id="clip-search-query"
                    name="clipSearchQuery"
                    aria-label="Deskripsi tema foto real AI yang ingin dibuat"
                    type="text"
                    value={clipSearchQuery}
                    onChange={(e) => setClipSearchQuery(e.target.value)}
                    placeholder="Tulis tema foto (misal: berita sport badminton, cerita horor rumah angker, emas)..."
                    className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                  <button
                    type="submit"
                    data-testid="generate-ai-visual-btn"
                    disabled={busyAction === 'media-search'}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-slate-900 dark:bg-rose-600 hover:bg-slate-800 dark:hover:bg-rose-700 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{busyAction === 'media-search' ? 'Memilih Foto AI...' : 'Generate Foto Real AI'}</span>
                  </button>
                </form>

                {/* Quick 1-Click Genre Background Loaders (Sport & Horror) */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="load-sport-backgrounds-btn"
                    onClick={() => {
                      const sportPhotos = selectPhotorealisticAiPhotos({
                        query: 'berita sport sepak bola badminton basket stadion arena',
                        category: 'Olahraga / Sport',
                        language: project.language,
                        count: 4,
                      });
                      if (!sportPhotos.length) return;
                      onUpdateProject((prev) => ({
                        ...prev,
                        mediaPool: [
                          ...sportPhotos,
                          ...prev.mediaPool.filter(
                            (m) => !sportPhotos.some((p) => p.url === m.url),
                          ),
                        ].slice(0, 28),
                        segments: prev.segments.map((s, idx) => {
                          const pick = sportPhotos[idx % sportPhotos.length];
                          return {
                            ...s,
                            clipType: 'image',
                            clipUrl: pick.url,
                            clipPosterUrl: pick.posterUrl,
                            clipCredit: pick.credit,
                            brollCuts: undefined,
                          };
                        }),
                        updatedAt: new Date().toISOString(),
                      }));
                      onToast(
                        `${sportPhotos.length} background Berita Sport HD berhasil dipasang ke semua adegan.`,
                        'success',
                      );
                    }}
                    className="px-2.5 py-1 rounded-md text-[11px] font-semibold border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 cursor-pointer whitespace-nowrap"
                  >
                    Pasang Background Sport (4 HD)
                  </button>
                  <button
                    type="button"
                    data-testid="load-horror-backgrounds-btn"
                    onClick={() => {
                      const horrorPhotos = selectPhotorealisticAiPhotos({
                        query: 'cerita horor rumah angker lorong gelap hutan mistis hantu',
                        category: 'Horor & Misteri',
                        language: project.language,
                        count: 3,
                      });
                      if (!horrorPhotos.length) return;
                      onUpdateProject((prev) => ({
                        ...prev,
                        mediaPool: [
                          ...horrorPhotos,
                          ...prev.mediaPool.filter(
                            (m) => !horrorPhotos.some((p) => p.url === m.url),
                          ),
                        ].slice(0, 28),
                        segments: prev.segments.map((s, idx) => {
                          const pick = horrorPhotos[idx % horrorPhotos.length];
                          return {
                            ...s,
                            clipType: 'image',
                            clipUrl: pick.url,
                            clipPosterUrl: pick.posterUrl,
                            clipCredit: pick.credit,
                            brollCuts: undefined,
                          };
                        }),
                        updatedAt: new Date().toISOString(),
                      }));
                      onToast(
                        `${horrorPhotos.length} background Cerita Horor & Misteri HD berhasil dipasang ke semua adegan.`,
                        'success',
                      );
                    }}
                    className="px-2.5 py-1 rounded-md text-[11px] font-semibold border border-violet-300 dark:border-violet-800 bg-violet-50/70 dark:bg-violet-950/30 text-violet-800 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/40 cursor-pointer whitespace-nowrap"
                  >
                    Pasang Background Horor (3 HD)
                  </button>
                </div>

                {/* 100% Photorealistic Real AI Documentary Photo Pool Grid */}
                <div className="grid grid-cols-2 gap-2.5" data-testid="ai-visual-pool-grid">
                  {project.mediaPool
                    .filter(
                      (clip) =>
                        (clip.type === 'image' || clip.type === 'video') &&
                        Boolean(clip.url) &&
                        !clip.url.startsWith('data:image/svg'),
                    )
                    .map((clip) => {
                      const isPrimary = activeEditingSegment?.clipUrl === clip.url;
                      const isVideo = clip.type === 'video';
                      return (
                        <div
                          key={clip.id}
                          data-testid={`video-clip-card-${clip.id}`}
                          className={`rounded-xl border overflow-hidden transition-colors ${
                            isPrimary
                              ? 'border-rose-600 bg-rose-50/40 dark:bg-rose-950/20'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60'
                          }`}
                        >
                          <div className="relative aspect-video bg-slate-900 overflow-hidden">
                            {isVideo && !clip.posterUrl && clip.url ? (
                              <video
                                src={clip.url}
                                muted
                                playsInline
                                className="w-full h-full object-cover"
                              />
                            ) : clip.posterUrl || clip.url ? (
                              <img
                                src={clip.posterUrl || clip.url}
                                alt={clip.title}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-slate-500">
                                <Film className="w-6 h-6" />
                              </div>
                            )}
                            <span
                              className={`absolute top-1.5 left-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold text-white ${
                                isVideo
                                  ? 'bg-slate-900/85'
                                  : clip.queryTag === 'manual-upload'
                                    ? 'bg-emerald-700/90'
                                    : 'bg-rose-600/90'
                              }`}
                            >
                              {isVideo ? (
                                <Video className="w-2.5 h-2.5 text-rose-400" />
                              ) : clip.queryTag === 'manual-upload' ? (
                                <Upload className="w-2.5 h-2.5 text-emerald-200" />
                              ) : (
                                <Sparkles className="w-2.5 h-2.5 text-amber-300" />
                              )}
                              <span>
                                {isVideo
                                  ? 'VIDEO'
                                  : clip.queryTag === 'manual-upload'
                                    ? 'FOTO UPLOAD'
                                    : 'FOTO REAL AI'}
                              </span>
                            </span>
                          </div>
                          <div className="p-2 space-y-1.5">
                            <div className="text-[11px] font-semibold text-slate-900 dark:text-white truncate">
                              {clip.title}
                            </div>
                            <div className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400 truncate">
                              {clip.license || '100% AI Generated · Bebas Hak Cipta'}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              {clip.credit}
                            </div>
                            <div className="flex items-center gap-1.5 pt-0.5">
                              <button
                                type="button"
                                onClick={() => handleAssignClipToSegment(clip)}
                                className="flex-1 py-1 px-2 text-[10px] font-semibold rounded bg-slate-900 dark:bg-rose-600 text-white hover:opacity-90 cursor-pointer"
                              >
                                {isPrimary ? 'Terpasang' : 'Pakai di Adegan'}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* Natural Documentary Voiceover (Bilingual ID & EN — Synced Word-for-Word with Video Text) */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Sulih Suara AI Dwibahasa (ID & EN)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {narrator.name} ({narrator.voiceName}) · Bahasa Aktif:{' '}
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {project.language === 'en' ? 'English (Global)' : 'Bahasa Indonesia'}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="generate-voiceover-btn"
                    onClick={() => void handleGenerateVoiceover()}
                    disabled={busyAction === 'tts' || busyAction === 'tts-dual'}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    <span>
                      {busyAction === 'tts'
                        ? 'Menyinkronkan...'
                        : project.language === 'en'
                          ? 'Buat Voiceover EN'
                          : 'Buat Voiceover ID'}
                    </span>
                  </button>
                </div>

                {/* Quick 2-Language Voiceover Switcher & Dual ID+EN Generator */}
                <div className="grid grid-cols-2 gap-2">
                  {SUPPORTED_LANGUAGES.map((lang) => {
                    const isActive = project.language === lang.code;
                    const hasAudio = isActive
                      ? Boolean(project.voiceAudioUrl)
                      : Boolean(project.editions?.[lang.code]?.voiceAudioUrl);
                    return (
                      <button
                        key={lang.code}
                        type="button"
                        disabled={busyAction === 'translate' || busyAction === 'tts-dual'}
                        onClick={() => void handleTranslate(lang.code)}
                        className={`p-2 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-50 ${
                          isActive
                            ? 'border-rose-600 bg-rose-50/70 dark:bg-rose-950/30'
                            : 'border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-slate-900 dark:text-white">
                            {lang.shortLabel} · {lang.name}
                          </span>
                          <span
                            className={`text-[10px] font-mono ${
                              hasAudio
                                ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                                : 'text-slate-400'
                            }`}
                          >
                            {hasAudio ? 'Audio Siap' : 'Teks'}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {lang.audienceLabel}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  data-testid="generate-dual-voiceover-btn"
                  onClick={() => void handleGenerateBilingualVoiceovers()}
                  disabled={busyAction === 'tts' || busyAction === 'tts-dual' || busyAction === 'translate'}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Globe className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                  <span>
                    {busyAction === 'tts-dual'
                      ? 'Menyintesis Voiceover Indonesia & English...'
                      : 'Buat Voiceover Dual Bahasa Sekaligus (ID + EN Global)'}
                  </span>
                </button>

                <label htmlFor="sync-captions-voice" className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    id="sync-captions-voice"
                    name="syncCaptionsWithVoice"
                    type="checkbox"
                    checked={project.syncCaptionsWithVoice ?? true}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        syncCaptionsWithVoice: e.target.checked,
                      }))
                    }
                    className="rounded accent-rose-600 mt-0.5"
                  />
                  <span>
                    Sinkronkan otomatis teks subtitle & durasi tiap adegan dengan hasil voiceover
                  </span>
                </label>

                <div className="grid grid-cols-2 gap-2">
                  {VOICE_NARRATOR_PROFILES.map((profile) => {
                    const selected = profile.id === narrator.id;
                    return (
                      <button
                        key={profile.id}
                        type="button"
                        onClick={() => handleSelectNarrator(profile)}
                        className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          selected
                            ? 'border-rose-600 bg-rose-50/70 dark:bg-rose-950/30'
                            : 'border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600'
                        }`}
                      >
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {profile.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {profile.role}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-1">
                          Profil: {profile.voiceName} · ID/EN
                        </div>
                      </button>
                    );
                  })}
                </div>

                {project.voiceAudioUrl ? (
                  <div
                    data-testid="voiceover-sync-card"
                    className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      <span>
                        [{project.language.toUpperCase()}]{' '}
                        {project.voiceSynced
                          ? 'Tersinkronisasi dengan Teks & Video'
                          : 'Audio sulih suara siap diputar'}
                      </span>
                      {project.voiceTotalDurationSec ? (
                        <span className="font-mono text-[11px] tabular-nums">
                          {project.voiceTotalDurationSec.toFixed(1)}d
                        </span>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      data-testid="play-synced-video-btn"
                      onClick={() => {
                        if (audioPreviewRef.current && !audioPreviewRef.current.paused) {
                          audioPreviewRef.current.pause();
                        }
                        if (!isPlaying && frame >= totalFrames - 2) {
                          onSeekFrame(0);
                        }
                        onTogglePlay();
                      }}
                      className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
                    >
                      {isPlaying ? (
                        <>
                          <Square className="w-3.5 h-3.5 fill-current" />
                          <span>Jeda Video + Voiceover</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Putar Video + Voiceover Sinkron</span>
                        </>
                      )}
                    </button>
                    <audio
                      ref={audioPreviewRef}
                      controls
                      preload="auto"
                      src={project.voiceAudioUrl}
                      onPlay={(ev) => {
                        // Lock audio preview directly to master video stage clock so audio & video never play out of sync
                        const el = ev.currentTarget;
                        const targetFrame = Math.min(
                          Math.max(0, totalFrames - 1),
                          Math.round(el.currentTime * FPS),
                        );
                        el.pause();
                        if (!isPlaying) {
                          onSeekFrame(targetFrame);
                          window.setTimeout(() => onTogglePlay(), 20);
                        }
                      }}
                      className="w-full h-9"
                    />
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Pilih Bahasa Indonesia (ID) atau English (EN), lalu klik Buat Voiceover untuk menyintesis suara natural yang otomatis selaras dengan teks subtitle dan perpindahan klip.
                  </p>
                )}
              </div>

              {/* Non-Copyright Broadcast News Background Music */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Music className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                      <span>Musik Latar Berita (Non-Copyright)</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Otomatis aktif di setiap berita · Aman monetisasi YouTube/TikTok/Reels
                    </p>
                  </div>
                  <label htmlFor="bgm-enabled" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer shrink-0">
                    <input
                      id="bgm-enabled"
                      name="bgmEnabled"
                      type="checkbox"
                      checked={project.bgmEnabled ?? true}
                      onChange={(e) => {
                        if (!e.target.checked) {
                          bgmAuditionRef.current?.stop();
                          setPreviewingBgmId(null);
                        }
                        onUpdateProject((prev) => ({ ...prev, bgmEnabled: e.target.checked }));
                      }}
                      className="rounded accent-rose-600"
                    />
                    <span>Aktif</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {NEWS_BGM_PRESETS.map((track) => {
                    const selected = (project.bgmTrackId || 'breaking-pulse') === track.id;
                    const auditioning = previewingBgmId === track.id;
                    return (
                      <div
                        key={track.id}
                        className={`p-2.5 rounded-xl border transition-colors ${
                          selected
                            ? 'border-sky-600 bg-sky-50/70 dark:bg-sky-950/30'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateProject((prev) => ({
                                ...prev,
                                bgmEnabled: true,
                                bgmTrackId: track.id,
                              }))
                            }
                            className="text-left min-w-0 flex-1 cursor-pointer"
                          >
                            <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {track.name}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              {track.mood} · {track.bpm} BPM
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleAuditionBgm(track.id)}
                            aria-label={auditioning ? `Hentikan pratinjau ${track.name}` : `Dengarkan ${track.name}`}
                            className={`p-1.5 rounded-lg border cursor-pointer shrink-0 transition-colors ${
                              auditioning
                                ? 'bg-rose-600 border-rose-600 text-white'
                                : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                            }`}
                          >
                            {auditioning ? (
                              <Square className="w-3 h-3" />
                            ) : (
                              <Play className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                        <div className="mt-1.5 text-[10px] font-mono text-emerald-700 dark:text-emerald-400">
                          {track.licenseBadge}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-2 pt-1">
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <label htmlFor="bgm-volume" className="font-semibold text-slate-700 dark:text-slate-300">
                        Volume Musik Latar
                      </label>
                      <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        {Math.round((project.bgmVolume ?? 0.28) * 100)}%
                      </span>
                    </div>
                    <input
                      id="bgm-volume"
                      name="bgmVolume"
                      type="range"
                      min={5}
                      max={80}
                      value={Math.round((project.bgmVolume ?? 0.28) * 100)}
                      onChange={(e) => {
                        const vol = Number(e.target.value) / 100;
                        bgmAuditionRef.current?.update({ volume: vol });
                        onUpdateProject((prev) => ({ ...prev, bgmVolume: vol }));
                      }}
                      className="w-full accent-sky-600 cursor-pointer"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="bgm-auto-duck" className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                      <input
                        id="bgm-auto-duck"
                        name="bgmAutoDuck"
                        type="checkbox"
                        checked={project.bgmAutoDuck ?? true}
                        onChange={(e) =>
                          onUpdateProject((prev) => ({ ...prev, bgmAutoDuck: e.target.checked }))
                        }
                        className="rounded accent-sky-600"
                      />
                      <span>Auto-ducking (pelankan musik saat narator bicara)</span>
                    </label>

                    <div>
                      <input
                        id="upload-custom-bgm"
                        name="uploadCustomBgm"
                        ref={bgmUploadRef}
                        type="file"
                        accept="audio/*"
                        onChange={handleUploadCustomBgm}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => bgmUploadRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Upload className="w-3 h-3" />
                        <span>Audio Sendiri</span>
                      </button>
                    </div>
                  </div>

                  {project.bgmTrackId === 'custom' && project.bgmCustomName && (
                    <div className="text-[11px] text-sky-700 dark:text-sky-400 font-medium">
                      Musik kustom aktif: {project.bgmCustomName}
                    </div>
                  )}
                </div>
              </div>

              {/* Teks & Branding Gaya Referensi Editorial (Putih + Kuning Tengah, Tagar Kanan Atas, Tanda Tangan & Tanggal Produksi) */}
              <div
                data-testid="editorial-reference-config-card"
                className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Teks &amp; Branding Gaya Referensi
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Teks besar 2 baris Putih + Kuning di tengah layar, tagar sudut kanan atas, tanda tangan &amp; stempel produksi
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="editorial-hashtag-prefix"
                      className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
                    >
                      Tagar Putih (Kanan Atas)
                    </label>
                    <input
                      id="editorial-hashtag-prefix"
                      type="text"
                      value={project.editorialHashtagPrefix ?? DEFAULT_EDITORIAL_HASHTAG_PREFIX}
                      onChange={(e) =>
                        onUpdateProject((prev) => ({
                          ...prev,
                          editorialHashtagPrefix: e.target.value,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="editorial-hashtag-accent"
                      className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
                    >
                      Tagar Aksen Merah
                    </label>
                    <input
                      id="editorial-hashtag-accent"
                      type="text"
                      value={project.editorialHashtagAccent ?? DEFAULT_EDITORIAL_HASHTAG_ACCENT}
                      onChange={(e) =>
                        onUpdateProject((prev) => ({
                          ...prev,
                          editorialHashtagAccent: e.target.value,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="editorial-channel-label"
                      className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
                    >
                      Label Channel di Bawah Teks Utama
                    </label>
                    <input
                      id="editorial-channel-label"
                      type="text"
                      value={project.editorialChannelLabel ?? DEFAULT_EDITORIAL_CHANNEL_LABEL}
                      onChange={(e) =>
                        onUpdateProject((prev) => ({
                          ...prev,
                          editorialChannelLabel: e.target.value,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="editorial-signature"
                      className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
                    >
                      Tanda Tangan (Kiri Bawah)
                    </label>
                    <input
                      id="editorial-signature"
                      type="text"
                      value={project.editorialSignature ?? DEFAULT_EDITORIAL_SIGNATURE}
                      onChange={(e) =>
                        onUpdateProject((prev) => ({
                          ...prev,
                          editorialSignature: e.target.value,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="editorial-production-date"
                      className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
                    >
                      Tanggal Produksi (Kanan Bawah)
                    </label>
                    <input
                      id="editorial-production-date"
                      type="text"
                      value={project.editorialProductionDate || formatProductionDateStamp()}
                      onChange={(e) =>
                        onUpdateProject((prev) => ({
                          ...prev,
                          editorialProductionDate: e.target.value,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Animated End-of-Video Logo Outro (Every Video — Ruang Kisah Kita Neon Pulse Reveal) */}
              <div
                data-testid="outro-logo-config-card"
                className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-emerald-500" />
                      <span>Animasi Logo Akhir Video (Outro)</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Tampil otomatis di setiap akhir video dengan efek pulse, gelombang EKG & kilau cahaya
                    </p>
                  </div>
                  <label htmlFor="outro-enabled" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer shrink-0">
                    <input
                      id="outro-enabled"
                      name="outroEnabled"
                      type="checkbox"
                      checked={outroEnabled}
                      onChange={(e) =>
                        onUpdateProject((prev) => ({ ...prev, outroEnabled: e.target.checked }))
                      }
                      className="rounded accent-emerald-600"
                    />
                    <span>Aktif</span>
                  </label>
                </div>

                <div className="flex items-center gap-3 p-3 rounded-xl bg-black border border-emerald-500/40">
                  <div className="w-20 h-20 rounded-lg bg-black border border-emerald-500/30 flex items-center justify-center shrink-0 overflow-hidden">
                    <img
                      src={outroLogoUrl}
                      alt="Logo Outro Akhir Video"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        data-testid="preview-outro-btn"
                        onClick={handlePreviewOutro}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-emerald-500 text-black hover:bg-emerald-400 cursor-pointer transition-colors"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Pratinjau Outro</span>
                      </button>

                      <input
                        id="upload-outro-logo"
                        name="uploadOutroLogo"
                        ref={outroLogoUploadRef}
                        type="file"
                        accept="image/*"
                        onChange={handleUploadOutroLogo}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => outroLogoUploadRef.current?.click()}
                        className="text-[11px] font-medium text-emerald-400 hover:underline cursor-pointer"
                      >
                        Ganti Logo Outro
                      </button>
                      {outroLogoUrl !== DEFAULT_OUTRO_LOGO_URL && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              outroLogoUrl: DEFAULT_OUTRO_LOGO_URL,
                              outroEnabled: true,
                            }))
                          }
                          className="text-[11px] font-medium text-slate-400 hover:text-white cursor-pointer"
                        >
                          Reset Default
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <label htmlFor="outro-duration-slider" className="text-[11px] text-slate-300 shrink-0">
                        Durasi: <strong className="font-mono text-emerald-400">{outroDurationSec.toFixed(1)}d</strong>
                      </label>
                      <input
                        id="outro-duration-slider"
                        type="range"
                        min={3}
                        max={8}
                        step={0.5}
                        value={outroDurationSec}
                        onChange={(e) =>
                          onUpdateProject((prev) => ({
                            ...prev,
                            outroDurationSec: Number(e.target.value),
                          }))
                        }
                        className="flex-1 accent-emerald-500 cursor-pointer"
                      />
                    </div>

                    <input
                      id="outro-tagline-input"
                      type="text"
                      aria-label="Teks ajakan di bawah logo outro"
                      value={outroTagline}
                      onChange={(e) =>
                        onUpdateProject((prev) => ({ ...prev, outroTagline: e.target.value }))
                      }
                      className="w-full rounded-md bg-slate-950 border border-slate-800 px-2 py-1 text-[11px] text-emerald-200 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>

              {/* Brand Logo Watermark (Default: Ruang Kisah Kita on Every Video) */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Logo Video (Watermark)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Otomatis terpasang di pratinjau & hasil ekspor setiap video
                    </p>
                  </div>
                  <label htmlFor="show-brand-logo" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer shrink-0">
                    <input
                      id="show-brand-logo"
                      name="showBrandLogo"
                      type="checkbox"
                      checked={project.showBrandLogo ?? true}
                      onChange={(e) =>
                        onUpdateProject((prev) => ({ ...prev, showBrandLogo: e.target.checked }))
                      }
                      className="rounded accent-rose-600"
                    />
                    <span>Tampilkan</span>
                  </label>
                </div>

                <div className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="h-12 px-3 rounded-lg bg-slate-900 border border-white/10 flex items-center justify-center shrink-0">
                    <img
                      src={project.brandLogoUrl || DEFAULT_BRAND_LOGO_URL}
                      alt="Pratinjau Logo Video"
                      className="h-9 w-auto max-w-[110px] object-contain"
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'top-right', label: 'Kanan Atas' },
                          { id: 'top-left', label: 'Kiri Atas' },
                          { id: 'bottom-right', label: 'Kanan Bawah' },
                        ] as { id: BrandLogoPosition; label: string }[]
                      ).map((pos) => (
                        <button
                          key={pos.id}
                          type="button"
                          onClick={() =>
                            onUpdateProject((prev) => ({ ...prev, brandLogoPosition: pos.id }))
                          }
                          className={`px-2 py-1 rounded text-[10px] font-semibold cursor-pointer transition-colors ${
                            (project.brandLogoPosition || 'top-right') === pos.id
                              ? 'bg-rose-600 text-white'
                              : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                          }`}
                        >
                          {pos.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        id="upload-brand-logo"
                        name="uploadBrandLogo"
                        ref={logoUploadRef}
                        type="file"
                        accept="image/*"
                        onChange={handleUploadBrandLogo}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => logoUploadRef.current?.click()}
                        className="text-[11px] font-medium text-sky-400 hover:underline cursor-pointer"
                      >
                        Ganti Logo
                      </button>
                      {project.brandLogoUrl !== DEFAULT_BRAND_LOGO_URL && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              brandLogoUrl: DEFAULT_BRAND_LOGO_URL,
                              showBrandLogo: true,
                            }))
                          }
                          className="text-[11px] font-medium text-slate-400 hover:text-white cursor-pointer"
                        >
                          Reset Default
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Visual Theme & 3D Montage Motion */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
                <div>
                  <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                    Warna Aksen Grafis Berita
                  </span>
                  <div className="flex items-center gap-2">
                    {ACCENT_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        aria-label={`Warna aksen ${sw.label}`}
                        title={sw.label}
                        onClick={() =>
                          onUpdateProject((prev) => ({ ...prev, suitColor: sw.hex }))
                        }
                        className={`w-7 h-7 rounded-full border-2 cursor-pointer transition-transform ${
                          project.suitColor === sw.hex
                            ? 'border-slate-900 dark:border-white scale-110'
                            : 'border-slate-300 dark:border-slate-700'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                    Latar Atmosfer Montase 3D
                  </span>
                  <div className="flex items-center gap-2">
                    {STUDIO_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        aria-label={`Latar montase ${sw.label}`}
                        title={sw.label}
                        onClick={() =>
                          onUpdateProject((prev) => ({ ...prev, studioColor: sw.hex }))
                        }
                        className={`w-7 h-7 rounded-full border-2 cursor-pointer transition-transform ${
                          project.studioColor === sw.hex
                            ? 'border-rose-500 scale-110'
                            : 'border-slate-300 dark:border-slate-700'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <label htmlFor="motion-intensity" className="font-semibold text-slate-700 dark:text-slate-300">
                      Intensitas Ken Burns & Paralaks 3D
                    </label>
                    <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {project.gestureIntensity}%
                    </span>
                  </div>
                  <input
                    id="motion-intensity"
                    name="motionIntensity"
                    type="range"
                    min={20}
                    max={100}
                    value={project.gestureIntensity}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        gestureIntensity: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-rose-600 cursor-pointer"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <label htmlFor="show-captions" className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      id="show-captions"
                      name="showCaptions"
                      type="checkbox"
                      checked={project.showCaptions}
                      onChange={(e) =>
                        onUpdateProject((prev) => ({ ...prev, showCaptions: e.target.checked }))
                      }
                      className="rounded accent-rose-600"
                    />
                    <span>Subtitle Otomatis</span>
                  </label>

                  <label htmlFor="show-lower-third" className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      id="show-lower-third"
                      name="showLowerThird"
                      type="checkbox"
                      checked={project.showLowerThird}
                      onChange={(e) =>
                        onUpdateProject((prev) => ({ ...prev, showLowerThird: e.target.checked }))
                      }
                      className="rounded accent-rose-600"
                    />
                    <span>Pita Berita Bawah</span>
                  </label>

                  <label htmlFor="show-source-badge" className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      id="show-source-badge"
                      name="showSourceBadge"
                      type="checkbox"
                      checked={project.showSourceBadge ?? true}
                      onChange={(e) =>
                        onUpdateProject((prev) => ({ ...prev, showSourceBadge: e.target.checked }))
                      }
                      className="rounded accent-rose-600"
                    />
                    <span>Kredit Sumber</span>
                  </label>
                </div>
              </div>
            </>
          )}

          {/* === TAB 3: AI CLICKBAIT VIDEO COVER / THUMBNAIL STUDIO === */}
          {inspectorTab === 'cover' && (
            <AiThumbnailStudio
              project={project}
              onUpdateProject={onUpdateProject}
              onToast={onToast}
            />
          )}

          {/* === TAB 4: BILINGUAL STUDIO (INDONESIA & ENGLISH GLOBAL) + VIRAL TITLES/TAGS === */}
          {inspectorTab === 'localize' && (
            <>
              <div className="space-y-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Mode 2 Bahasa: Indonesia & English (Audiens Global)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Siapkan satu berita dalam 2 versi lengkap — teks, subtitle, pita bawah, dan voiceover Bahasa Indonesia maupun Bahasa Inggris secara terpisah tanpa menimpa satu sama lain.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {SUPPORTED_LANGUAGES.map((lang) => {
                    const active = project.language === lang.code;
                    const edition = active ? null : project.editions?.[lang.code];
                    const hasText = active || Boolean(edition?.segments?.length);
                    const hasVoice = active
                      ? Boolean(project.voiceAudioUrl)
                      : Boolean(edition?.voiceAudioUrl);
                    return (
                      <div
                        key={lang.code}
                        data-testid={`bilingual-card-${lang.code}`}
                        className={`p-3 rounded-xl border space-y-2.5 transition-colors ${
                          active
                            ? 'border-rose-600 bg-rose-50/50 dark:bg-rose-950/25'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-xs font-bold text-slate-900 dark:text-white">
                              {lang.shortLabel} · {lang.nativeLabel}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {lang.audienceLabel}
                            </div>
                          </div>
                          {active && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">
                              AKTIF
                            </span>
                          )}
                        </div>

                        <div className="text-[11px] space-y-0.5 text-slate-600 dark:text-slate-400">
                          <div>
                            Skrip & Subtitle:{' '}
                            <span className={hasText ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : ''}>
                              {hasText ? 'Tersedia' : 'Belum diterjemahkan'}
                            </span>
                          </div>
                          <div>
                            Voiceover {lang.shortLabel}:{' '}
                            <span className={hasVoice ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : ''}>
                              {hasVoice ? 'Siap & Sinkron' : 'Belum dibuat'}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {!active && (
                            <button
                              type="button"
                              disabled={busyAction === 'translate'}
                              onClick={() => void handleTranslate(lang.code)}
                              className="flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 cursor-pointer disabled:opacity-50"
                            >
                              {hasText ? `Pakai Edisi ${lang.shortLabel}` : `Terjemahkan ke ${lang.shortLabel}`}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyAction === 'tts' || busyAction === 'tts-dual' || busyAction === 'translate'}
                            onClick={() => void handleGenerateVoiceover(lang.code)}
                            className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-white bg-rose-600 hover:bg-rose-700 cursor-pointer disabled:opacity-50"
                          >
                            <Mic className="w-3 h-3" />
                            <span>Voiceover {lang.shortLabel}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busyAction === 'tts-dual' || busyAction === 'tts' || busyAction === 'translate'}
                    onClick={() => void handleGenerateBilingualVoiceovers()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 dark:bg-rose-600 text-white hover:opacity-95 cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      {busyAction === 'tts-dual'
                        ? 'Menyintesis ID + EN...'
                        : 'Sinkronkan Voiceover ID + EN Sekaligus'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={busyAction === 'translate'}
                    onClick={() =>
                      void handleTranslate(project.language === 'id' ? 'en' : 'id', true)
                    }
                    className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer disabled:opacity-50"
                  >
                    Terjemahkan Ulang ke {project.language === 'id' ? 'English' : 'Indonesia'}
                  </button>
                </div>

                {busyAction === 'translate' && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                    Sedang menerjemahkan seluruh segmen video ke bahasa target...
                  </p>
                )}
              </div>

              {/* AI Title & Tag Generator */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Generator Judul & Tag Menarik AI
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Optimalkan jangkauan video berita di YouTube Shorts, TikTok, dan Reels.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleGenerateMetadata}
                    disabled={busyAction === 'metadata'}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-white bg-slate-900 dark:bg-rose-600 hover:bg-slate-800 dark:hover:bg-rose-700 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{busyAction === 'metadata' ? 'Membuat...' : 'Buat Judul & Tag'}</span>
                  </button>
                </div>

                {suggestedTitles.length > 0 && (
                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Pilihan Judul Rekomendasi (Klik untuk terapkan):
                    </span>
                    {suggestedTitles.map((item, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          onUpdateProject((prev) => ({ ...prev, title: item.headline }));
                          onToast('Judul video diperbarui.', 'success');
                        }}
                        className="w-full text-left p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-rose-500 transition-colors cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">
                          {item.headline}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Gaya: {item.hookStyle} · {item.estimatedCtrLabel}
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {socialCaptionDraft && (
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Deskripsi Unggahan Media Sosial
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {socialCaptionDraft}
                    </p>
                  </div>
                )}

                <div>
                  <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Tagar SEO Aktif ({project.tags.length})
                  </span>
                  <div className="text-xs font-mono text-rose-700 dark:text-rose-400 leading-relaxed bg-slate-50 dark:bg-slate-950 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                    {project.tags.map((t) => (t.startsWith('#') ? t : `#${t}`)).join('  ')}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
