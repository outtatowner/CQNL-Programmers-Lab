import { useEffect, useRef } from 'react';

interface ManifoldBackdrop5dProps {
  theme: 'light' | 'dark';
}

// 16 vertices & 32 edges of the unit 4D tesseract {-1, +1}^4 (shared 5D->1D landing math)
const TESSERACT_VERTS: ReadonlyArray<[number, number, number, number]> = Array.from(
  { length: 16 },
  (_, i) => [
    i & 1 ? 1 : -1,
    i & 2 ? 1 : -1,
    i & 4 ? 1 : -1,
    i & 8 ? 1 : -1,
  ]
);

const TESSERACT_EDGES: ReadonlyArray<[number, number]> = (() => {
  const edges: Array<[number, number]> = [];
  for (let i = 0; i < 16; i += 1) {
    for (let bit = 0; bit < 4; bit += 1) {
      const j = i | (1 << bit);
      if (j !== i) edges.push([i, j]);
    }
  }
  return edges;
})();

/**
 * Lightweight animated 5D->1D Tesseract manifold backdrop echoing the landing page.
 * Pure ambient layer (pointer-events-none) honoring prefers-reduced-motion.
 */
export function ManifoldBackdrop5d({ theme }: ManifoldBackdrop5dProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId: number | null = null;
    let width = 1280;
    let height = 720;
    let disposed = false;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawFrame = (tSec: number) => {
      ctx.clearRect(0, 0, width, height);
      const isDark = theme === 'dark';

      // Subtle radial glow
      const cx = width * 0.5;
      const cy = height * 0.52;
      const grad = ctx.createRadialGradient(cx, cy, 40, cx, cy, Math.max(width, height) * 0.62);
      if (isDark) {
        grad.addColorStop(0, 'rgba(14, 165, 233, 0.10)');
        grad.addColorStop(0.5, 'rgba(16, 185, 129, 0.04)');
        grad.addColorStop(1, 'rgba(11, 15, 23, 0)');
      } else {
        grad.addColorStop(0, 'rgba(14, 165, 233, 0.09)');
        grad.addColorStop(0.5, 'rgba(99, 102, 241, 0.04)');
        grad.addColorStop(1, 'rgba(241, 245, 249, 0)');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Project rotating 4D tesseract -> 3D -> 2D
      const aXW = tSec * 0.18;
      const aYZ = tSec * 0.13;
      const aXZ = tSec * 0.09;
      const cXW = Math.cos(aXW);
      const sXW = Math.sin(aXW);
      const cYZ = Math.cos(aYZ);
      const sYZ = Math.sin(aYZ);
      const cXZ = Math.cos(aXZ);
      const sXZ = Math.sin(aXZ);

      const scale = Math.min(width, height) * 0.34;
      const pts: Array<[number, number, number]> = TESSERACT_VERTS.map(([x0, y0, z0, w0]) => {
        const x1 = x0 * cXW - w0 * sXW;
        const w1 = x0 * sXW + w0 * cXW;
        const y1 = y0 * cYZ - z0 * sYZ;
        const z1 = y0 * sYZ + z0 * cYZ;
        const x2 = x1 * cXZ - z1 * sXZ;
        const z2 = x1 * sXZ + z1 * cXZ;
        const persp4 = 2.6 / (2.6 - w1 * 0.55);
        const px3 = x2 * persp4;
        const py3 = y1 * persp4;
        const pz3 = z2 * persp4;
        const persp3 = 3.2 / (3.2 - pz3 * 0.35);
        return [cx + px3 * scale * persp3, cy + py3 * scale * persp3, w1];
      });

      ctx.lineWidth = 1;
      for (const [i, j] of TESSERACT_EDGES) {
        const p1 = pts[i];
        const p2 = pts[j];
        const depth = (p1[2] + p2[2] + 2) / 4;
        const alpha = isDark ? 0.11 + depth * 0.16 : 0.09 + depth * 0.14;
        ctx.strokeStyle =
          (i ^ j) === 8
            ? `rgba(16, 185, 129, ${alpha})`
            : `rgba(14, 165, 233, ${alpha})`;
        ctx.beginPath();
        ctx.moveTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.stroke();
      }

      // 1D quadbit fold scanline band at bottom
      const yLine = height - 18;
      ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(71, 85, 105, 0.12)';
      ctx.beginPath();
      ctx.moveTo(24, yLine);
      ctx.lineTo(width - 24, yLine);
      ctx.stroke();

      const dots = 16;
      for (let k = 0; k < dots; k += 1) {
        const x = 24 + ((width - 48) * k) / (dots - 1);
        const pulse = 0.5 + 0.5 * Math.sin(tSec * 1.4 + k * 0.55);
        ctx.fillStyle = isDark
          ? `rgba(56, 189, 248, ${0.14 + pulse * 0.25})`
          : `rgba(14, 165, 233, ${0.12 + pulse * 0.22})`;
        ctx.beginPath();
        ctx.arc(x, yLine, 1.5 + pulse * 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    resize();
    drawFrame(0.6);

    const onResize = () => {
      resize();
      if (reduceMotion) drawFrame(0.6);
    };
    window.addEventListener('resize', onResize);

    if (!reduceMotion) {
      const t0 = performance.now();
      let lastDraw = 0;
      const tick = (now: number) => {
        if (disposed) return;
        if (now - lastDraw >= 50) {
          lastDraw = now;
          drawFrame((now - t0) / 1000);
        }
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      window.removeEventListener('resize', onResize);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [theme]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
}
