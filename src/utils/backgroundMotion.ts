import type { CameraPreset } from '../types';

export interface BackgroundMotionInput {
  /** Normalized progress within the active scene or B-roll sub-cut (0..1). */
  cutProgress: number;
  /** Local frame index within the active scene or B-roll sub-cut (0..N). */
  cutLocalFrame: number;
  /** Absolute timeline time in seconds (`frame / FPS`). */
  timelineSec: number;
  /** Active camera preset for this cut/segment. */
  cameraPreset: CameraPreset;
  /** Cut index (used to alternate pan & zoom directions so consecutive cuts feel alive). */
  cutIndex: number;
  /** User-configurable motion intensity (0..100, default ~65). */
  motionIntensity: number;
}

export interface BackgroundMotionTransform {
  /** Final cover scale applied to the image (>= safe minimum so borders never show). */
  scale: number;
  /** Horizontal pan offset as fraction of viewport width (-0.06..+0.06). */
  panNormX: number;
  /** Vertical pan offset as fraction of viewport height (-0.04..+0.04). */
  panNormY: number;
  /** Subtle cinematic rotation in radians. */
  rotateRad: number;
  /** Entrance zoom-punch delta decaying over the first 12 frames of each cut. */
  cutPunchScale: number;
  /** Matching Three.js camera pan/rotation values so live preview matches MP4 export. */
  threeCamPanX: number;
  threeCamPanY: number;
  threeCamZOffset: number;
  threeRotY: number;
}

/**
 * Pure, deterministic Ken Burns + cinematic drift calculator.
 * Computes exact per-frame scale, pan, and tilt solely from timeline coordinates
 * so exported MP4/WebM frames always animate smoothly even when preview playback
 * is paused, throttled, or running in a background browser tab.
 */
export function computeBackgroundMotionTransform(
  input: BackgroundMotionInput,
): BackgroundMotionTransform {
  const p = Math.max(0, Math.min(1, Number.isFinite(input.cutProgress) ? input.cutProgress : 0));
  const localFrame = Math.max(0, Number.isFinite(input.cutLocalFrame) ? input.cutLocalFrame : 0);
  const t = Math.max(0, Number.isFinite(input.timelineSec) ? input.timelineSec : 0);
  const intensity = Math.max(
    0.25,
    Math.min(1.5, (Number.isFinite(input.motionIntensity) ? input.motionIntensity : 65) / 65),
  );
  const idx = Math.max(0, Math.floor(input.cutIndex || 0));
  const dir = idx % 2 === 0 ? 1 : -1;
  const zoomOutMode = idx % 3 === 2;

  // Smooth S-curve blended with linear progress so motion starts immediately and never stalls
  const smoothP = p * 0.65 + (p * p * (3 - 2 * p)) * 0.35;

  // Crisp pro-editor entrance punch on frames 0..12
  const punchT = Math.max(0, Math.min(1, localFrame / 12));
  const cutPunchScale = Math.pow(1 - punchT, 3) * 0.085;

  let baseZoom = 1.09 + smoothP * 0.16 * intensity;
  let panNormX = (smoothP - 0.5) * 0.072 * intensity * dir;
  let panNormY = Math.sin(smoothP * Math.PI) * 0.022 * intensity * -dir;
  let rotateRad = 0;
  let threeCamZOffset = 0;

  if (input.cameraPreset === 'closeup') {
    baseZoom = zoomOutMode
      ? 1.26 - smoothP * 0.14 * intensity
      : 1.12 + smoothP * 0.16 * intensity;
    panNormX = (smoothP - 0.5) * 0.068 * intensity * dir;
    panNormY = (smoothP - 0.5) * -0.026 * intensity;
    rotateRad = Math.sin(smoothP * Math.PI) * 0.01 * intensity * dir;
    threeCamZOffset = -0.42;
  } else if (input.cameraPreset === 'wide') {
    baseZoom = zoomOutMode
      ? 1.16 - smoothP * 0.08 * intensity
      : 1.07 + smoothP * 0.1 * intensity;
    panNormX = (smoothP - 0.5) * 0.074 * intensity * dir;
    panNormY = Math.sin(smoothP * Math.PI) * 0.018 * intensity;
    rotateRad = 0;
    threeCamZOffset = 0.35;
  } else if (input.cameraPreset === 'medium') {
    baseZoom = 1.06 + smoothP * 0.1 * intensity;
    panNormX = (smoothP - 0.5) * 0.038 * intensity * dir;
    panNormY = Math.sin(smoothP * Math.PI) * 0.014 * intensity;
    rotateRad = 0;
  } else {
    // 'dynamic' (default): rich Ken Burns zoom + pan + subtle floating camera sway
    baseZoom = zoomOutMode
      ? 1.24 - smoothP * 0.13 * intensity
      : 1.09 + smoothP * 0.16 * intensity;
    panNormX =
      (smoothP - 0.5) * 0.07 * intensity * dir +
      Math.sin(t * 0.65 + idx * 0.9) * 0.012 * intensity;
    panNormY =
      Math.sin(smoothP * Math.PI) * 0.024 * intensity * -dir +
      Math.cos(t * 0.48 + idx * 0.7) * 0.008 * intensity;
    rotateRad = Math.sin(t * 0.55 + idx * 1.1) * 0.014 * intensity;
  }

  // Mathematically guarantee zero black borders on both 16:9 and 9:16 after pan + rotation
  const cosR = Math.abs(Math.cos(rotateRad));
  const sinR = Math.abs(Math.sin(rotateRad));
  const rotEnvelope = cosR + sinR * 1.78;
  const minSafeScale =
    Math.max(1 + Math.abs(panNormX) * 2, 1 + Math.abs(panNormY) * 2) * rotEnvelope + 0.02;

  const scale = Math.max(minSafeScale, baseZoom + cutPunchScale);

  // Matching Three.js world-space pan/rotation so live preview matches exported MP4 motion
  const threeCamPanX = -panNormX * 3.8;
  const threeCamPanY = panNormY * 2.8;
  const threeRotY =
    input.cameraPreset === 'dynamic'
      ? Math.sin(t * 0.55 + idx * 1.1) * 0.055 * intensity
      : (smoothP - 0.5) * 0.025 * intensity * dir;

  return {
    scale,
    panNormX,
    panNormY,
    rotateRad,
    cutPunchScale,
    threeCamPanX,
    threeCamPanY,
    threeCamZOffset,
    threeRotY,
  };
}

/**
 * Draws a high-resolution image directly onto a 2D export canvas with crisp
 * full-bleed cover framing and deterministic Ken Burns zoom, pan, tilt, and
 * subtle studio atmospheric light drift.
 */
export function drawAnimatedBackgroundImage2D(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  canvasWidth: number,
  canvasHeight: number,
  transform: BackgroundMotionTransform,
  timelineSec: number,
): void {
  const sw = Math.max(1, sourceWidth);
  const sh = Math.max(1, sourceHeight);
  const cw = Math.max(1, canvasWidth);
  const ch = Math.max(1, canvasHeight);

  ctx.fillStyle = '#060913';
  ctx.fillRect(0, 0, cw, ch);

  const coverScale = Math.max(cw / sw, ch / sh);
  const drawW = sw * coverScale;
  const drawH = sh * coverScale;

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(
    cw * 0.5 + transform.panNormX * cw,
    ch * 0.5 + transform.panNormY * ch,
  );
  if (Math.abs(transform.rotateRad) > 0.0001) {
    ctx.rotate(transform.rotateRad);
  }
  ctx.scale(transform.scale, transform.scale);
  ctx.drawImage(source, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
  ctx.restore();

  // Subtle moving ambient light sweep so even dark/minimal stills feel alive & cinematic
  const sweepPhase = (Math.sin(timelineSec * 0.55) + 1) * 0.5;
  const lightX = cw * (0.18 + sweepPhase * 0.64);
  const lightY = ch * (0.22 + Math.cos(timelineSec * 0.35) * 0.14);
  const lightRadius = Math.max(cw, ch) * 0.62;
  const lightGrad = ctx.createRadialGradient(lightX, lightY, 0, lightX, lightY, lightRadius);
  lightGrad.addColorStop(0, 'rgba(255, 255, 255, 0.055)');
  lightGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.012)');
  lightGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.save();
  ctx.fillStyle = lightGrad;
  ctx.fillRect(0, 0, cw, ch);
  ctx.restore();
}
