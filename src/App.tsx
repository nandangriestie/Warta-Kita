import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  BarChart3,
  Bell,
  Calendar,
  Cloud,
  Film,
  LogIn,
  LogOut,
  Menu,
  Moon,
  ShieldCheck,
  Sun,
  TrendingUp,
  X,
} from 'lucide-react';
import { auth, googleProvider } from './firebase';
import type {
  AudienceComment,
  FactCheckReport,
  NewsProject,
  PushNotificationItem,
  ScheduledPost,
  SocialChannel,
  SocialPlatform,
  StudioNavTab,
  TrendingTopic,
} from './types';
import {
  DEFAULT_BRAND_LOGO_URL,
  INITIAL_COMMENTS,
  INITIAL_FACT_REPORTS,
  INITIAL_NOTIFICATIONS,
  INITIAL_PROJECT,
  INITIAL_SCHEDULED_POSTS,
  INITIAL_SOCIAL_CHANNELS,
  INITIAL_TRENDING_TOPICS,
} from './data/seedData';
import { FPS, getTotalFrames } from './utils/studioLogic';
import {
  DEFAULT_OUTRO_DURATION_SEC,
  DEFAULT_OUTRO_LOGO_URL,
  getTotalFramesWithOutro,
} from './utils/proEditorEngine';
import { NewsMusicPlayer } from './utils/newsMusicEngine';
import {
  createBroadcastVocalChain,
  type BroadcastVocalChain,
} from './utils/broadcastAudioChain';
import {
  createScheduleInCloud,
  deleteScheduleInCloud,
  loadScheduledPostsFromCloud,
  saveFactCheckToCloud,
  saveNotificationToCloud,
  saveProjectToCloud,
  updateScheduleStatusInCloud,
} from './services/firestoreSync';
import { StudioWorkspace } from './components/StudioWorkspace';
import { FactCheckView } from './components/FactCheckView';
import { CalendarSocialView } from './components/CalendarSocialView';
import { AnalyticsSentimentView } from './components/AnalyticsSentimentView';
import { TrendingNotifyView } from './components/TrendingNotifyView';
import { ErrorBoundary } from './components/ErrorBoundary';
import type { ThreeNewsStageHandle } from './components/ThreeNewsStage';

const NAV_ITEMS: { id: StudioNavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'studio', label: 'Studio Video', icon: Film },
  { id: 'factcheck', label: 'Cek Fakta & Hoaks', icon: ShieldCheck },
  { id: 'calendar', label: 'Kalender & Sosial', icon: Calendar },
  { id: 'analytics', label: 'Analitik & Sentimen', icon: BarChart3 },
  { id: 'trending', label: 'Topik Tren', icon: TrendingUp },
];

const STORAGE_KEYS = {
  theme: 'wartaklip_theme_v1',
  project: 'wartaklip_project_v3',
  schedules: 'wartaklip_schedules_v1',
  factReports: 'wartaklip_fact_reports_v1',
};

function loadSavedJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioNavTab>('studio');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Dark Mode state synced with <html class="dark">
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const saved = localStorage.getItem(STORAGE_KEYS.theme);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return false;
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(STORAGE_KEYS.theme, isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  // Firebase Auth state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  // Core studio & workspace data (hydrate brand logo, bilingual editions & non-copyright news BGM defaults)
  const [project, setProject] = useState<NewsProject>(() => {
    const saved = loadSavedJson<Partial<NewsProject>>(STORAGE_KEYS.project, INITIAL_PROJECT);
    const normalizedLang = saved.language === 'en' ? 'en' : 'id';
    return {
      ...INITIAL_PROJECT,
      ...saved,
      language: normalizedLang,
      editions: {
        ...(INITIAL_PROJECT.editions || {}),
        ...(saved.editions || {}),
      },
      showBrandLogo: saved.showBrandLogo ?? true,
      brandLogoUrl: saved.brandLogoUrl || DEFAULT_BRAND_LOGO_URL,
      brandLogoPosition: saved.brandLogoPosition || 'top-left',
      bgmEnabled: saved.bgmEnabled ?? true,
      bgmTrackId: saved.bgmTrackId || 'breaking-pulse',
      bgmVolume: typeof saved.bgmVolume === 'number' ? saved.bgmVolume : 0.28,
      bgmAutoDuck: saved.bgmAutoDuck ?? true,
      syncCaptionsWithVoice: saved.syncCaptionsWithVoice ?? true,
      formatMode: saved.formatMode === 'long' ? 'long' : 'short',
      targetDurationSec:
        typeof saved.targetDurationSec === 'number'
          ? saved.targetDurationSec
          : saved.formatMode === 'long'
            ? 600
            : 45,
      videoQuality: saved.videoQuality === 'hd720' ? 'hd720' : 'fhd1080',
      videoStylePreset:
        saved.videoStylePreset === 'news-broadcast'
          ? 'news-broadcast'
          : 'editorial-reference',
      editorialHashtagPrefix:
        saved.editorialHashtagPrefix ?? INITIAL_PROJECT.editorialHashtagPrefix,
      editorialHashtagAccent:
        saved.editorialHashtagAccent ?? INITIAL_PROJECT.editorialHashtagAccent,
      editorialChannelLabel:
        saved.editorialChannelLabel ?? INITIAL_PROJECT.editorialChannelLabel,
      editorialSignature:
        saved.editorialSignature ?? INITIAL_PROJECT.editorialSignature,
      editorialProductionDate:
        saved.editorialProductionDate ?? INITIAL_PROJECT.editorialProductionDate,
      outroEnabled: saved.outroEnabled ?? true,
      outroLogoUrl: saved.outroLogoUrl || DEFAULT_OUTRO_LOGO_URL,
      outroDurationSec:
        typeof saved.outroDurationSec === 'number'
          ? saved.outroDurationSec
          : DEFAULT_OUTRO_DURATION_SEC,
      outroTagline:
        saved.outroTagline ||
        'TERIMA KASIH SUDAH MENONTON · SUBSCRIBE RUANG KISAH KITA',
    };
  });
  const [factReports, setFactReports] = useState<FactCheckReport[]>(() =>
    loadSavedJson<FactCheckReport[]>(STORAGE_KEYS.factReports, INITIAL_FACT_REPORTS),
  );
  const [channels, setChannels] = useState<SocialChannel[]>(INITIAL_SOCIAL_CHANNELS);
  const [scheduledPosts, setScheduledPosts] = useState<ScheduledPost[]>(() =>
    loadSavedJson<ScheduledPost[]>(STORAGE_KEYS.schedules, INITIAL_SCHEDULED_POSTS),
  );
  const [comments, setComments] = useState<AudienceComment[]>(INITIAL_COMMENTS);
  const [trendingTopics, setTrendingTopics] = useState<TrendingTopic[]>(INITIAL_TRENDING_TOPICS);
  const [notifications, setNotifications] = useState<PushNotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [pushEnabled, setPushEnabled] = useState(false);

  // Remotion timeline playback state
  const [frame, setFrame] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const audioEnergyRef = useRef<number>(0);
  const playbackAudioRef = useRef<HTMLAudioElement | null>(null);
  const voiceAudioCtxRef = useRef<AudioContext | null>(null);
  const voiceChainRef = useRef<BroadcastVocalChain | null>(null);
  const connectedVoiceElsRef = useRef<WeakSet<HTMLAudioElement>>(new WeakSet());
  const bgmPlayerRef = useRef<NewsMusicPlayer | null>(null);
  const customBgmAudioRef = useRef<HTMLAudioElement | null>(null);
  const stageRef = useRef<ThreeNewsStageHandle | null>(null);

  const frameRef = useRef<number>(frame);
  frameRef.current = frame;

  // Toast feedback
  const [toast, setToast] = useState<{ id: number; message: string; tone: 'info' | 'success' | 'error' } | null>(null);
  const showToast = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = Date.now();
    setToast({ id, message, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr && curr.id === id ? null : curr));
    }, 4200);
  }, []);

  // Persist local draft state smoothly (omit large base64 WAV strings to stay under localStorage quota)
  useEffect(() => {
    try {
      const { voiceAudioUrl: _omitVoice, bgmCustomUrl: _omitBgm, editions, ...rest } = project;
      const cleanEditions = editions
        ? Object.fromEntries(
            Object.entries(editions).map(([langKey, ed]) => {
              if (!ed) return [langKey, ed];
              const { voiceAudioUrl: _edVoice, ...cleanEd } = ed;
              return [langKey, { ...cleanEd, voiceSynced: false }];
            }),
          )
        : undefined;
      localStorage.setItem(
        STORAGE_KEYS.project,
        JSON.stringify({ ...rest, editions: cleanEditions }),
      );
    } catch {
      // ignore quota errors
    }
  }, [project]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.schedules, JSON.stringify(scheduledPosts));
    } catch {
      // ignore
    }
  }, [scheduledPosts]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.factReports, JSON.stringify(factReports));
    } catch {
      // ignore
    }
  }, [factReports]);

  // Subscribe to Firebase Auth & hydrate user's Firestore schedules when verified
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;
    let active = true;
    loadScheduledPostsFromCloud()
      .then((cloudPosts) => {
        if (!active || cloudPosts.length === 0) return;
        setScheduledPosts((prev) => {
          const existingIds = new Set(cloudPosts.map((c) => c.id));
          return [...cloudPosts, ...prev.filter((p) => !existingIds.has(p.id))];
        });
      })
      .catch((err) => {
        console.error('Cloud load failed:', err);
      });
    return () => {
      active = false;
    };
  }, [authReady, user]);

  // Dispose Web Audio news music player on unmount
  useEffect(() => {
    return () => {
      bgmPlayerRef.current?.dispose();
      bgmPlayerRef.current = null;
      if (customBgmAudioRef.current) {
        customBgmAudioRef.current.pause();
        customBgmAudioRef.current = null;
      }
      if (playbackAudioRef.current) {
        playbackAudioRef.current.pause();
        playbackAudioRef.current = null;
      }
      voiceChainRef.current?.disconnect();
      voiceChainRef.current = null;
      if (voiceAudioCtxRef.current) {
        void voiceAudioCtxRef.current.close().catch(() => {});
        voiceAudioCtxRef.current = null;
      }
    };
  }, []);

  // Live update BGM volume/ducking/track while playing without restarting timeline
  useEffect(() => {
    if (!isPlaying || isMuted || !project.bgmEnabled) {
      bgmPlayerRef.current?.stop();
      if (customBgmAudioRef.current) customBgmAudioRef.current.pause();
      return;
    }

    const ducked = Boolean(project.voiceAudioUrl) && project.bgmAutoDuck;
    if (project.bgmTrackId === 'custom' && project.bgmCustomUrl) {
      bgmPlayerRef.current?.stop();
      if (!customBgmAudioRef.current || customBgmAudioRef.current.src !== project.bgmCustomUrl) {
        customBgmAudioRef.current?.pause();
        const aud = new Audio(project.bgmCustomUrl);
        aud.loop = true;
        customBgmAudioRef.current = aud;
      }
      customBgmAudioRef.current.volume = Math.max(
        0,
        Math.min(1, project.bgmVolume * (ducked ? 0.5 : 1)),
      );
      void customBgmAudioRef.current.play().catch(() => {});
    } else {
      if (customBgmAudioRef.current) customBgmAudioRef.current.pause();
      if (!bgmPlayerRef.current) {
        bgmPlayerRef.current = new NewsMusicPlayer();
      }
      const presetId =
        project.bgmTrackId === 'custom' ? 'breaking-pulse' : project.bgmTrackId;
      bgmPlayerRef.current.start({
        trackId: presetId,
        volume: project.bgmVolume,
        ducked,
      });
      bgmPlayerRef.current.update({
        trackId: presetId,
        volume: project.bgmVolume,
        ducked,
      });
    }
  }, [
    isPlaying,
    isMuted,
    project.bgmEnabled,
    project.bgmTrackId,
    project.bgmVolume,
    project.bgmAutoDuck,
    project.bgmCustomUrl,
    project.voiceAudioUrl,
  ]);

  // Eagerly preload voiceover audio whenever voiceAudioUrl changes so pressing Play has zero start lag
  useEffect(() => {
    const url = project.voiceAudioUrl;
    if (!url) {
      if (playbackAudioRef.current) {
        playbackAudioRef.current.pause();
        playbackAudioRef.current.src = '';
        playbackAudioRef.current = null;
      }
      return;
    }

    if (!playbackAudioRef.current || playbackAudioRef.current.src !== url) {
      playbackAudioRef.current?.pause();
      const audio = new Audio();
      audio.preload = 'auto';
      audio.src = url;
      audio.muted = isMuted;
      audio.load();
      playbackAudioRef.current = audio;
    }
  }, [project.voiceAudioUrl]);

  // Keep mute toggle synced live on active voiceover audio element
  useEffect(() => {
    if (playbackAudioRef.current) {
      playbackAudioRef.current.muted = isMuted;
    }
  }, [isMuted]);

  // Remotion Frame Clock Loop (30fps) — Master-locked to Voiceover Audio, then glides smoothly into Animated Logo Outro!
  const narrativeFrames = useMemo(() => getTotalFrames(project.segments), [project.segments]);
  const totalFrames = useMemo(
    () =>
      getTotalFramesWithOutro(
        project.segments,
        project.outroEnabled ?? true,
        project.outroDurationSec ?? DEFAULT_OUTRO_DURATION_SEC,
      ),
    [project.segments, project.outroEnabled, project.outroDurationSec],
  );

  useEffect(() => {
    if (!isPlaying) {
      audioEnergyRef.current = 0;
      if (playbackAudioRef.current) {
        playbackAudioRef.current.pause();
      }
      return;
    }

    let cancelled = false;
    let audioStarted = false;
    let audioFailed = false;
    let outroWallStart: number | null = null;
    const startFrame = frameRef.current >= totalFrames - 1 ? 0 : frameRef.current;
    if (startFrame === 0 && frameRef.current !== 0) {
      frameRef.current = 0;
      setFrame(0);
    }
    const startedInsideOutro = startFrame >= narrativeFrames;
    const targetStartSec = Math.max(0, startFrame / FPS);

    if (project.voiceAudioUrl && !startedInsideOutro) {
      if (!playbackAudioRef.current || playbackAudioRef.current.src !== project.voiceAudioUrl) {
        playbackAudioRef.current?.pause();
        const freshAudio = new Audio();
        freshAudio.preload = 'auto';
        freshAudio.src = project.voiceAudioUrl;
        freshAudio.load();
        playbackAudioRef.current = freshAudio;
      }
      const audioEl = playbackAudioRef.current;
      audioEl.muted = isMuted;

      let playInitiated = false;
      const startAudioFromTarget = () => {
        if (cancelled || playInitiated) return;
        playInitiated = true;
        const maxSeek =
          Number.isFinite(audioEl.duration) && audioEl.duration > 0.1
            ? Math.max(0, audioEl.duration - 0.05)
            : targetStartSec;
        const clampedSeek = Math.min(targetStartSec, maxSeek);
        if (Math.abs(audioEl.currentTime - clampedSeek) > 0.08) {
          try {
            audioEl.currentTime = clampedSeek;
          } catch {
            // ignore seek error before metadata ready
          }
        }
        // Attach broadcast studio vocal mastering chain once per audio element
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx) {
            if (!voiceAudioCtxRef.current) {
              const ctx = new AudioCtx();
              const chain = createBroadcastVocalChain(ctx);
              chain.output.connect(ctx.destination);
              voiceAudioCtxRef.current = ctx;
              voiceChainRef.current = chain;
            }
            if (voiceAudioCtxRef.current.state === 'suspended') {
              void voiceAudioCtxRef.current.resume().catch(() => {});
            }
            if (
              voiceChainRef.current &&
              !connectedVoiceElsRef.current.has(audioEl)
            ) {
              const srcNode = voiceAudioCtxRef.current.createMediaElementSource(audioEl);
              srcNode.connect(voiceChainRef.current.input);
              connectedVoiceElsRef.current.add(audioEl);
            }
          }
        } catch {
          // Graceful direct HTMLAudioElement playback if Web Audio routing unavailable
        }

        void audioEl
          .play()
          .then(() => {
            if (!cancelled) audioStarted = true;
          })
          .catch((err: unknown) => {
            const errName = err instanceof Error ? err.name : '';
            if (errName === 'AbortError') return;
            if (!cancelled) {
              audioFailed = true;
              showToast(
                'Browser menahan pemutaran otomatis audio. Klik tombol Putar pada panggung untuk memutar video & voiceover.',
                'info',
              );
            }
          });
      };

      if (audioEl.readyState >= 1) {
        startAudioFromTarget();
      } else {
        const onMeta = () => {
          audioEl.removeEventListener('loadedmetadata', onMeta);
          if (!cancelled && targetStartSec > 0.08 && Number.isFinite(audioEl.duration)) {
            try {
              audioEl.currentTime = Math.min(targetStartSec, Math.max(0, audioEl.duration - 0.05));
            } catch {
              // ignore
            }
          }
        };
        audioEl.addEventListener('loadedmetadata', onMeta, { once: true });
        startAudioFromTarget();
      }
    }

    const startWall = performance.now();
    let rafId = 0;

    const step = (now: number) => {
      if (cancelled) return;
      const audioEl = playbackAudioRef.current;
      let nextFrame = startFrame;
      let elapsedSec = startFrame / FPS;

      if (project.voiceAudioUrl && audioEl && !audioFailed && !startedInsideOutro) {
        // When voiceover finishes, glide cleanly through the Animated Logo Outro!
        if (audioEl.ended) {
          if (totalFrames > narrativeFrames) {
            if (outroWallStart === null) {
              outroWallStart = now;
            }
            const outroDt = (now - outroWallStart) / 1000;
            nextFrame = narrativeFrames + Math.floor(outroDt * FPS);
            elapsedSec = nextFrame / FPS;
          } else {
            audioEl.pause();
            audioEl.currentTime = 0;
            setFrame(0);
            setIsPlaying(false);
            return;
          }
        } else if (audioStarted || (!audioEl.paused && audioEl.readyState >= 2)) {
          elapsedSec = audioEl.currentTime;
          nextFrame = Math.min(Math.max(0, narrativeFrames - 1), Math.floor(elapsedSec * FPS));
        } else if (now - startWall > 1800) {
          // Safety fallback only if browser blocked audio indefinitely
          elapsedSec = startFrame / FPS + (now - startWall - 1800) / 1000;
          nextFrame = Math.floor(elapsedSec * FPS);
        }
      } else {
        const dt = (now - startWall) / 1000;
        elapsedSec = startFrame / FPS + dt;
        nextFrame = Math.floor(startFrame + dt * FPS);
      }

      audioEnergyRef.current = isMuted
        ? 0.2
        : Math.abs(Math.sin(elapsedSec * 9.2) * Math.cos(elapsedSec * 3.7)) * 0.9;

      if (nextFrame >= totalFrames) {
        if (audioEl) {
          audioEl.pause();
          audioEl.currentTime = 0;
        }
        setFrame(0);
        setIsPlaying(false);
        return;
      }

      if (nextFrame !== frameRef.current) {
        setFrame(nextFrame);
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      audioEnergyRef.current = 0;
    };
  }, [isPlaying, narrativeFrames, totalFrames, project.voiceAudioUrl, isMuted, showToast]);

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Berhasil masuk dengan Google. Proyek & jadwal tersinkronisasi ke Cloud Firestore.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal masuk dengan Google.', 'error');
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      showToast('Anda telah keluar dari akun sinkronisasi cloud.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal keluar.', 'error');
    }
  };

  const handleSaveProjectCloud = async () => {
    if (!user) {
      showToast('Proyek tersimpan otomatis di perangkat. Masuk dengan Google untuk sinkronisasi cloud.', 'info');
      return;
    }
    try {
      await saveProjectToCloud(project);
      showToast('Proyek video berita berhasil disimpan ke Firebase Cloud.', 'success');
    } catch {
      showToast('Gagal menyimpan ke cloud. Salinan lokal tetap aman.', 'error');
    }
  };

  const handleAddFactReport = (report: FactCheckReport, applyToProject = true) => {
    setFactReports((prev) => [report, ...prev]);
    if (applyToProject) {
      setProject((prev) => ({
        ...prev,
        factCheckStatus: report.verdict,
        accuracyScore: report.accuracyScore,
        factReport: report,
        updatedAt: new Date().toISOString(),
      }));
    }
    if (user?.emailVerified) {
      void saveFactCheckToCloud(report).catch(() => {});
    }
  };

  const handleAddSchedule = (post: ScheduledPost) => {
    setScheduledPosts((prev) => [post, ...prev]);
    if (user?.emailVerified) {
      void createScheduleInCloud(post).catch(() => {});
    }
  };

  const handleMarkPublished = (postId: string) => {
    setScheduledPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, status: 'published' } : p)),
    );
    if (user?.emailVerified) {
      void updateScheduleStatusInCloud(postId, 'published').catch(() => {});
    }
    showToast('Status unggahan diperbarui menjadi Terbit.', 'success');
  };

  const handleDeleteSchedule = (postId: string) => {
    setScheduledPosts((prev) => prev.filter((p) => p.id !== postId));
    if (user?.emailVerified) {
      void deleteScheduleInCloud(postId).catch(() => {});
    }
    showToast('Jadwal unggahan dihapus dari kalender.', 'info');
  };

  const handleToggleChannel = (platform: SocialPlatform) => {
    setChannels((prev) =>
      prev.map((c) => (c.platform === platform ? { ...c, connected: !c.connected } : c)),
    );
  };

  const handleTogglePush = async () => {
    if (pushEnabled) {
      setPushEnabled(false);
      showToast('Notifikasi push artikel terbaru dinonaktifkan.', 'info');
      return;
    }
    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        const perm = await Notification.requestPermission();
        if (perm === 'granted') {
          new Notification('WartaKlip Studio', {
            body: 'Notifikasi push aktif! Anda akan diberi tahu saat artikel berita baru terbit.',
          });
        }
      } catch {
        // Iframe sandbox fallback uses in-app push toast
      }
    }
    setPushEnabled(true);
    showToast('Notifikasi push artikel terbaru aktif.', 'success');
  };

  const handleSimulateNewArticle = (topic?: TrendingTopic) => {
    const newNotif: PushNotificationItem = {
      id: `notif-${Date.now()}`,
      title: topic
        ? `Artikel Baru Terbit: ${topic.title}`
        : 'Artikel Baru Terbit: Rilis Data Inflasi & Sektor Digital Kuartal IV 2026',
      category: topic?.category || 'Ekonomi',
      summary:
        topic?.summary ||
        'Badan statistik merilis pembaruan indikator ekonomi digital terbaru yang siap diolah menjadi video berita 40 detik.',
      timestamp: 'Baru saja',
      isRead: false,
    };
    setNotifications((prev) => [newNotif, ...prev]);
    if (user?.emailVerified) {
      void saveNotificationToCloud(newNotif).catch(() => {});
    }
    if (pushEnabled && typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(newNotif.title, { body: newNotif.summary });
      } catch {
        // ignore
      }
    }
    showToast(`Notifikasi Baru: ${newNotif.title}`, 'info');
  };

  const handleUseTopicInStudio = (topic: TrendingTopic) => {
    const basePool = INITIAL_PROJECT.mediaPool;
    setProject((prev) => ({
      ...prev,
      id: `proj-trend-${Date.now()}`,
      title: topic.title,
      summary: topic.summary,
      category: topic.category,
      factCheckStatus: 'unchecked',
      accuracyScore: 0,
      language: 'id',
      voiceAudioUrl: undefined,
      voiceSynced: false,
      voiceTotalDurationSec: undefined,
      thumbnail: undefined,
      thumbnailVariants: undefined,
      editions: undefined,
      sources: topic.sourceUrl
        ? [
            {
              id: `src-tr-${Date.now()}`,
              title: topic.title,
              publisher: topic.publisher || 'Sumber Berita Tren',
              uri: topic.sourceUrl,
              publishedAt: 'Terkini',
            },
          ]
        : prev.sources,
      segments: [
        {
          id: `seg-tr-1-${Date.now()}`,
          label: 'Hook Visual',
          narration: `${topic.title}.`,
          caption: topic.title,
          lowerThird: `TREN · ${topic.category.toUpperCase()}`,
          durationFrames: 180,
          cameraPreset: 'dynamic',
          emotion: 'emphatic',
          visualQuery: topic.title.slice(0, 40),
          visualLayout: 'fullscreen',
          keyStat: topic.velocity,
          sourceName: topic.publisher || 'Sumber Berita Tren',
          sourceUrl: topic.sourceUrl || '',
          clipType: basePool[0]?.type || 'image',
          clipUrl: basePool[0]?.url || '/src/assets/images/broll_floating_solar_1797036302504.jpg',
          clipPosterUrl: basePool[0]?.posterUrl || '/src/assets/images/broll_floating_solar_1797036302504.jpg',
          clipCredit: basePool[0]?.credit || 'Cuplikan Visual Berita',
        },
        {
          id: `seg-tr-2-${Date.now()}`,
          label: 'Fakta Sumber',
          narration: topic.summary,
          caption: topic.summary.slice(0, 95),
          lowerThird: `FAKTA · ${topic.searchVolume.toUpperCase()}`,
          durationFrames: 210,
          cameraPreset: 'closeup',
          emotion: 'serious',
          visualQuery: topic.category,
          visualLayout: 'pip-card',
          keyStat: topic.searchVolume,
          sourceName: topic.publisher || 'Sumber Berita Tren',
          sourceUrl: topic.sourceUrl || '',
          clipType: basePool[1]?.type || 'image',
          clipUrl: basePool[1]?.url || '/src/assets/images/broll_reservoir_panels_1797036303023.jpg',
          clipPosterUrl: basePool[1]?.posterUrl || '/src/assets/images/broll_reservoir_panels_1797036303023.jpg',
          clipCredit: basePool[1]?.credit || 'Cuplikan Visual Berita',
          secondaryClipUrl: basePool[2]?.url,
        },
        {
          id: `seg-tr-3-${Date.now()}`,
          label: 'Analisis',
          narration: topic.suggestedAngle,
          caption: topic.suggestedAngle.slice(0, 95),
          lowerThird: 'SOROTAN MULTI-SUMBER WARTAKLIP',
          durationFrames: 180,
          cameraPreset: 'wide',
          emotion: 'warm',
          visualQuery: topic.title.slice(0, 32),
          visualLayout: 'split-source',
          keyStat: '',
          sourceName: topic.publisher || 'Sumber Berita Tren',
          sourceUrl: topic.sourceUrl || '',
          clipType: basePool[2]?.type || 'image',
          clipUrl: basePool[2]?.url || '/src/assets/images/broll_energy_grid_1797036302517.jpg',
          clipPosterUrl: basePool[2]?.posterUrl || '/src/assets/images/broll_energy_grid_1797036302517.jpg',
          clipCredit: basePool[2]?.credit || 'Cuplikan Visual Berita',
          secondaryClipUrl: basePool[3]?.url,
        },
      ],
      updatedAt: new Date().toISOString(),
    }));
    setFrame(0);
    setIsPlaying(false);
    setActiveTab('studio');
    showToast('Topik tren dimuat ke Studio. Klik "Generate Video Berita" untuk membuat visual 100% AI sesuai tema berita.', 'success');
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
        {/* Desktop Sidebar Navigation (240px) */}
        <aside className="hidden lg:flex lg:flex-col w-60 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="h-16 px-5 flex items-center border-b border-slate-200 dark:border-slate-800">
            <span className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              WartaKlip Studio
            </span>
          </div>

          <nav aria-label="Navigasi Utama" className="flex-1 p-3 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 dark:bg-rose-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.id === 'trending' && unreadCount > 0 && (
                    <span className="text-xs font-mono tabular-nums font-bold">
                      {unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Account & Cloud Sync Footer */}
          <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            {user ? (
              <div className="space-y-2">
                <div className="text-xs">
                  <div className="font-semibold text-slate-900 dark:text-white truncate">
                    {user.displayName || 'Redaksi WartaKlip'}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 truncate">
                    {user.email}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSaveProjectCloud}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Cloud className="w-3.5 h-3.5" />
                    <span>Simpan Cloud</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    aria-label="Keluar akun Google"
                    className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Masuk Google (Sinkron Cloud)</span>
              </button>
            )}
          </div>
        </aside>

        {/* Mobile Slide-Over Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-black/60"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="relative z-10 w-64 max-w-[80vw] bg-white dark:bg-slate-900 h-full flex flex-col border-r border-slate-200 dark:border-slate-800">
              <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
                <span className="font-extrabold text-base text-slate-900 dark:text-white">
                  WartaKlip Studio
                </span>
                <button
                  type="button"
                  aria-label="Tutup menu navigasi"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-2 rounded-lg text-slate-600 dark:text-slate-300"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="p-3 space-y-1 flex-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium cursor-pointer ${
                        active
                          ? 'bg-slate-900 dark:bg-rose-600 text-white'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
          </div>
        )}

        {/* Main Content Column */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Clean Top Workspace Bar */}
          <header className="h-16 px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-4 sticky top-0 z-30">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                aria-label="Buka menu navigasi"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 -ml-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-2 text-sm min-w-0">
                <span className="font-bold text-slate-900 dark:text-white lg:hidden whitespace-nowrap">
                  WartaKlip
                </span>
                <span className="text-slate-400 hidden sm:inline">Ruang Kerja</span>
                <span className="text-slate-400 hidden sm:inline">/</span>
                <span className="font-semibold text-slate-900 dark:text-white truncate">
                  {activeNavMeta.label}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('trending')}
                aria-label={`Notifikasi artikel terbaru (${unreadCount} belum dibaca)`}
                className="relative p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-mono font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setIsDark((d) => !d)}
                aria-label={isDark ? 'Aktifkan Mode Terang' : 'Aktifkan Mode Gelap'}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                {isDark ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{isDark ? 'Mode Terang' : 'Mode Gelap'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('studio');
                  handleSaveProjectCloud();
                }}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                Simpan Proyek
              </button>
            </div>
          </header>

          {/* Toast Feedback Banner */}
          {toast && (
            <div
              role="status"
              className={`mx-4 sm:mx-6 mt-4 px-4 py-2.5 rounded-lg border text-xs font-medium flex items-center justify-between gap-3 ${
                toast.tone === 'error'
                  ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200'
                  : toast.tone === 'success'
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                    : 'bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200'
              }`}
            >
              <span>{toast.message}</span>
              <button
                type="button"
                aria-label="Tutup pemberitahuan"
                onClick={() => setToast(null)}
                className="text-current opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Main Active View */}
          <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
            {activeTab === 'studio' && (
              <StudioWorkspace
                project={project}
                frame={frame}
                isPlaying={isPlaying}
                isMuted={isMuted}
                audioEnergyRef={audioEnergyRef}
                stageRef={stageRef}
                onUpdateProject={setProject}
                onSeekFrame={(f) => {
                  setIsPlaying(false);
                  setFrame(f);
                  if (playbackAudioRef.current && playbackAudioRef.current.readyState >= 1) {
                    try {
                      playbackAudioRef.current.currentTime = Math.max(0, f / FPS);
                    } catch {
                      // ignore
                    }
                  }
                }}
                onSetExportFrame={(f) => {
                  setFrame(f);
                }}
                onTogglePlay={() => setIsPlaying((p) => !p)}
                onResetPlayback={() => {
                  setIsPlaying(false);
                  setFrame(0);
                  if (playbackAudioRef.current && playbackAudioRef.current.readyState >= 1) {
                    try {
                      playbackAudioRef.current.currentTime = 0;
                    } catch {
                      // ignore
                    }
                  }
                }}
                onToggleMute={() => setIsMuted((m) => !m)}
                onSaveFactReport={(r) => handleAddFactReport(r, true)}
                onScheduleProject={() => setActiveTab('calendar')}
                onToast={showToast}
              />
            )}

            {activeTab === 'factcheck' && (
              <FactCheckView
                reports={factReports}
                activeProject={project}
                onAddReport={handleAddFactReport}
                onToast={showToast}
              />
            )}

            {activeTab === 'calendar' && (
              <CalendarSocialView
                activeProject={project}
                channels={channels}
                posts={scheduledPosts}
                onToggleChannel={handleToggleChannel}
                onAddSchedule={handleAddSchedule}
                onMarkPublished={handleMarkPublished}
                onDeleteSchedule={handleDeleteSchedule}
                onToast={showToast}
              />
            )}

            {activeTab === 'analytics' && (
              <AnalyticsSentimentView
                comments={comments}
                isDark={isDark}
                onUpdateComments={setComments}
                onToast={showToast}
              />
            )}

            {activeTab === 'trending' && (
              <TrendingNotifyView
                topics={trendingTopics}
                notifications={notifications}
                pushEnabled={pushEnabled}
                onUpdateTopics={setTrendingTopics}
                onUseTopicInStudio={handleUseTopicInStudio}
                onTogglePush={handleTogglePush}
                onSimulateNewArticle={handleSimulateNewArticle}
                onMarkAllRead={() =>
                  setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })))
                }
                onToast={showToast}
              />
            )}
          </main>
        </div>
      </div>
    </ErrorBoundary>
  );
}
