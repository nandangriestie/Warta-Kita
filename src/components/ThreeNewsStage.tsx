import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  AspectRatio,
  BrandLogoPosition,
  CameraPreset,
  FactCheckVerdict,
  LanguageCode,
  NewsBgmTrackId,
  ScriptSegment,
  VideoQualityPreset,
  VideoStylePreset,
  VoiceNarratorProfile,
} from '../types';
import {
  FPS,
  frameToTimecode,
  getActiveCaptionChunk,
  getActiveSegmentAtFrame,
  type ActiveSegmentState,
} from '../utils/studioLogic';
import {
  createNoiseBuffer,
  getBgmPresetMeta,
  scheduleNewsStep,
} from '../utils/newsMusicEngine';
import { loadTrimmedLogo } from '../utils/logoCrop';
import {
  createBroadcastVocalChain,
  type BroadcastVocalChain,
} from '../utils/broadcastAudioChain';
import {
  detectNewsVisualTheme,
  drawRemotionMotionLayer,
  getRemotionThemePalette,
  interpolate,
  springValue,
} from '../utils/remotionMotion';
import {
  buildNarrationIllustrationSpec,
  drawRemotionIllustrationScene,
} from '../utils/remotionIllustration';
import { isAnimatedVideoClipUrl } from '../utils/mediaRelevance';
import {
  DEFAULT_OUTRO_DURATION_SEC,
  DEFAULT_OUTRO_LOGO_URL,
  drawAnimatedOutroLogo,
  drawProEditorTransitionOverlay,
  getHdExportSpec,
  getOutroStateAtFrame,
  resolveActiveBrollCut,
  type OutroTimelineState,
} from '../utils/proEditorEngine';
import { drawEditorialReferenceOverlay } from '../utils/editorialReferenceStyle';
import {
  computeBackgroundMotionTransform,
  drawAnimatedBackgroundImage2D,
} from '../utils/backgroundMotion';

export interface RecordVideoOptions {
  durationMs: number;
  voiceAudioUrl?: string;
  segments?: ScriptSegment[];
  videoQuality?: VideoQualityPreset;
  outroEnabled?: boolean;
  outroLogoUrl?: string;
  outroDurationSec?: number;
  outroTagline?: string;
  onExportFrame?: (frame: number) => void;
  onProgress?: (elapsedSec: number, totalSec: number) => void;
  abortSignal?: AbortSignal;
  bgmEnabled?: boolean;
  bgmTrackId?: NewsBgmTrackId;
  bgmVolume?: number;
  bgmAutoDuck?: boolean;
  bgmCustomUrl?: string;
}

export interface ThreeNewsStageHandle {
  captureSnapshotDataUrl: () => string | null;
  recordShortVideo: (options: RecordVideoOptions) => Promise<Blob>;
}

interface ThreeNewsStageProps {
  frame: number;
  totalFrames: number;
  isPlaying: boolean;
  activeSegment: ActiveSegmentState | null;
  outroState?: OutroTimelineState;
  outroEnabled?: boolean;
  outroLogoUrl?: string;
  outroDurationSec?: number;
  outroTagline?: string;
  videoQuality?: VideoQualityPreset;
  videoStylePreset?: VideoStylePreset;
  editorialHashtagPrefix?: string;
  editorialHashtagAccent?: string;
  editorialChannelLabel?: string;
  editorialSignature?: string;
  editorialProductionDate?: string;
  narrator: VoiceNarratorProfile;
  accentColor: string;
  studioColor: string;
  cameraPreset: CameraPreset;
  aspectRatio: AspectRatio;
  motionIntensity: number;
  showCaptions: boolean;
  showLowerThird: boolean;
  showSourceBadge: boolean;
  showBrandLogo: boolean;
  brandLogoUrl: string;
  brandLogoPosition: BrandLogoPosition;
  voiceSynced?: boolean;
  bgmEnabled?: boolean;
  bgmTrackId?: NewsBgmTrackId;
  factCheckStatus: FactCheckVerdict;
  accuracyScore: number;
  category: string;
  language?: LanguageCode;
  audioEnergyRef: React.MutableRefObject<number>;
  onStageClick?: () => void;
}

const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();
const _currentLookAt = new THREE.Vector3(0, 0, 0);

function isSoftwareGlContext(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function createEditorialFallbackTexture(
  studioHex: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(256, 256, 30, 256, 256, 340);
    grad.addColorStop(0, studioHex || '#1e293b');
    grad.addColorStop(1, '#060913');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createGridBackdropTexture(studioHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(256, 256, 40, 256, 256, 360);
    grad.addColorStop(0, studioHex || '#1e293b');
    grad.addColorStop(1, '#050811');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 512; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function applyCoverUv(
  texture: THREE.Texture,
  mediaWidth: number,
  mediaHeight: number,
  planeAspect: number,
) {
  if (!mediaWidth || !mediaHeight) return;
  const mediaAspect = mediaWidth / mediaHeight;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  if (mediaAspect > planeAspect) {
    // Wider media cropped horizontally
    const scaleX = planeAspect / mediaAspect;
    texture.repeat.set(scaleX, 1);
    texture.offset.set((1 - scaleX) / 2, 0);
  } else {
    // Taller media cropped vertically
    const scaleY = mediaAspect / planeAspect;
    texture.repeat.set(1, scaleY);
    texture.offset.set(0, (1 - scaleY) / 2);
  }
  texture.needsUpdate = true;
}

export const ThreeNewsStage = React.forwardRef<ThreeNewsStageHandle, ThreeNewsStageProps>(
  function ThreeNewsStage(props, ref) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const remotionCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const propsRef = useRef(props);
    propsRef.current = props;

    const [webglUnavailable, setWebglUnavailable] = useState(false);
    const [pulseBoost, setPulseBoost] = useState(0);

    const pointerRef = useRef({ x: 0, y: 0 });
    const clickImpulseRef = useRef(0);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const requestRenderFnRef = useRef<(() => void) | null>(null);
    const isRecordingExportRef = useRef<boolean>(false);
    const syncExportPoseRef = useRef<
      | ((params: {
          frame: number;
          cutProgress: number;
          cutLocalFrame: number;
          cutIndex: number;
          cameraPreset: CameraPreset;
        }) => void)
      | null
    >(null);

    // Media texture caches & active HTMLVideoElement for live B-roll clips
    const imageTexCacheRef = useRef<
      Map<string, { tex: THREE.Texture; source: CanvasImageSource; w: number; h: number }>
    >(new Map());
    const activeVideoElRef = useRef<HTMLVideoElement | null>(null);
    const activeVideoTexRef = useRef<THREE.VideoTexture | null>(null);
    const activeVideoUrlRef = useRef<string>('');
    const animatedClipRef = useRef<{
      url: string;
      frames: ImageBitmap[];
      frameDurationsSec: number[];
      totalDurationSec: number;
      canvas: HTMLCanvasElement;
      ctx: CanvasRenderingContext2D;
      tex: THREE.CanvasTexture;
      lastDrawnKey: string;
    } | null>(null);
    const currentPlaneAspectRef = useRef<number>(16 / 9);

    const dynamicRefs = useRef<{
      mainPlaneMat?: THREE.MeshBasicMaterial;
      mainPlaneMesh?: THREE.Mesh;
      mainFrameMat?: THREE.MeshStandardMaterial;
      backdropMat?: THREE.MeshBasicMaterial;
      pulseRingMat?: THREE.MeshStandardMaterial;
      fallbackTex?: THREE.CanvasTexture;
    }>({});

    const brandLogoImgRef = useRef<HTMLImageElement | null>(null);
    const outroLogoImgRef = useRef<HTMLImageElement | null>(null);
    const [outroLogoReadyTick, setOutroLogoReadyTick] = useState(0);
    const [brandLogoReadyTick, setBrandLogoReadyTick] = useState(0);
    const [fontsReadyTick, setFontsReadyTick] = useState(0);
    const [trimmedLogoUrl, setTrimmedLogoUrl] = useState<string>(props.brandLogoUrl);

    // Trigger canvas redraw once Montserrat & Dancing Script web fonts finish loading
    useEffect(() => {
      if (typeof document === 'undefined' || !('fonts' in document)) return;
      let active = true;
      void document.fonts.ready.then(() => {
        if (active) setFontsReadyTick((n) => n + 1);
      });
      return () => {
        active = false;
      };
    }, []);

    // Preload attached Ruang Kisah Kita End-of-Video Animated Outro Logo
    const effectiveOutroLogoUrl = props.outroLogoUrl || DEFAULT_OUTRO_LOGO_URL;
    useEffect(() => {
      if (!effectiveOutroLogoUrl) {
        outroLogoImgRef.current = null;
        return;
      }
      let active = true;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (!active) return;
        outroLogoImgRef.current = img;
        setOutroLogoReadyTick((n) => n + 1);
      };
      img.src = effectiveOutroLogoUrl;
      return () => {
        active = false;
      };
    }, [effectiveOutroLogoUrl]);

    // Preload & auto-trim transparent margins from brand logo so broadcast watermark is crisp & legible
    useEffect(() => {
      if (!props.brandLogoUrl) {
        brandLogoImgRef.current = null;
        setTrimmedLogoUrl('');
        setBrandLogoReadyTick((n) => n + 1);
        return;
      }
      let active = true;
      setTrimmedLogoUrl(props.brandLogoUrl);
      loadTrimmedLogo(props.brandLogoUrl)
        .then((res) => {
          if (!active) return;
          brandLogoImgRef.current = res.img;
          setTrimmedLogoUrl(res.dataUrl);
          setBrandLogoReadyTick((n) => n + 1);
        })
        .catch(() => {
          if (!active) return;
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            if (active) {
              brandLogoImgRef.current = img;
              setBrandLogoReadyTick((n) => n + 1);
            }
          };
          img.src = props.brandLogoUrl;
        });
      return () => {
        active = false;
      };
    }, [props.brandLogoUrl]);

    useImperativeHandle(ref, () => ({
      captureSnapshotDataUrl() {
        const renderer = rendererRef.current;
        const scene = sceneRef.current;
        const camera = cameraRef.current;
        if (!renderer || !scene || !camera) return null;
        renderer.render(scene, camera);
        return renderer.domElement.toDataURL('image/png');
      },
      async recordShortVideo(options: RecordVideoOptions) {
        const renderer = rendererRef.current;
        const scene = sceneRef.current;
        const camera = cameraRef.current;
        if (!renderer || !scene || !camera) {
          throw new Error('Panggung montase 3D belum siap direkam.');
        }

        const outroEnabled = options.outroEnabled ?? propsRef.current.outroEnabled ?? true;
        const outroDurationSec =
          options.outroDurationSec ?? propsRef.current.outroDurationSec ?? DEFAULT_OUTRO_DURATION_SEC;
        const outroMs = outroEnabled ? Math.round(outroDurationSec * 1000) : 0;

        let effectiveDurationMs = Math.max(
          2000,
          Math.min(1_850_000, options.durationMs || 8000),
        );
        const outCanvas = document.createElement('canvas');
        const isVertical = propsRef.current.aspectRatio === '9:16';
        const hdSpec = getHdExportSpec(
          propsRef.current.aspectRatio,
          options.videoQuality || propsRef.current.videoQuality || 'fhd1080',
        );
        outCanvas.width = hdSpec.width;
        outCanvas.height = hdSpec.height;
        const ctx = outCanvas.getContext('2d');
        if (!ctx) throw new Error('Canvas perekam tidak tersedia.');

        // 1. Pre-warm all AI visual images AND user-uploaded videos BEFORE starting audio clock or MediaRecorder
        const exportVideoMap = new Map<string, HTMLVideoElement>();
        if (options.segments && options.segments.length > 0) {
          const imageUrlsToPreload = new Set<string>();
          const videoUrlsToPreload = new Set<string>();
          for (const seg of options.segments) {
            if (seg.clipType === 'image' && seg.clipUrl) imageUrlsToPreload.add(seg.clipUrl);
            if (seg.clipType === 'video' && seg.clipUrl) {
              videoUrlsToPreload.add(seg.clipUrl);
              if (seg.clipPosterUrl) imageUrlsToPreload.add(seg.clipPosterUrl);
            }
            if (seg.brollCuts) {
              for (const cut of seg.brollCuts) {
                if (cut.clipType === 'image' && cut.clipUrl) imageUrlsToPreload.add(cut.clipUrl);
                if (cut.clipType === 'video' && cut.clipUrl) {
                  videoUrlsToPreload.add(cut.clipUrl);
                  if (cut.clipPosterUrl) imageUrlsToPreload.add(cut.clipPosterUrl);
                }
              }
            }
          }
          await Promise.all([
            ...Array.from(imageUrlsToPreload).map(
              (u) =>
                new Promise<void>((res) => {
                  const timer = window.setTimeout(res, 4000);
                  loadImageTexture(u, () => {
                    window.clearTimeout(timer);
                    res();
                  });
                }),
            ),
            ...Array.from(videoUrlsToPreload).map(
              (u) =>
                new Promise<void>((res) => {
                  const vid = document.createElement('video');
                  if (!u.startsWith('blob:') && !u.startsWith('data:')) {
                    vid.crossOrigin = 'anonymous';
                  }
                  vid.muted = true;
                  vid.loop = true;
                  vid.playsInline = true;
                  vid.preload = 'auto';
                  const timer = window.setTimeout(() => {
                    exportVideoMap.set(u, vid);
                    res();
                  }, 2000);
                  const done = () => {
                    window.clearTimeout(timer);
                    exportVideoMap.set(u, vid);
                    res();
                  };
                  vid.addEventListener('loadeddata', done, { once: true });
                  vid.addEventListener('error', done, { once: true });
                  vid.src = u;
                  vid.load();
                }),
            ),
          ]);
        }

        // Mount outCanvas unobtrusively in DOM while recording so Chromium's compositor
        // actively flushes every painted frame to MediaRecorder (detached canvases stall!)
        outCanvas.style.position = 'fixed';
        outCanvas.style.top = '0';
        outCanvas.style.left = '0';
        outCanvas.style.width = '2px';
        outCanvas.style.height = '2px';
        outCanvas.style.opacity = '0.01';
        outCanvas.style.pointerEvents = 'none';
        outCanvas.style.zIndex = '-1';
        outCanvas.setAttribute('aria-hidden', 'true');
        document.body.appendChild(outCanvas);

        // Paint an initial black frame so captureStream initializes with valid dimensions immediately
        ctx.fillStyle = '#060913';
        ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);

        // Prefer manual push mode captureStream(0) + requestFrame() so EVERY painted frame is encoded deterministically
        let videoStream = outCanvas.captureStream(0);
        let canvasVideoTrack = videoStream.getVideoTracks()[0] as
          | (MediaStreamTrack & { requestFrame?: () => void })
          | undefined;
        if (!canvasVideoTrack || typeof canvasVideoTrack.requestFrame !== 'function') {
          videoStream.getTracks().forEach((t) => t.stop());
          videoStream = outCanvas.captureStream(30);
          canvasVideoTrack = videoStream.getVideoTracks()[0] as
            | (MediaStreamTrack & { requestFrame?: () => void })
            | undefined;
        }
        const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

        // 2. Mix synchronized Voiceover Audio + Non-Copyright News Background Music into exported HD video
        let exportAudioCtx: AudioContext | null = null;
        let bgmTimer: number | null = null;
        let voiceSource: AudioBufferSourceNode | null = null;
        let vocalChain: BroadcastVocalChain | null = null;
        let customBgmSource: AudioBufferSourceNode | null = null;
        let audioStartCtxTime = 0;

        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx && (options.voiceAudioUrl || options.bgmEnabled)) {
            exportAudioCtx = new AudioCtx();
            if (exportAudioCtx.state === 'suspended') {
              await exportAudioCtx.resume().catch(() => {});
            }
            const dest = exportAudioCtx.createMediaStreamDestination();
            const hasVoice = Boolean(options.voiceAudioUrl);

            // Decode voiceover audio BEFORE scheduling playback or starting MediaRecorder
            let decodedVoice: AudioBuffer | null = null;
            if (options.voiceAudioUrl) {
              try {
                const resp = await fetch(options.voiceAudioUrl);
                const arrBuf = await resp.arrayBuffer();
                decodedVoice = await exportAudioCtx.decodeAudioData(arrBuf);
                // Keep exact full duration INCLUDING the Animated Outro Logo sting after narration ends!
                effectiveDurationMs = Math.max(
                  effectiveDurationMs,
                  Math.min(1_850_000, Math.ceil(decodedVoice.duration * 1000) + outroMs + 180),
                );
              } catch {
                decodedVoice = null;
              }
            }

            // Also decode custom BGM beforehand if supplied
            let decodedCustomBgm: AudioBuffer | null = null;
            if (options.bgmEnabled && options.bgmTrackId === 'custom' && options.bgmCustomUrl) {
              try {
                const resp = await fetch(options.bgmCustomUrl);
                const arrBuf = await resp.arrayBuffer();
                decodedCustomBgm = await exportAudioCtx.decodeAudioData(arrBuf);
              } catch {
                decodedCustomBgm = null;
              }
            }

            // Lock audio t0 AFTER all media & audio decoding finishes so frame 0 aligns 1:1 with voiceover 0.000s
            audioStartCtxTime = exportAudioCtx.currentTime + 0.06;

            if (decodedVoice) {
              voiceSource = exportAudioCtx.createBufferSource();
              voiceSource.buffer = decodedVoice;
              vocalChain = createBroadcastVocalChain(exportAudioCtx);
              const voiceGain = exportAudioCtx.createGain();
              voiceGain.gain.value = 1.0;
              voiceSource.connect(vocalChain.input);
              vocalChain.output.connect(voiceGain);
              voiceGain.connect(dest);
              voiceSource.start(audioStartCtxTime, 0);
            }

            // Route non-copyright news background music with auto-ducking
            if (options.bgmEnabled) {
              const baseVol = Math.max(0.05, Math.min(1, options.bgmVolume ?? 0.28));
              const duckFactor = hasVoice && (options.bgmAutoDuck ?? true) ? 0.45 : 1.0;
              const bgmGain = exportAudioCtx.createGain();
              bgmGain.gain.value = baseVol * duckFactor;
              bgmGain.connect(dest);

              if (decodedCustomBgm) {
                customBgmSource = exportAudioCtx.createBufferSource();
                customBgmSource.buffer = decodedCustomBgm;
                customBgmSource.loop = true;
                customBgmSource.connect(bgmGain);
                customBgmSource.start(audioStartCtxTime, 0);
              } else {
                const trackId =
                  options.bgmTrackId && options.bgmTrackId !== 'custom'
                    ? options.bgmTrackId
                    : 'breaking-pulse';
                const preset = getBgmPresetMeta(trackId);
                const stepDur = 60 / (preset?.bpm || 118) / 4;
                const noiseBuf = createNoiseBuffer(exportAudioCtx);
                let stepIdx = 0;
                let nextTime = audioStartCtxTime;
                const scheduleMore = () => {
                  if (!exportAudioCtx) return;
                  while (nextTime < exportAudioCtx.currentTime + 0.35) {
                    scheduleNewsStep(
                      exportAudioCtx,
                      bgmGain,
                      noiseBuf,
                      trackId,
                      stepIdx,
                      nextTime,
                      stepDur,
                    );
                    nextTime += stepDur;
                    stepIdx++;
                  }
                };
                scheduleMore();
                bgmTimer = window.setInterval(scheduleMore, 60);
              }
            }

            tracks.push(...dest.stream.getAudioTracks());
          }
        } catch {
          // Video-only fallback if AudioContext unavailable
        }

        const combinedStream = new MediaStream(tracks);
        // Prefer VP8 for real-time 1080p@30fps capture without software VP9 multi-second frame stalls;
        // server FFmpeg transcodes cleanly to high-profile H.264 MP4.
        const preferredMimes = [
          'video/webm;codecs=vp8,opus',
          'video/webm;codecs=vp9,opus',
          'video/webm;codecs=vp8',
          'video/webm',
        ];
        const mimeType =
          preferredMimes.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';
        const recorder = new MediaRecorder(combinedStream, {
          mimeType,
          videoBitsPerSecond: hdSpec.videoBitsPerSecond,
          audioBitsPerSecond: 192_000,
        });
        const chunks: Blob[] = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data);
        };

        const cleanupAudio = () => {
          if (bgmTimer !== null) clearInterval(bgmTimer);
          try {
            voiceSource?.stop();
            customBgmSource?.stop();
            vocalChain?.disconnect();
          } catch {
            // ignore
          }
          if (exportAudioCtx) {
            void exportAudioCtx.close().catch(() => {});
          }
          exportVideoMap.forEach((vid) => {
            try {
              vid.pause();
              vid.removeAttribute('src');
              vid.load();
            } catch {
              // ignore
            }
          });
          isRecordingExportRef.current = false;
          exportVideoMap.clear();
          videoStream.getTracks().forEach((t) => t.stop());
          if (outCanvas.parentNode) {
            outCanvas.parentNode.removeChild(outCanvas);
          }
          requestRenderFnRef.current?.();
        };

        return new Promise<Blob>((resolve, reject) => {
          let aborted = false;
          const onAbort = () => {
            aborted = true;
            if (recorder.state !== 'inactive') {
              try {
                recorder.stop();
              } catch {
                // ignore
              }
            }
          };
          options.abortSignal?.addEventListener('abort', onAbort, { once: true });

          recorder.onerror = () => {
            options.abortSignal?.removeEventListener('abort', onAbort);
            cleanupAudio();
            reject(new Error('Gagal merekam stream video HD.'));
          };
          recorder.onstop = () => {
            options.abortSignal?.removeEventListener('abort', onAbort);
            cleanupAudio();
            if (aborted) {
              reject(new Error('Render video dibatalkan oleh pengguna.'));
              return;
            }
            resolve(new Blob(chunks, { type: 'video/webm' }));
          };
          isRecordingExportRef.current = true;
          recorder.start(100);

          const startPerf = performance.now();
          let lastSyncedFrame = -1;
          let lastProgressSec = -1;
          const totalDurationSec = effectiveDurationMs / 1000;

          const drawComposite = () => {
            if (aborted) return;
            const frameStartPerf = performance.now();
            const elapsedSec =
              exportAudioCtx && exportAudioCtx.state === 'running' && audioStartCtxTime > 0
                ? Math.max(0, exportAudioCtx.currentTime - audioStartCtxTime)
                : (frameStartPerf - startPerf) / 1000;
            const elapsedMs = elapsedSec * 1000;
            const exactFrame = Math.floor(elapsedSec * FPS);

            // Throttle UI playhead sync to ~2Hz so React + live WebGL preview never starve the 30fps export loop
            if (lastSyncedFrame < 0 || Math.abs(exactFrame - lastSyncedFrame) >= 15) {
              lastSyncedFrame = exactFrame;
              options.onExportFrame?.(exactFrame);
            }
            const wholeSec = Math.floor(elapsedSec);
            if (wholeSec !== lastProgressSec) {
              lastProgressSec = wholeSec;
              options.onProgress?.(Math.min(totalDurationSec, elapsedSec), totalDurationSec);
            }

            const p = propsRef.current;
            const W = outCanvas.width;
            const H = outCanvas.height;
            const scaleF = W / (isVertical ? 540 : 960);

            // Check whether current export frame is in the Animated End-of-Video Logo Outro
            const exportOutroState =
              options.segments && options.segments.length > 0
                ? getOutroStateAtFrame(
                    options.segments,
                    exactFrame,
                    outroEnabled,
                    outroDurationSec,
                  )
                : {
                    isOutroActive: false,
                    outroStartFrame: p.totalFrames,
                    outroDurationFrames: 0,
                    outroLocalFrame: 0,
                    outroProgress: 0,
                  };

            if (exportOutroState.isOutroActive) {
              drawAnimatedOutroLogo(ctx, {
                width: W,
                height: H,
                outroLocalFrame: exportOutroState.outroLocalFrame,
                outroDurationFrames: exportOutroState.outroDurationFrames,
                outroProgress: exportOutroState.outroProgress,
                logoImg: outroLogoImgRef.current,
                tagline: options.outroTagline ?? p.outroTagline,
                isEnglish: p.language === 'en',
                isVertical,
              });
            } else {
              const liveSegState =
                options.segments && options.segments.length > 0
                  ? getActiveSegmentAtFrame(options.segments, exactFrame)
                  : p.activeSegment;
              const seg = liveSegState?.segment;
              const segProgress = liveSegState?.progress ?? 0;
              const segLocalFrame = liveSegState?.localFrame ?? 0;
              const cutState = seg ? resolveActiveBrollCut(seg, segLocalFrame) : null;
              const activeCut = cutState?.cut;

              const segIsIllustration =
                !seg ||
                !activeCut ||
                activeCut.clipType === 'remotion-illustration' ||
                !activeCut.clipUrl;

              if (segIsIllustration) {
                const exportIllustrationSpec =
                  activeCut?.illustrationSpec ||
                  seg?.illustrationSpec ||
                  buildNarrationIllustrationSpec({
                    category: p.category,
                    headline: seg?.lowerThird || '',
                    narration: seg?.narration || seg?.caption || '',
                    keyStat: seg?.keyStat,
                  });
                drawRemotionIllustrationScene(ctx, {
                  width: W,
                  height: H,
                  frame: exactFrame,
                  localFrame: cutState?.cutLocalFrame ?? segLocalFrame,
                  segProgress: cutState?.cutProgress ?? segProgress,
                  category: p.category,
                  spec: exportIllustrationSpec,
                  isVertical,
                });
              } else if (activeCut.clipType === 'video' && activeCut.clipUrl) {
                const exportCutProgress = cutState?.cutProgress ?? segProgress;
                const exportCutLocalFrame = cutState?.cutLocalFrame ?? segLocalFrame;
                const exportCutIndex = (liveSegState?.index ?? 0) + (cutState?.cutIndex ?? 0);
                const cutCam = activeCut.cameraPreset || seg?.cameraPreset || p.cameraPreset;
                const effectiveCam = p.cameraPreset === 'dynamic' ? cutCam : p.cameraPreset;
                const exportVid = exportVideoMap.get(activeCut.clipUrl);
                if (exportVid && exportVid.readyState >= 2 && exportVid.videoWidth > 0) {
                  if (exportVid.paused) {
                    void exportVid.play().catch(() => {});
                  }
                  const vw = exportVid.videoWidth;
                  const vh = exportVid.videoHeight;
                  const scale = Math.max(W / vw, H / vh);
                  const dw = vw * scale;
                  const dh = vh * scale;
                  ctx.fillStyle = '#060913';
                  ctx.fillRect(0, 0, W, H);
                  ctx.imageSmoothingEnabled = true;
                  ctx.imageSmoothingQuality = 'high';
                  ctx.drawImage(exportVid, (W - dw) / 2, (H - dh) / 2, dw, dh);
                } else {
                  syncExportPoseRef.current?.({
                    frame: exactFrame,
                    cutProgress: exportCutProgress,
                    cutLocalFrame: exportCutLocalFrame,
                    cutIndex: exportCutIndex,
                    cameraPreset: effectiveCam,
                  });
                  renderer.render(scene, camera);
                  ctx.imageSmoothingEnabled = true;
                  ctx.imageSmoothingQuality = 'high';
                  ctx.drawImage(renderer.domElement, 0, 0, W, H);
                }
              } else {
                const exportCutProgress = cutState?.cutProgress ?? segProgress;
                const exportCutLocalFrame = cutState?.cutLocalFrame ?? segLocalFrame;
                const exportCutIndex = (liveSegState?.index ?? 0) + (cutState?.cutIndex ?? 0);
                const cutCam = activeCut.cameraPreset || seg?.cameraPreset || p.cameraPreset;
                const effectiveCam = p.cameraPreset === 'dynamic' ? cutCam : p.cameraPreset;
                const exportTimelineSec = exactFrame / FPS;
                const bgMotion = computeBackgroundMotionTransform({
                  cutProgress: exportCutProgress,
                  cutLocalFrame: exportCutLocalFrame,
                  timelineSec: exportTimelineSec,
                  cameraPreset: effectiveCam,
                  cutIndex: exportCutIndex,
                  motionIntensity: p.motionIntensity,
                });

                const cachedTex = activeCut.clipUrl
                  ? imageTexCacheRef.current.get(activeCut.clipUrl)
                  : undefined;

                if (cachedTex?.source) {
                  // Draw directly at native Full HD resolution with deterministic per-frame Ken Burns zoom, pan & tilt
                  drawAnimatedBackgroundImage2D(
                    ctx,
                    cachedTex.source,
                    cachedTex.w,
                    cachedTex.h,
                    W,
                    H,
                    bgMotion,
                    exportTimelineSec,
                  );
                } else {
                  const refs = dynamicRefs.current;
                  if (activeCut.clipType === 'image' && activeCut.clipUrl && refs.mainPlaneMat) {
                    loadImageTexture(activeCut.clipUrl, () => {});
                  }
                  syncExportPoseRef.current?.({
                    frame: exactFrame,
                    cutProgress: exportCutProgress,
                    cutLocalFrame: exportCutLocalFrame,
                    cutIndex: exportCutIndex,
                    cameraPreset: effectiveCam,
                  });
                  renderer.render(scene, camera);
                  ctx.imageSmoothingEnabled = true;
                  ctx.imageSmoothingQuality = 'high';
                  ctx.drawImage(renderer.domElement, 0, 0, W, H);
                }
              }

              // Pro-Editor Transitions + Cinema Vignette + Chapter Slam Badge
              const exportTheme = detectNewsVisualTheme({
                category: p.category,
                headline: seg?.lowerThird,
                narration: seg?.narration || seg?.caption,
                keyStat: seg?.keyStat,
              });
              const exportPalette = getRemotionThemePalette(exportTheme);

              const isEditorialRefExport =
                (p.videoStylePreset || 'editorial-reference') === 'editorial-reference';

              drawProEditorTransitionOverlay(ctx, {
                width: W,
                height: H,
                transition: activeCut?.transitionIn || seg?.transitionIn || 'zoom-punch',
                cutLocalFrame: cutState?.cutLocalFrame ?? segLocalFrame,
                segLocalFrame,
                chapterNumber: isEditorialRefExport ? undefined : seg?.chapterNumber,
                chapterLabel: seg?.label,
                accentColor: exportPalette.primary,
                isVertical,
              });

              if (isEditorialRefExport) {
                const segSpanSec =
                  seg &&
                  typeof seg.voiceStartSec === 'number' &&
                  typeof seg.voiceEndSec === 'number' &&
                  seg.voiceEndSec > seg.voiceStartSec
                    ? seg.voiceEndSec - seg.voiceStartSec
                    : (seg?.durationFrames || 180) / FPS;
                const exportSpeechRatio =
                  seg?.voiceSpeechDurationSec && segSpanSec > 0.05
                    ? Math.max(0.45, Math.min(1, seg.voiceSpeechDurationSec / segSpanSec))
                    : 1;
                const exportCaptionText = p.voiceSynced
                  ? seg?.narration || seg?.caption || ''
                  : seg?.caption || seg?.narration || '';
                drawEditorialReferenceOverlay(ctx, {
                  width: W,
                  height: H,
                  text: exportCaptionText,
                  progress: segProgress,
                  speechRatio: exportSpeechRatio,
                  segDurationFrames: seg?.durationFrames || 180,
                  isVertical,
                  showCaptions: p.showCaptions,
                  showBrandLogo: p.showBrandLogo,
                  brandLogoImg: brandLogoImgRef.current,
                  hashtagPrefix: p.editorialHashtagPrefix,
                  hashtagAccent: p.editorialHashtagAccent,
                  channelLabel: p.editorialChannelLabel,
                  signatureText: p.editorialSignature,
                  productionDate: p.editorialProductionDate,
                  isRemotionIllustration: segIsIllustration,
                });
              } else {
                // Top contrast scrim
                const topScrimH = Math.round(128 * scaleF);
                const topGrad = ctx.createLinearGradient(0, 0, 0, topScrimH);
                topGrad.addColorStop(0, 'rgba(2, 6, 23, 0.82)');
                topGrad.addColorStop(1, 'rgba(2, 6, 23, 0)');
                ctx.fillStyle = topGrad;
                ctx.fillRect(0, 0, W, topScrimH);

                // Bottom contrast scrim
                const botScrimH = Math.round(235 * scaleF);
                const botGrad = ctx.createLinearGradient(0, H - botScrimH, 0, H);
                botGrad.addColorStop(0, 'rgba(2, 6, 23, 0)');
                botGrad.addColorStop(1, 'rgba(2, 6, 23, 0.92)');
                ctx.fillStyle = botGrad;
                ctx.fillRect(0, H - botScrimH, W, botScrimH);

                // Remotion News-Matched Animated Motion Graphics Layer
                drawRemotionMotionLayer(ctx, {
                  width: W,
                  height: H,
                  frame: exactFrame,
                  totalFrames: Math.max(1, p.totalFrames),
                  localFrame: segLocalFrame,
                  segDurationFrames: seg?.durationFrames || 180,
                  segProgress,
                  theme: exportTheme,
                  accentColor: p.accentColor,
                  isVertical,
                  audioEnergy: p.audioEnergyRef.current || 0,
                });

                // Clean Top Broadcast Strip (HD Scaled)
                const logoLeft = p.showBrandLogo && p.brandLogoPosition === 'top-left';
                const headerX = Math.round((logoLeft ? 128 : 20) * scaleF);
                ctx.fillStyle = exportPalette.primary;
                ctx.fillRect(headerX, Math.round(22 * scaleF), Math.round(5 * scaleF), Math.round(22 * scaleF));
                ctx.fillStyle = '#f8fafc';
                ctx.font = `700 ${Math.round(15 * scaleF)}px sans-serif`;
                ctx.fillText(
                  `WARTAKLIP · ${p.category.toUpperCase()}`,
                  headerX + Math.round(14 * scaleF),
                  Math.round(38 * scaleF),
                );

                // Embedded Brand Logo Watermark (Ruang Kisah Kita — HD Scaled)
                if (p.showBrandLogo && brandLogoImgRef.current) {
                  const logo = brandLogoImgRef.current;
                  const targetH = Math.round((isVertical ? 46 : 44) * scaleF);
                  const aspect = (logo.naturalWidth || 1) / Math.max(1, logo.naturalHeight || 1);
                  const targetW = Math.min(Math.round((isVertical ? 112 : 130) * scaleF), targetH * aspect);
                  const padX = Math.round(8 * scaleF);
                  const padY = Math.round(5 * scaleF);
                  const boxW = targetW + padX * 2;
                  const boxH = targetH + padY * 2;
                  let bx = W - boxW - Math.round(18 * scaleF);
                  let by = Math.round(16 * scaleF);
                  if (p.brandLogoPosition === 'top-left') {
                    bx = Math.round(18 * scaleF);
                    by = Math.round(16 * scaleF);
                  } else if (p.brandLogoPosition === 'bottom-right') {
                    bx = W - boxW - Math.round(18 * scaleF);
                    by = H - Math.round((p.showLowerThird ? 96 : 24) * scaleF) - boxH;
                  }
                  ctx.fillStyle = 'rgba(2, 6, 23, 0.82)';
                  ctx.beginPath();
                  ctx.roundRect(bx, by, boxW, boxH, Math.round(10 * scaleF));
                  ctx.fill();
                  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
                  ctx.lineWidth = Math.max(1, scaleF);
                  ctx.stroke();
                  ctx.drawImage(logo, bx + padX, by + padY, targetW, targetH);
                }

                // Remotion Spring-Animated Key Stat Callout (HD Scaled)
                if (seg?.keyStat) {
                  const statSpring = springValue(segLocalFrame, FPS, {
                    damping: 12,
                    stiffness: 190,
                    delayFrames: 3,
                  });
                  const statText = seg.keyStat.slice(0, 24).toUpperCase();
                  ctx.save();
                  ctx.font = `800 ${Math.round(13 * scaleF)}px sans-serif`;
                  const statW = Math.min(W - Math.round(44 * scaleF), ctx.measureText(statText).width + Math.round(28 * scaleF));
                  const slideX = Math.round(20 * scaleF) - (1 - statSpring) * Math.round(26 * scaleF);
                  ctx.globalAlpha = Math.min(1, statSpring);
                  ctx.fillStyle = exportPalette.primary;
                  ctx.beginPath();
                  ctx.roundRect(slideX, Math.round((isVertical ? 64 : 110) * scaleF), statW, Math.round(30 * scaleF), Math.round(6 * scaleF));
                  ctx.fill();
                  ctx.fillStyle = '#020617';
                  ctx.fillText(statText, slideX + Math.round(14 * scaleF), Math.round((isVertical ? 84 : 130) * scaleF));
                  ctx.restore();
                }

                // Remotion Voiceover-Synced Kinetic Pop Captions (HD Scaled)
                if (seg && p.showCaptions) {
                  const speechRatio =
                    seg.voiceSpeechDurationSec && seg.durationFrames > 0
                      ? Math.min(1, seg.voiceSpeechDurationSec / (seg.durationFrames / FPS))
                      : 1;
                  const chunk = getActiveCaptionChunk(
                    seg.caption,
                    segProgress,
                    isVertical ? 6 : 9,
                    speechRatio,
                  );
                  if (chunk.words.length > 0) {
                    const capBoxY = H - Math.round((p.showLowerThird ? 156 : 102) * scaleF);
                    const capBoxH = Math.round(62 * scaleF);
                    const marginX = Math.round(22 * scaleF);
                    ctx.fillStyle = 'rgba(2, 6, 23, 0.84)';
                    ctx.beginPath();
                    ctx.roundRect(marginX, capBoxY, W - marginX * 2, capBoxH, Math.round(10 * scaleF));
                    ctx.fill();
                    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
                    ctx.lineWidth = Math.max(1, scaleF);
                    ctx.stroke();

                    ctx.font = `700 ${Math.round((isVertical ? 17 : 20) * scaleF)}px sans-serif`;
                    ctx.textBaseline = 'middle';

                    const spaceW = ctx.measureText(' ').width;
                    const wordWidths = chunk.words.map((w) => ctx.measureText(w).width);
                    const totalW =
                      wordWidths.reduce((a, b) => a + b, 0) +
                      Math.max(0, chunk.words.length - 1) * spaceW;
                    let drawX = Math.max(Math.round(34 * scaleF), (W - totalW) / 2);
                    const drawY = capBoxY + capBoxH / 2;

                    chunk.words.forEach((word, idx) => {
                      const isActive = idx === chunk.activeWordIndex;
                      if (isActive) {
                        ctx.fillStyle = exportPalette.primary;
                        ctx.beginPath();
                        ctx.roundRect(
                          drawX - Math.round(5 * scaleF),
                          drawY - Math.round(14 * scaleF),
                          wordWidths[idx] + Math.round(10 * scaleF),
                          Math.round(28 * scaleF),
                          Math.round(6 * scaleF),
                        );
                        ctx.fill();
                        ctx.fillStyle = '#020617';
                      } else {
                        ctx.fillStyle = '#f8fafc';
                      }
                      ctx.fillText(word, drawX, drawY);
                      drawX += wordWidths[idx] + spaceW;
                    });
                    ctx.textBaseline = 'alphabetic';
                  }
                }

                // Remotion Clean Kinetic Headline Ribbon (HD Scaled)
                if (seg && p.showLowerThird && seg.lowerThird.trim()) {
                  const hlSpring = springValue(segLocalFrame, FPS, { damping: 14, stiffness: 170 });
                  const hlH = Math.round(46 * scaleF);
                  const hlY = H - Math.round(72 * scaleF) + (1 - hlSpring) * Math.round(18 * scaleF);
                  const marginX = Math.round(22 * scaleF);
                  ctx.save();
                  ctx.globalAlpha = Math.min(1, hlSpring);
                  ctx.fillStyle = 'rgba(2, 6, 23, 0.9)';
                  ctx.beginPath();
                  ctx.roundRect(marginX, hlY, W - marginX * 2, hlH, Math.round(8 * scaleF));
                  ctx.fill();
                  ctx.fillStyle = exportPalette.primary;
                  ctx.fillRect(marginX, hlY, Math.round(6 * scaleF), hlH);
                  ctx.fillStyle = '#ffffff';
                  ctx.font = `800 ${Math.round((isVertical ? 13 : 15) * scaleF)}px sans-serif`;
                  ctx.fillText(
                    seg.lowerThird.trim().slice(0, isVertical ? 46 : 68),
                    Math.round(38 * scaleF),
                    hlY + Math.round(28 * scaleF),
                  );
                  ctx.restore();
                }
              }
            }

            try {
              canvasVideoTrack?.requestFrame?.();
            } catch {
              // ignore on browsers without requestFrame
            }

            if (elapsedMs < effectiveDurationMs) {
              if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
                const targetNextPerf = frameStartPerf + 1000 / FPS;
                const waitRaf = () => {
                  if (aborted) return;
                  if (performance.now() + 3 >= targetNextPerf) {
                    drawComposite();
                  } else {
                    requestAnimationFrame(waitRaf);
                  }
                };
                requestAnimationFrame(waitRaf);
              } else {
                const renderCostMs = performance.now() - frameStartPerf;
                const nextDelayMs = Math.max(8, Math.min(33, Math.round(1000 / FPS - renderCostMs)));
                window.setTimeout(drawComposite, nextDelayMs);
              }
            } else if (recorder.state !== 'inactive') {
              recorder.stop();
            }
          };
          drawComposite();
        });
      },
    }));

    // Helper: load image (including Gemini AI SVG data URLs) into crisp Three.js texture with cache
    const loadImageTexture = (
      url: string,
      onReady: (tex: THREE.Texture, w: number, h: number) => void,
    ) => {
      if (!url) return;
      const cached = imageTexCacheRef.current.get(url);
      if (cached) {
        onReady(cached.tex, cached.w, cached.h);
        return;
      }

      const isLocalUrl = url.startsWith('data:') || url.startsWith('blob:');
      const isSvg = url.startsWith('data:image/svg+xml') || /\.svg(?:\?|$)/i.test(url);
      const img = new Image();
      if (!isLocalUrl) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => {
        const finalize = () => {
          const natW = img.naturalWidth || 1280;
          const natH = img.naturalHeight || 720;
          let tex: THREE.Texture;

          if (isSvg) {
            // Rasterize SVG artwork onto a crisp HD canvas so WebGL2/SwiftShader uploads cleanly with zero blank frames
            const raster = document.createElement('canvas');
            const aspect = natW / Math.max(1, natH);
            const targetW = aspect < 1 ? 1080 : 1920;
            const targetH = Math.round(targetW / Math.max(0.2, aspect));
            raster.width = targetW;
            raster.height = targetH;
            const rctx = raster.getContext('2d');
            if (rctx) {
              rctx.fillStyle = '#060913';
              rctx.fillRect(0, 0, targetW, targetH);
              rctx.imageSmoothingEnabled = true;
              rctx.imageSmoothingQuality = 'high';
              rctx.drawImage(img, 0, 0, targetW, targetH);
            }
            const cTex = new THREE.CanvasTexture(raster);
            cTex.colorSpace = THREE.SRGBColorSpace;
            cTex.generateMipmaps = false;
            cTex.minFilter = THREE.LinearFilter;
            cTex.magFilter = THREE.LinearFilter;
            cTex.needsUpdate = true;
            tex = cTex;
            imageTexCacheRef.current.set(url, { tex, source: raster, w: targetW, h: targetH });
            onReady(tex, targetW, targetH);
            return;
          }

          tex = new THREE.Texture(img);
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.generateMipmaps = true;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          if (rendererRef.current) {
            tex.anisotropy = rendererRef.current.capabilities.getMaxAnisotropy();
          }
          tex.needsUpdate = true;
          imageTexCacheRef.current.set(url, { tex, source: img, w: natW, h: natH });
          onReady(tex, natW, natH);
        };

        if (isSvg && typeof img.decode === 'function') {
          img.decode().catch(() => {}).finally(finalize);
        } else {
          finalize();
        }
      };
      img.onerror = () => {
        // Keep editorial fallback if remote media unavailable
      };
      img.src = url;
    };

    // Mount Three.js Documentary B-Roll Montage Stage ONCE
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: true,
          alpha: true,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: true,
        });
      } catch {
        setWebglUnavailable(true);
        return;
      }

      const isSoftwareGl = isSoftwareGlContext(renderer.getContext());
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.06;
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      container.innerHTML = '';
      container.appendChild(renderer.domElement);
      rendererRef.current = renderer;

      const scene = new THREE.Scene();
      scene.background = null;
      sceneRef.current = scene;

      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envTexture = pmrem.fromScene(roomEnv, 0.04).texture;
      scene.environment = envTexture;
      roomEnv.dispose();
      pmrem.dispose();

      const camera = new THREE.PerspectiveCamera(
        38,
        Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
        0.1,
        50,
      );
      camera.position.set(0, 0, 5.2);
      camera.lookAt(0, 0, 0);
      cameraRef.current = camera;

      // Subtle architectural lighting for 3D floating source frames & rings
      const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.85);
      scene.add(hemiLight);
      const keyLight = new THREE.DirectionalLight(0xffffff, 1.4);
      keyLight.position.set(3, 4, 5);
      scene.add(keyLight);
      const rimLight = new THREE.DirectionalLight(0xf43f5e, 0.8);
      rimLight.position.set(-3, -2, 2);
      scene.add(rimLight);

      // 1. Deep Ambient Broadcast Grid Plane behind footage
      const backdropTex = createGridBackdropTexture(propsRef.current.studioColor);
      const backdropMat = new THREE.MeshBasicMaterial({ map: backdropTex });
      const backdropMesh = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), backdropMat);
      backdropMesh.position.set(0, 0, -3.5);
      scene.add(backdropMesh);

      // 2. Ambient Cinematic Kinetic Rings (floating gently in Z-depth)
      const pulseRingMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(propsRef.current.accentColor || '#e11d48'),
        emissive: new THREE.Color(propsRef.current.accentColor || '#e11d48'),
        emissiveIntensity: 0.9,
        roughness: 0.25,
        metalness: 0.7,
        transparent: true,
        opacity: 0.42,
      });
      const ringGroup = new THREE.Group();
      const outerRing = new THREE.Mesh(new THREE.TorusGeometry(2.75, 0.012, 10, 64), pulseRingMat);
      const innerRing = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.008, 10, 56), pulseRingMat);
      innerRing.rotation.x = Math.PI * 0.14;
      ringGroup.add(outerRing, innerRing);
      ringGroup.position.set(0, 0, -1.6);
      scene.add(ringGroup);

      // 3. Primary 3D Full-Bleed B-Roll Footage Cinema Stage Group
      const stageRig = new THREE.Group();
      scene.add(stageRig);

      const fallbackTex = createEditorialFallbackTexture(propsRef.current.studioColor);
      const mainPlaneMat = new THREE.MeshBasicMaterial({
        map: fallbackTex,
        toneMapped: false,
      });
      const mainPlaneMesh = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 3.6), mainPlaneMat);
      mainPlaneMesh.position.set(0, 0, 0);
      stageRig.add(mainPlaneMesh);
      stageRig.visible = false;

      // Subtle metallic framing bezel behind main plane (visible on dynamic/split camera angles)
      const mainFrameMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.3,
        metalness: 0.85,
      });
      const mainFrameBack = new THREE.Mesh(new THREE.BoxGeometry(5.72, 3.72, 0.08), mainFrameMat);
      mainFrameBack.position.set(0, 0, -0.06);
      stageRig.add(mainFrameBack);

      // Hide backdrop until first media texture is uploaded so CSS poster is visible from millisecond 0
      backdropMesh.visible = false;

      dynamicRefs.current = {
        mainPlaneMat,
        mainPlaneMesh,
        mainFrameMat,
        backdropMat,
        pulseRingMat,
        fallbackTex,
      };

      let frameId = 0;
      let disposed = false;
      let renderBusy = false;
      let renderDirty = false;
      let lastTime = performance.now();

      const applyMontagePose = (
        timelineSec: number,
        cutProgress: number,
        cutLocalFrame: number,
        cutIndex: number,
        camPreset: CameraPreset,
        dt: number,
        immediate: boolean,
      ) => {
        const p = propsRef.current;

        // Update plane geometry aspect cleanly for 9:16 vs 16:9 full-bleed framing
        const isVert = p.aspectRatio === '9:16';
        const targetPlaneW = isVert ? 2.85 : 5.4;
        const targetPlaneH = isVert ? 4.85 : 3.2;
        mainPlaneMesh.scale.set(targetPlaneW / 5.6, targetPlaneH / 3.6, 1);
        mainFrameBack.scale.set(targetPlaneW / 5.6, targetPlaneH / 3.6, 1);
        currentPlaneAspectRef.current = targetPlaneW / targetPlaneH;

        const motion = computeBackgroundMotionTransform({
          cutProgress,
          cutLocalFrame,
          timelineSec,
          cameraPreset: camPreset,
          cutIndex,
          motionIntensity: p.motionIntensity,
        });
        const camZ = (isVert ? 5.65 : 4.25) + motion.threeCamZOffset;

        if (!immediate && clickImpulseRef.current > 0) {
          clickImpulseRef.current = Math.max(0, clickImpulseRef.current - Math.max(dt, 0.016) * 2.2);
        }

        const targetRotY =
          (immediate ? 0 : pointerRef.current.x * 0.14) + motion.threeRotY;
        const targetRotX = immediate
          ? 0
          : -pointerRef.current.y * 0.09 + clickImpulseRef.current * 0.05;
        const targetRotZ = motion.rotateRad;

        if (immediate) {
          stageRig.rotation.set(targetRotX, targetRotY, targetRotZ);
          stageRig.scale.setScalar(motion.scale);
          camera.position.set(motion.threeCamPanX, motion.threeCamPanY, camZ);
          _currentLookAt.set(motion.threeCamPanX * 0.35, motion.threeCamPanY * 0.35, 0);
          camera.lookAt(_currentLookAt);
        } else {
          stageRig.rotation.y = THREE.MathUtils.damp(stageRig.rotation.y, targetRotY, 6, Math.max(dt, 0.016));
          stageRig.rotation.x = THREE.MathUtils.damp(stageRig.rotation.x, targetRotX, 6, Math.max(dt, 0.016));
          stageRig.rotation.z = THREE.MathUtils.damp(stageRig.rotation.z, targetRotZ, 6, Math.max(dt, 0.016));
          stageRig.scale.setScalar(motion.scale);

          _targetCamPos.set(motion.threeCamPanX, motion.threeCamPanY, camZ);
          _targetLookAt.set(motion.threeCamPanX * 0.35, motion.threeCamPanY * 0.35, 0);
          const dampFactor = 1 - Math.exp(-6 * Math.max(dt, 0.016));
          camera.position.lerp(_targetCamPos, dampFactor);
          _currentLookAt.lerp(_targetLookAt, dampFactor);
          camera.lookAt(_currentLookAt);
        }

        // Ambient rings rotation
        ringGroup.rotation.z = timelineSec * 0.25;
        outerRing.rotation.x = Math.sin(timelineSec * 0.35) * 0.25;

        // Keep VideoTexture synced if active clip is a live HTML5 <video>
        if (activeVideoTexRef.current && activeVideoElRef.current) {
          if (activeVideoElRef.current.readyState >= 2) {
            activeVideoTexRef.current.needsUpdate = true;
          }
        }

        // Keep YouTube animated video clip CanvasTexture smoothly synced to timeline frame
        const anim = animatedClipRef.current;
        if (anim && anim.frames.length > 0) {
          const totalDur = Math.max(0.5, anim.totalDurationSec);
          const loopSec = ((timelineSec % totalDur) + totalDur) % totalDur;
          let acc = 0;
          let idx = 0;
          let localFrac = 0;
          for (let i = 0; i < anim.frames.length; i++) {
            const d = Math.max(0.04, anim.frameDurationsSec[i] || 0.16);
            if (loopSec < acc + d || i === anim.frames.length - 1) {
              idx = i;
              localFrac = Math.max(0, Math.min(1, (loopSec - acc) / d));
              break;
            }
            acc += d;
          }
          const drawKey = `${idx}:${Math.round(localFrac * 8)}`;
          if (anim.lastDrawnKey !== drawKey) {
            anim.lastDrawnKey = drawKey;
            const cur = anim.frames[idx];
            const next = anim.frames[(idx + 1) % anim.frames.length];
            const cw = anim.canvas.width;
            const ch = anim.canvas.height;
            anim.ctx.globalAlpha = 1;
            anim.ctx.drawImage(cur, 0, 0, cw, ch);
            // Smooth temporal crossfade between adjacent YouTube clip frames for fluid 30fps playback
            if (next && next !== cur && localFrac > 0.35) {
              anim.ctx.globalAlpha = Math.min(1, (localFrac - 0.35) / 0.65);
              anim.ctx.drawImage(next, 0, 0, cw, ch);
              anim.ctx.globalAlpha = 1;
            }
            anim.tex.needsUpdate = true;
          }
        }
      };

      const updateMontagePose = (nowMs: number) => {
        const dt = Math.min(0.1, (nowMs - lastTime) / 1000);
        lastTime = nowMs;
        const p = propsRef.current;
        const timelineSec = p.frame / FPS;
        const seg = p.activeSegment?.segment;
        const localFrame = p.activeSegment?.localFrame ?? 0;
        const cutState = seg ? resolveActiveBrollCut(seg, localFrame) : null;
        const cutProgress = cutState?.cutProgress ?? (p.activeSegment?.progress ?? 0);
        const cutLocalFrame = cutState?.cutLocalFrame ?? localFrame;
        const cutIndex = (p.activeSegment?.index ?? 0) + (cutState?.cutIndex ?? 0);
        const cutCam = cutState?.cut.cameraPreset || seg?.cameraPreset || p.cameraPreset;
        const camPreset = p.cameraPreset === 'dynamic' ? cutCam : p.cameraPreset;
        applyMontagePose(timelineSec, cutProgress, cutLocalFrame, cutIndex, camPreset, dt, false);
      };

      syncExportPoseRef.current = ({
        frame: exportFrame,
        cutProgress,
        cutLocalFrame,
        cutIndex,
        cameraPreset,
      }) => {
        applyMontagePose(
          exportFrame / FPS,
          cutProgress,
          cutLocalFrame,
          cutIndex,
          cameraPreset,
          1 / FPS,
          true,
        );
      };

      const afterDraw = (cb: () => void) => {
        if (disposed) return;
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (gl && typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          let polls = 0;
          const poll = () => {
            if (disposed) {
              if (sync) gl.deleteSync(sync);
              return;
            }
            const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (state === gl.UNSIGNALED && polls++ < 25) {
              frameId = window.setTimeout(poll, 5);
            } else {
              if (sync) gl.deleteSync(sync);
              frameId = window.setTimeout(cb, 60);
            }
          };
          frameId = window.setTimeout(poll, 5);
        } else {
          frameId = window.setTimeout(cb, 60);
        }
      };

      const requestRender = () => {
        if (disposed || isRecordingExportRef.current) return;
        if (renderBusy) {
          renderDirty = true;
          return;
        }
        renderBusy = true;
        frameId = requestAnimationFrame(() => {
          if (disposed) return;
          renderDirty = false;
          updateMontagePose(performance.now());
          renderer.render(scene, camera);
          const done = () => {
            renderBusy = false;
            if (disposed) return;
            if (propsRef.current.isPlaying || clickImpulseRef.current > 0.01 || renderDirty) {
              requestRender();
            }
          };
          if (isSoftwareGl) afterDraw(done);
          else done();
        });
      };

      requestRenderFnRef.current = requestRender;

      const handleResize = () => {
        if (!container || disposed) return;
        const w = Math.max(1, container.clientWidth);
        const h = Math.max(1, container.clientHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        requestRender();
      };

      const resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(container);
      handleResize();

      const onContextLost = (e: Event) => {
        e.preventDefault();
        setWebglUnavailable(true);
      };
      const onContextRestored = () => {
        setWebglUnavailable(false);
        requestRender();
      };
      renderer.domElement.addEventListener('webglcontextlost', onContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        resizeObserver.disconnect();
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
        if (activeVideoElRef.current) {
          activeVideoElRef.current.pause();
          activeVideoElRef.current.src = '';
          activeVideoElRef.current = null;
        }
        activeVideoTexRef.current?.dispose();
        if (animatedClipRef.current) {
          animatedClipRef.current.frames.forEach((f) => f.close());
          animatedClipRef.current.tex.dispose();
          animatedClipRef.current = null;
        }
        imageTexCacheRef.current.forEach((item) => item.tex.dispose());
        imageTexCacheRef.current.clear();
        envTexture.dispose();
        backdropTex.dispose();
        fallbackTex.dispose();
        backdropMesh.geometry.dispose();
        backdropMat.dispose();
        outerRing.geometry.dispose();
        innerRing.geometry.dispose();
        pulseRingMat.dispose();
        mainPlaneMesh.geometry.dispose();
        mainPlaneMat.dispose();
        mainFrameBack.geometry.dispose();
        mainFrameMat.dispose();
        renderer.dispose();
      };
    }, []);

    // Sync active scene & sub-cut B-roll footage (non-repeating multi-shot cuts inside every chapter!)
    const activeSeg = props.activeSegment?.segment;
    const activeLocalFrameForCut = props.activeSegment?.localFrame ?? 0;
    const activeCutState = activeSeg
      ? resolveActiveBrollCut(activeSeg, activeLocalFrameForCut)
      : null;
    const isOutroActive = Boolean(props.outroState?.isOutroActive);
    const activeClipUrl = isOutroActive
      ? ''
      : activeCutState?.cut.clipUrl || activeSeg?.clipUrl || '';
    const activeClipPoster = isOutroActive
      ? ''
      : activeCutState?.cut.clipPosterUrl || activeSeg?.clipPosterUrl || '';
    const activeClipType = isOutroActive
      ? 'remotion-illustration'
      : activeCutState?.cut.clipType || activeSeg?.clipType || 'video';

    useEffect(() => {
      const refs = dynamicRefs.current;
      if (!refs.mainPlaneMat) return;
      let cancelled = false;

      const planeAspect = props.aspectRatio === '9:16' ? 2.85 / 4.85 : 5.4 / 3.2;

      // Update colors
      if (refs.pulseRingMat) {
        refs.pulseRingMat.color.set(props.accentColor || '#e11d48');
        refs.pulseRingMat.emissive.set(props.accentColor || '#e11d48');
      }
      if (refs.backdropMat) {
        const oldBg = refs.backdropMat.map;
        const nextBg = createGridBackdropTexture(props.studioColor);
        refs.backdropMat.map = nextBg;
        refs.backdropMat.needsUpdate = true;
        oldBg?.dispose();
      }

      // Immediately show poster/image texture so scene transitions have zero black flash
      const posterOrImage = activeClipType === 'video' ? activeClipPoster : activeClipUrl;
      let followUpTimer: number | null = null;
      if (posterOrImage) {
        loadImageTexture(posterOrImage, (tex, w, h) => {
          if (cancelled || !refs.mainPlaneMat) return;
          applyCoverUv(tex, w, h, planeAspect);
          tex.needsUpdate = true;
          const videoReady =
            activeVideoUrlRef.current === activeClipUrl &&
            Boolean(activeVideoElRef.current && activeVideoElRef.current.readyState >= 2);
          const animReady = animatedClipRef.current?.url === activeClipUrl;
          // Only overwrite if live video or decoded animated clip isn't already painting for this clip
          if (!videoReady && !animReady) {
            refs.mainPlaneMat.map = tex;
            refs.mainPlaneMat.needsUpdate = true;
            if (refs.mainPlaneMesh?.parent) refs.mainPlaneMesh.parent.visible = true;
            if (sceneRef.current) sceneRef.current.background = new THREE.Color('#060913');
            if (rendererRef.current && sceneRef.current && cameraRef.current) {
              rendererRef.current.render(sceneRef.current, cameraRef.current);
            }
            requestRenderFnRef.current?.();
            if (followUpTimer !== null) window.clearTimeout(followUpTimer);
            followUpTimer = window.setTimeout(() => {
              if (!cancelled) requestRenderFnRef.current?.();
            }, 120);
          }
        });
      } else if (refs.fallbackTex) {
        refs.mainPlaneMat.map = refs.fallbackTex;
        refs.mainPlaneMat.needsUpdate = true;
        if (refs.mainPlaneMesh?.parent) refs.mainPlaneMesh.parent.visible = true;
        if (sceneRef.current) sceneRef.current.background = new THREE.Color('#060913');
      }

      // Helper to dispose any previous YouTube animated clip decoder
      const disposeAnimatedClip = () => {
        if (animatedClipRef.current) {
          if (refs.mainPlaneMat && refs.mainPlaneMat.map === animatedClipRef.current.tex) {
            refs.mainPlaneMat.map = refs.fallbackTex ?? null;
            refs.mainPlaneMat.needsUpdate = true;
          }
          animatedClipRef.current.frames.forEach((f) => f.close());
          animatedClipRef.current.tex.dispose();
          animatedClipRef.current = null;
        }
      };

      // Helper to safely detach and dispose any previous HTML5 <video> without triggering texImage2D warnings
      const disposeHtmlVideo = () => {
        if (refs.mainPlaneMat && activeVideoTexRef.current && refs.mainPlaneMat.map === activeVideoTexRef.current) {
          refs.mainPlaneMat.map = refs.fallbackTex ?? null;
          refs.mainPlaneMat.needsUpdate = true;
        }
        if (activeVideoElRef.current) {
          activeVideoElRef.current.pause();
          activeVideoElRef.current.removeAttribute('src');
          activeVideoElRef.current.load();
          activeVideoElRef.current = null;
        }
        activeVideoTexRef.current?.dispose();
        activeVideoTexRef.current = null;
      };

      // If this scene has a real video clip (MP4/WebM OR YouTube moving video clip), load & play it cleanly
      if (activeClipType === 'video' && activeClipUrl) {
        const isYtAnimatedClip = isAnimatedVideoClipUrl(activeClipUrl);

        if (isYtAnimatedClip) {
          // Stop and detach any previous HTML5 <video> cleanly
          disposeHtmlVideo();
          activeVideoUrlRef.current = activeClipUrl;

          if (animatedClipRef.current?.url === activeClipUrl) {
            applyCoverUv(
              animatedClipRef.current.tex,
              animatedClipRef.current.canvas.width,
              animatedClipRef.current.canvas.height,
              planeAspect,
            );
            refs.mainPlaneMat.map = animatedClipRef.current.tex;
            refs.mainPlaneMat.needsUpdate = true;
          } else {
            disposeAnimatedClip();
            // Decode YouTube animated WebP video clip via native WebCodecs ImageDecoder for smooth 30fps playback & MP4 export
            void (async () => {
              try {
                const resp = await fetch(activeClipUrl);
                if (!resp.ok || cancelled) return;
                const arrayBuf = await resp.arrayBuffer();
                if (cancelled) return;

                type BrowserImageDecoder = {
                  tracks: { ready: Promise<void>; selectedTrack?: { frameCount: number } };
                  decode: (opts: { frameIndex: number }) => Promise<{
                    image: VideoFrame & { duration?: number };
                  }>;
                  close: () => void;
                };
                const ImageDecoderCtor = (
                  window as unknown as {
                    ImageDecoder?: new (init: {
                      data: ArrayBuffer;
                      type: string;
                    }) => BrowserImageDecoder;
                  }
                ).ImageDecoder;

                if (!ImageDecoderCtor) return;
                const decoder = new ImageDecoderCtor({
                  data: arrayBuf,
                  type: 'image/webp',
                });
                await decoder.tracks.ready;
                const total = Math.min(48, Math.max(1, decoder.tracks.selectedTrack?.frameCount || 1));
                const frames: ImageBitmap[] = [];
                const durations: number[] = [];

                for (let i = 0; i < total; i++) {
                  if (cancelled) break;
                  try {
                    const result = await decoder.decode({ frameIndex: i });
                    const bmp = await createImageBitmap(result.image);
                    const durSec = result.image.duration
                      ? Math.max(0.06, Math.min(0.6, result.image.duration / 1_000_000))
                      : 0.16;
                    result.image.close();
                    frames.push(bmp);
                    durations.push(durSec);
                  } catch {
                    break;
                  }
                }
                decoder.close();

                if (cancelled || frames.length === 0 || !refs.mainPlaneMat) {
                  frames.forEach((f) => f.close());
                  return;
                }

                const c = document.createElement('canvas');
                c.width = Math.max(640, frames[0].width * 2);
                c.height = Math.max(360, frames[0].height * 2);
                const cctx = c.getContext('2d');
                if (!cctx) {
                  frames.forEach((f) => f.close());
                  return;
                }
                cctx.imageSmoothingEnabled = true;
                cctx.imageSmoothingQuality = 'high';
                cctx.drawImage(frames[0], 0, 0, c.width, c.height);

                const cTex = new THREE.CanvasTexture(c);
                cTex.colorSpace = THREE.SRGBColorSpace;
                cTex.minFilter = THREE.LinearFilter;
                cTex.magFilter = THREE.LinearFilter;
                applyCoverUv(cTex, c.width, c.height, planeAspect);

                disposeAnimatedClip();
                animatedClipRef.current = {
                  url: activeClipUrl,
                  frames,
                  frameDurationsSec: durations,
                  totalDurationSec: durations.reduce((a, b) => a + b, 0),
                  canvas: c,
                  ctx: cctx,
                  tex: cTex,
                  lastDrawnKey: '0:0',
                };

                refs.mainPlaneMat.map = cTex;
                refs.mainPlaneMat.needsUpdate = true;
                if (refs.mainPlaneMesh?.parent) refs.mainPlaneMesh.parent.visible = true;
                if (sceneRef.current) sceneRef.current.background = new THREE.Color('#060913');
                requestRenderFnRef.current?.();
              } catch {
                // Keep HQ YouTube poster cleanly if browser lacks WebCodecs ImageDecoder
              }
            })();
          }
        } else {
          disposeAnimatedClip();
          if (activeVideoUrlRef.current !== activeClipUrl || !activeVideoElRef.current) {
            disposeHtmlVideo();

            const videoEl = document.createElement('video');
            if (!activeClipUrl.startsWith('blob:') && !activeClipUrl.startsWith('data:')) {
              videoEl.crossOrigin = 'anonymous';
            }
            videoEl.muted = true;
            videoEl.loop = true;
            videoEl.playsInline = true;
            videoEl.preload = 'auto';
            videoEl.src = activeClipUrl;
            activeVideoElRef.current = videoEl;
            activeVideoUrlRef.current = activeClipUrl;

            const vTex = new THREE.VideoTexture(videoEl);
            vTex.colorSpace = THREE.SRGBColorSpace;
            vTex.minFilter = THREE.LinearFilter;
            vTex.magFilter = THREE.LinearFilter;
            activeVideoTexRef.current = vTex;

            const onLoaded = () => {
              if (cancelled || !refs.mainPlaneMat || videoEl.readyState < 2) return;
              applyCoverUv(vTex, videoEl.videoWidth || 1280, videoEl.videoHeight || 720, planeAspect);
              refs.mainPlaneMat.map = vTex;
              refs.mainPlaneMat.needsUpdate = true;
              if (refs.mainPlaneMesh?.parent) refs.mainPlaneMesh.parent.visible = true;
              if (sceneRef.current) sceneRef.current.background = new THREE.Color('#060913');
              if (propsRef.current.isPlaying) {
                void videoEl.play().catch(() => {});
              } else {
                // Ensure a crisp real video frame is painted even while paused
                videoEl.pause();
                if (Number.isFinite(videoEl.duration) && videoEl.duration > 0.25 && videoEl.currentTime < 0.05) {
                  try {
                    videoEl.currentTime = 0.1;
                  } catch {
                    // ignore seek guard
                  }
                }
              }
              requestRenderFnRef.current?.();
            };
            const onSeeked = () => {
              if (cancelled || !activeVideoTexRef.current) return;
              activeVideoTexRef.current.needsUpdate = true;
              requestRenderFnRef.current?.();
            };
            videoEl.addEventListener('loadeddata', onLoaded, { once: true });
            videoEl.addEventListener('seeked', onSeeked);
            if (propsRef.current.isPlaying) {
              void videoEl.play().catch(() => {});
            } else {
              videoEl.load();
            }
          } else if (
            activeVideoElRef.current &&
            activeVideoTexRef.current &&
            activeVideoElRef.current.readyState >= 2
          ) {
            applyCoverUv(
              activeVideoTexRef.current,
              activeVideoElRef.current.videoWidth || 1280,
              activeVideoElRef.current.videoHeight || 720,
              planeAspect,
            );
            if (activeVideoElRef.current.readyState >= 2) {
              refs.mainPlaneMat.map = activeVideoTexRef.current;
              refs.mainPlaneMat.needsUpdate = true;
            }
          }
        }
      } else {
        // Scene is AI Visual Image or Remotion Motion Illustration — cleanly detach any previous HTML5 video
        disposeAnimatedClip();
        disposeHtmlVideo();
        activeVideoUrlRef.current = '';
      }

      requestRenderFnRef.current?.();
      return () => {
        cancelled = true;
        if (followUpTimer !== null) window.clearTimeout(followUpTimer);
      };
    }, [
      activeClipUrl,
      activeClipPoster,
      activeClipType,
      props.aspectRatio,
      props.accentColor,
      props.studioColor,
    ]);

    // Sync HTML5 video play/pause with Remotion timeline playback
    useEffect(() => {
      const v = activeVideoElRef.current;
      if (v && activeClipType === 'video') {
        if (props.isPlaying) {
          void v.play().catch(() => {});
        } else {
          v.pause();
        }
      }
      requestRenderFnRef.current?.();
    }, [
      props.frame,
      props.isPlaying,
      props.cameraPreset,
      props.aspectRatio,
      props.motionIntensity,
      activeClipType,
      pulseBoost,
    ]);

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
      pointerRef.current.x = Math.max(-1, Math.min(1, nx));
      pointerRef.current.y = Math.max(-1, Math.min(1, ny));
      requestRenderFnRef.current?.();
    };

    const handlePointerLeave = () => {
      pointerRef.current.x = 0;
      pointerRef.current.y = 0;
      requestRenderFnRef.current?.();
    };

    const handleStageInteract = () => {
      clickImpulseRef.current = 1.0;
      setPulseBoost((n) => n + 1);
      props.onStageClick?.();
    };

    const seg = props.activeSegment?.segment;
    const progress = props.activeSegment?.progress ?? 0;
    const localFrame = props.activeSegment?.localFrame ?? 0;
    const segSpanSec =
      seg &&
      typeof seg.voiceStartSec === 'number' &&
      typeof seg.voiceEndSec === 'number' &&
      seg.voiceEndSec > seg.voiceStartSec
        ? seg.voiceEndSec - seg.voiceStartSec
        : (seg?.durationFrames || 180) / FPS;
    const speechRatio =
      seg?.voiceSpeechDurationSec && segSpanSec > 0.05
        ? Math.max(0.45, Math.min(1, seg.voiceSpeechDurationSec / segSpanSec))
        : 1;
    const activeCaptionText = props.voiceSynced
      ? seg?.narration || seg?.caption || ''
      : seg?.caption || seg?.narration || '';
    const captionChunk = seg
      ? getActiveCaptionChunk(
          activeCaptionText,
          progress,
          props.aspectRatio === '9:16' ? 6 : 9,
          speechRatio,
        )
      : null;

    // Remotion news-matched visual theme, illustration spec & spring kinetics
    const isRemotionIllustration =
      isOutroActive ||
      !seg ||
      activeClipType === 'remotion-illustration' ||
      !activeClipUrl;
    const activeIllustrationSpec = seg
      ? activeCutState?.cut.illustrationSpec ||
        seg.illustrationSpec ||
        buildNarrationIllustrationSpec({
          category: props.category,
          headline: seg.lowerThird,
          narration: seg.narration || seg.caption,
          keyStat: seg.keyStat,
        })
      : null;

    const remotionTheme = detectNewsVisualTheme({
      category: props.category,
      headline: seg?.lowerThird,
      narration: seg?.narration || seg?.caption,
      keyStat: seg?.keyStat,
    });
    const remotionPalette = getRemotionThemePalette(remotionTheme);
    const headlineSpring =
      localFrame === 0
        ? 1
        : springValue(localFrame, FPS, { damping: 14, stiffness: 170 });
    const statSpring =
      localFrame === 0
        ? 1
        : springValue(localFrame, FPS, { damping: 12, stiffness: 190, delayFrames: 2 });
    const captionLift = interpolate(localFrame, [0, 8], [8, 0]);
    const isEn = props.language === 'en';
    const isEditorialRef =
      (props.videoStylePreset || 'editorial-reference') === 'editorial-reference';

    // Render synchronized Editorial Reference overlay, Remotion Motion layer, Pro-Editor transitions, OR Animated Outro Logo
    useEffect(() => {
      const canvas = remotionCanvasRef.current;
      if (!canvas) return;
      const isVert = props.aspectRatio === '9:16';
      const targetW = isVert ? 540 : 960;
      const targetH = isVert ? 960 : 540;
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, targetW, targetH);

      if (isOutroActive && props.outroState) {
        drawAnimatedOutroLogo(ctx, {
          width: targetW,
          height: targetH,
          outroLocalFrame: props.outroState.outroLocalFrame,
          outroDurationFrames: props.outroState.outroDurationFrames,
          outroProgress: props.outroState.outroProgress,
          logoImg: outroLogoImgRef.current,
          tagline: props.outroTagline,
          isEnglish: isEn,
          isVertical: isVert,
        });
        return;
      }

      if (isRemotionIllustration && activeIllustrationSpec) {
        drawRemotionIllustrationScene(ctx, {
          width: targetW,
          height: targetH,
          frame: props.frame,
          localFrame: activeCutState?.cutLocalFrame ?? localFrame,
          segProgress: activeCutState?.cutProgress ?? progress,
          category: props.category,
          spec: activeIllustrationSpec,
          isVertical: isVert,
        });
      }

      drawProEditorTransitionOverlay(ctx, {
        width: targetW,
        height: targetH,
        transition: activeCutState?.cut.transitionIn || seg?.transitionIn || 'zoom-punch',
        cutLocalFrame: activeCutState?.cutLocalFrame ?? localFrame,
        segLocalFrame: localFrame,
        chapterNumber: isEditorialRef ? undefined : seg?.chapterNumber,
        chapterLabel: seg?.label,
        accentColor: remotionPalette.primary,
        isVertical: isVert,
      });

      if (isEditorialRef) {
        drawEditorialReferenceOverlay(ctx, {
          width: targetW,
          height: targetH,
          text: activeCaptionText,
          progress,
          speechRatio,
          segDurationFrames: seg?.durationFrames || 180,
          isVertical: isVert,
          showCaptions: props.showCaptions,
          showBrandLogo: props.showBrandLogo,
          brandLogoImg: brandLogoImgRef.current,
          hashtagPrefix: props.editorialHashtagPrefix,
          hashtagAccent: props.editorialHashtagAccent,
          channelLabel: props.editorialChannelLabel,
          signatureText: props.editorialSignature,
          productionDate: props.editorialProductionDate,
          isRemotionIllustration,
        });
      } else {
        drawRemotionMotionLayer(ctx, {
          width: targetW,
          height: targetH,
          frame: props.frame,
          totalFrames: Math.max(1, props.totalFrames),
          localFrame,
          segDurationFrames: seg?.durationFrames || 180,
          segProgress: progress,
          theme: remotionTheme,
          accentColor: props.accentColor,
          isVertical: isVert,
          audioEnergy: props.audioEnergyRef.current || 0,
        });
      }
    }, [
      props.frame,
      props.totalFrames,
      props.aspectRatio,
      props.accentColor,
      props.audioEnergyRef,
      props.category,
      props.outroState,
      props.outroTagline,
      props.showCaptions,
      props.showBrandLogo,
      props.editorialHashtagPrefix,
      props.editorialHashtagAccent,
      props.editorialChannelLabel,
      props.editorialSignature,
      props.editorialProductionDate,
      isOutroActive,
      isEditorialRef,
      isEn,
      outroLogoReadyTick,
      brandLogoReadyTick,
      fontsReadyTick,
      localFrame,
      progress,
      speechRatio,
      remotionTheme,
      remotionPalette.primary,
      seg?.caption,
      seg?.narration,
      seg?.durationFrames,
      seg?.chapterNumber,
      seg?.label,
      seg?.transitionIn,
      activeCutState?.cutLocalFrame,
      activeCutState?.cutProgress,
      activeCutState?.cut.transitionIn,
      isRemotionIllustration,
      activeIllustrationSpec,
    ]);

    const activeBgmPreset = props.bgmTrackId ? getBgmPresetMeta(props.bgmTrackId) : null;
    const logoOnTopLeft = props.showBrandLogo && props.brandLogoPosition === 'top-left';
    const hdBadge =
      (props.videoQuality || 'fhd1080') === 'fhd1080' ? 'FULL HD 1080P' : 'HD 720P';

    return (
      <div className="bg-slate-950 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
        <div
          className={`relative flex items-center justify-center w-full py-3 px-2 ${
            props.aspectRatio === '9:16' ? 'min-h-[500px]' : 'min-h-[220px] sm:min-h-[410px]'
          }`}
        >
          {/* Aspect-ratio Pro-Editor Documentary HD Video Frame */}
          <div
            data-testid="three-news-stage"
            data-aspect={props.aspectRatio}
            data-mode="pro-editor-hd-video"
            data-video-style={isEditorialRef ? 'editorial-reference' : 'news-broadcast'}
            data-clip-mode={
              isOutroActive
                ? 'outro-logo'
                : isRemotionIllustration
                  ? 'remotion-illustration'
                  : 'media'
            }
            data-outro-active={isOutroActive ? 'true' : 'false'}
            data-cut-index={activeCutState?.cutIndex ?? 0}
            data-cut-total={activeCutState?.totalCuts ?? 1}
            data-illustration-motif={activeIllustrationSpec?.motif || ''}
            data-remotion-theme={remotionTheme}
            data-language={props.language || 'id'}
            data-logo={props.showBrandLogo ? 'visible' : 'hidden'}
            data-voice-synced={props.voiceSynced ? 'true' : 'false'}
            data-frame={props.frame}
            onPointerMove={handlePointerMove}
            onPointerLeave={handlePointerLeave}
            onClick={handleStageInteract}
            role="region"
            aria-label="Panggung Video Berita Remotion & Video Multi-Sumber"
            className={`relative overflow-hidden cursor-pointer select-none bg-black shadow-2xl transition-all duration-200 rounded-md ${
              props.aspectRatio === '9:16'
                ? 'w-[288px] sm:w-[310px] aspect-[9/16]'
                : 'w-full max-w-[740px] aspect-video'
            }`}
          >
            {/* Instant poster/AI image backdrop underneath WebGL canvas so cut transitions have zero black flash */}
            {!isOutroActive &&
              !isRemotionIllustration &&
              (activeClipPoster || (activeClipType === 'image' ? activeClipUrl : '')) && (
                <img
                  src={activeClipPoster || activeClipUrl}
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 w-full h-full object-cover"
                />
              )}

            {/* Isolated WebGL Canvas Mount (Smooth Ken Burns + Varied Multi-Shot HD Video Layer) */}
            <div
              ref={mountRef}
              className={`absolute inset-0 w-full h-full ${
                isOutroActive || isRemotionIllustration ? 'opacity-0 pointer-events-none' : ''
              }`}
            />

            {/* Graceful 2D Fallback if WebGL unavailable */}
            {webglUnavailable && !isOutroActive && !isRemotionIllustration && (
              <div className="absolute inset-0 bg-slate-900">
                {activeClipType === 'video' && activeClipUrl ? (
                  <video
                    src={activeClipUrl}
                    poster={activeClipPoster || undefined}
                    muted
                    loop
                    playsInline
                    autoPlay={props.isPlaying}
                    className="w-full h-full object-cover"
                  />
                ) : (activeClipPoster || activeClipUrl) ? (
                  <img
                    src={activeClipPoster || activeClipUrl}
                    alt={seg?.lowerThird || 'Visual Berita'}
                    className="w-full h-full object-cover opacity-85"
                  />
                ) : null}
              </div>
            )}

            {/* Subtle top & bottom contrast gradients for broadcast readability (hidden in Outro & Editorial Reference mode) */}
            {!isOutroActive && !isEditorialRef && (
              <>
                <div className="pointer-events-none absolute inset-x-0 top-0 h-24 sm:h-28 bg-gradient-to-b from-black/80 via-black/35 to-transparent z-10" />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 sm:h-44 bg-gradient-to-t from-black/90 via-black/48 to-transparent z-10" />
              </>
            )}

            {/* Remotion Motion Graphics, Editorial Reference Typography, Pro-Editor Transitions & Animated Outro Logo Canvas Layer */}
            <canvas
              ref={remotionCanvasRef}
              data-testid="remotion-motion-layer"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 w-full h-full z-[15]"
            />

            {/* Clean Top Bar + Brand Logo Watermark (Broadcast TV mode only — Editorial Reference draws clean transparent logo on Canvas 2D) */}
            {!isOutroActive && !isEditorialRef && (
              <div
                className={`pointer-events-none absolute top-0 inset-x-0 z-20 p-2 sm:p-3 flex items-start justify-between gap-2 ${
                  logoOnTopLeft ? 'flex-row-reverse' : ''
                }`}
              >
                <div className={`min-w-0 ${logoOnTopLeft ? 'text-right' : ''}`}>
                  <div
                    className={`flex items-center gap-1.5 text-[10px] sm:text-[11px] font-bold tracking-wider uppercase text-white ${
                      logoOnTopLeft ? 'justify-end' : ''
                    }`}
                  >
                    <span
                      className="inline-block w-1.5 h-3.5 shrink-0 rounded-sm"
                      style={{ backgroundColor: remotionPalette.primary }}
                    />
                    <span className="truncate">WARTAKLIP</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-100 truncate">{props.category}</span>
                  </div>
                  <div
                    className={`flex items-center gap-1.5 mt-0.5 text-[9px] sm:text-[10px] ${
                      logoOnTopLeft ? 'justify-end' : ''
                    }`}
                  >
                    <span
                      className="font-semibold tracking-wider uppercase"
                      style={{ color: remotionPalette.primary }}
                    >
                      {isEn ? remotionPalette.badgeLabelEn : remotionPalette.badgeLabelId}
                    </span>
                    <span className="text-slate-500">·</span>
                    <span className="font-mono text-slate-300 tabular-nums">
                      {frameToTimecode(props.frame)}
                    </span>
                  </div>
                </div>

                {/* Embedded Ruang Kisah Kita Broadcast Logo (Top-Right or Top-Left) */}
                {props.showBrandLogo &&
                  trimmedLogoUrl &&
                  props.brandLogoPosition !== 'bottom-right' && (
                    <div
                      data-testid="video-brand-logo"
                      className="shrink-0 bg-slate-950/84 border border-white/15 rounded-lg px-2 py-1.5 shadow-lg backdrop-blur-sm"
                    >
                      <img
                        src={trimmedLogoUrl}
                        alt="Logo Ruang Kisah Kita"
                        className="h-7 sm:h-8 w-auto max-w-[96px] sm:max-w-[116px] object-contain block"
                      />
                    </div>
                  )}
              </div>
            )}

            {/* Optional Bottom-Right Brand Logo Position (Broadcast TV mode only) */}
            {!isOutroActive &&
              !isEditorialRef &&
              props.showBrandLogo &&
              trimmedLogoUrl &&
              props.brandLogoPosition === 'bottom-right' && (
                <div
                  data-testid="video-brand-logo"
                  className={`pointer-events-none absolute right-2 sm:right-3 z-20 bg-slate-950/84 border border-white/15 rounded-lg px-2 py-1.5 shadow-lg backdrop-blur-sm ${
                    props.showLowerThird ? 'bottom-[58px] sm:bottom-[68px]' : 'bottom-3'
                  }`}
                >
                  <img
                    src={trimmedLogoUrl}
                    alt="Logo Ruang Kisah Kita"
                    className="h-7 sm:h-8 w-auto max-w-[92px] sm:max-w-[110px] object-contain block"
                  />
                </div>
              )}

            {/* Remotion Spring-Animated Key Stat Callout (Broadcast TV mode only) */}
            {!isOutroActive && !isEditorialRef && seg?.keyStat && (
              <div
                className="pointer-events-none absolute top-[56px] sm:top-[64px] left-2 sm:left-3 z-20"
                style={{
                  opacity: Math.min(1, statSpring),
                  transform: `translateX(${(1 - statSpring) * -18}px) scale(${0.92 + statSpring * 0.08})`,
                }}
              >
                <div
                  className="px-2 sm:px-2.5 py-1 rounded-md text-[10px] sm:text-[11px] font-extrabold tracking-wider text-slate-950 uppercase shadow-lg"
                  style={{
                    backgroundColor: remotionPalette.primary,
                    boxShadow: `0 6px 20px ${remotionPalette.glow}`,
                  }}
                >
                  {seg.keyStat}
                </div>
              </div>
            )}

            {/* Remotion Voiceover-Synced Kinetic Word-Pop Auto Captions (Broadcast TV mode only) */}
            {!isOutroActive && !isEditorialRef && props.showCaptions && captionChunk && captionChunk.words.length > 0 && (
              <div
                className={`pointer-events-none absolute inset-x-2 sm:inset-x-3 z-20 flex justify-center ${
                  props.showLowerThird
                    ? props.aspectRatio === '16:9'
                      ? 'bottom-[54px] sm:bottom-[64px]'
                      : 'bottom-[62px]'
                    : 'bottom-4'
                }`}
                style={{ transform: `translateY(${captionLift}px)` }}
              >
                <div className="bg-slate-950/82 backdrop-blur-sm border border-white/15 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg text-center w-full max-w-[96%] shadow-xl">
                  <p className="text-[11px] sm:text-[14px] font-extrabold leading-relaxed tracking-tight text-white whitespace-normal break-words">
                    {captionChunk.words.map((w, idx) => {
                      const isActive = idx === captionChunk.activeWordIndex;
                      return (
                        <React.Fragment key={`${w}-${idx}`}>
                          {idx > 0 ? ' ' : ''}
                          <span
                            className={`inline-block transition-all duration-100 rounded px-1 ${
                              isActive
                                ? 'text-slate-950 scale-[1.06] shadow-sm'
                                : 'text-white/95'
                            }`}
                            style={
                              isActive
                                ? { backgroundColor: remotionPalette.primary }
                                : undefined
                            }
                          >
                            {w}
                          </span>
                        </React.Fragment>
                      );
                    })}
                  </p>
                </div>
              </div>
            )}

            {/* Remotion Clean Kinetic Headline Ribbon (Broadcast TV mode only) */}
            {!isOutroActive && !isEditorialRef && props.showLowerThird && seg && seg.lowerThird.trim() && (
              <div
                className="pointer-events-none absolute inset-x-2 sm:inset-x-3 bottom-2.5 sm:bottom-3 z-20"
                style={{
                  opacity: Math.min(1, headlineSpring),
                  transform: `translateY(${(1 - headlineSpring) * 14}px)`,
                }}
              >
                <div className="bg-slate-950/90 backdrop-blur-sm border border-white/15 rounded-md overflow-hidden flex items-stretch shadow-lg">
                  <div
                    className="w-1.5 shrink-0"
                    style={{ backgroundColor: remotionPalette.primary }}
                  />
                  <div className="px-2.5 py-1.5 min-w-0 flex-1">
                    <p className="text-[10px] sm:text-[11px] font-extrabold tracking-wide uppercase text-white leading-tight truncate">
                      {seg.lowerThird}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Clean footer strip below the frame */}
        <div className="px-3 py-1.5 bg-slate-900/90 border-t border-slate-800 flex items-center justify-between gap-2 text-[11px] text-slate-400">
          <span className="truncate">
            {isEn ? 'EN Global' : 'ID Indonesia'} · {hdBadge} ·{' '}
            {isOutroActive
              ? 'Outro Animasi Logo Ruang Kisah Kita'
              : isEditorialRef
                ? isEn
                  ? 'Editorial Reference Style'
                  : 'Gaya Referensi Editorial'
                : props.voiceSynced
                  ? isEn
                    ? 'Voiceover synced to captions'
                    : 'Voiceover tersinkronisasi dengan teks'
                  : isEn
                    ? 'Pro Documentary Montage'
                    : 'Montase Editor Profesional'}
            {props.bgmEnabled
              ? ` · BGM: ${activeBgmPreset?.name || 'Custom Audio'}`
              : ''}
          </span>
          <span className="font-mono text-[10px] text-slate-500 shrink-0">
            {isOutroActive
              ? 'outro:logo-animasi'
              : activeCutState && activeCutState.totalCuts > 1
                ? `klip ${activeCutState.cutIndex + 1}/${activeCutState.totalCuts} · ${activeCutState.cut.transitionIn}`
                : isRemotionIllustration
                  ? `remotion:${activeIllustrationSpec?.motif || 'explainer'}`
                  : activeCutState?.cut.transitionIn || seg?.visualLayout || 'fullscreen'}
          </span>
        </div>
      </div>
    );
  },
);
