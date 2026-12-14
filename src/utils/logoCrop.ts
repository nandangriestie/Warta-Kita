/**
 * Trims excessive transparent padding around PNG/WebP brand logos so
 * broadcast watermarks render large, crisp, and legible inside video corners
 * without wasted empty margins.
 */

const trimmedCache = new Map<string, { dataUrl: string; width: number; height: number }>();

export function loadTrimmedLogo(
  url: string,
): Promise<{ img: HTMLImageElement; dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    if (!url) {
      reject(new Error('Empty logo URL'));
      return;
    }

    const cached = trimmedCache.get(url);
    if (cached) {
      const cachedImg = new Image();
      cachedImg.onload = () =>
        resolve({
          img: cachedImg,
          dataUrl: cached.dataUrl,
          width: cached.width,
          height: cached.height,
        });
      cachedImg.onerror = () => reject(new Error('Failed to load cached logo'));
      cachedImg.src = cached.dataUrl;
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        // Sample onto a fast working canvas (max 512px) to detect tight non-transparent bounds
        const maxSample = 512;
        const scale = Math.min(1, maxSample / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const sw = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
        const sh = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

        const scanCanvas = document.createElement('canvas');
        scanCanvas.width = sw;
        scanCanvas.height = sh;
        const sctx = scanCanvas.getContext('2d', { willReadFrequently: true });
        if (!sctx) {
          resolve({ img, dataUrl: url, width: img.naturalWidth, height: img.naturalHeight });
          return;
        }
        sctx.drawImage(img, 0, 0, sw, sh);
        const pixels = sctx.getImageData(0, 0, sw, sh).data;

        let minX = sw;
        let minY = sh;
        let maxX = -1;
        let maxY = -1;

        for (let y = 0; y < sh; y++) {
          for (let x = 0; x < sw; x++) {
            const alpha = pixels[(y * sw + x) * 4 + 3];
            if (alpha > 16) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }

        if (maxX <= minX || maxY <= minY) {
          resolve({ img, dataUrl: url, width: img.naturalWidth, height: img.naturalHeight });
          return;
        }

        // Map sample bounds back to full-res source pixels with a tiny 2% breathing pad
        const padX = Math.max(2, Math.round((maxX - minX) * 0.03));
        const padY = Math.max(2, Math.round((maxY - minY) * 0.04));
        const sx = Math.max(0, Math.floor((minX - padX) / scale));
        const sy = Math.max(0, Math.floor((minY - padY) / scale));
        const ex = Math.min(img.naturalWidth, Math.ceil((maxX + padX + 1) / scale));
        const ey = Math.min(img.naturalHeight, Math.ceil((maxY + padY + 1) / scale));
        const cropW = Math.max(1, ex - sx);
        const cropH = Math.max(1, ey - sy);

        // Export a crisp hi-DPI trimmed PNG (max width 480px)
        const outScale = Math.min(1, 480 / Math.max(cropW, cropH));
        const outW = Math.max(1, Math.round(cropW * outScale));
        const outH = Math.max(1, Math.round(cropH * outScale));

        const outCanvas = document.createElement('canvas');
        outCanvas.width = outW;
        outCanvas.height = outH;
        const octx = outCanvas.getContext('2d');
        if (!octx) {
          resolve({ img, dataUrl: url, width: img.naturalWidth, height: img.naturalHeight });
          return;
        }
        octx.drawImage(img, sx, sy, cropW, cropH, 0, 0, outW, outH);
        const dataUrl = outCanvas.toDataURL('image/png');
        trimmedCache.set(url, { dataUrl, width: outW, height: outH });

        const trimmedImg = new Image();
        trimmedImg.onload = () =>
          resolve({ img: trimmedImg, dataUrl, width: outW, height: outH });
        trimmedImg.onerror = () =>
          resolve({ img, dataUrl: url, width: img.naturalWidth, height: img.naturalHeight });
        trimmedImg.src = dataUrl;
      } catch {
        resolve({ img, dataUrl: url, width: img.naturalWidth, height: img.naturalHeight });
      }
    };
    img.onerror = () => reject(new Error('Failed to load brand logo'));
    img.src = url;
  });
}
