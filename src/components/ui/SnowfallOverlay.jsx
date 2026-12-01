import { useEffect, useRef } from 'react';
import { useTheme } from '../../context/ThemeContext';

/**
 * Full-viewport canvas snowfall rendered only while the Christmas theme is
 * active. Respects reduced-motion preferences and pauses when hidden.
 */
export default function SnowfallOverlay() {
  const { isChristmas } = useTheme();
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!isChristmas || typeof window === 'undefined') return undefined;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (
      motionQuery.matches ||
      document.documentElement.classList.contains('muvi-motion-paused')
    ) {
      return undefined;
    }

    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let animationId = 0;
    let lastTime = performance.now();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();

    const flakeCount = Math.min(95, Math.max(38, Math.round(width / 16)));
    const flakes = Array.from({ length: flakeCount }, (_, i) => {
      // Mix distant fine snow with softer foreground bokeh flakes
      const isForeground = i % 7 === 0;
      const radius = isForeground
        ? 2.8 + Math.random() * 2.2
        : 0.9 + Math.random() * 2.0;
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        radius,
        speedY: isForeground
          ? 34 + Math.random() * 28
          : 18 + Math.random() * 26,
        driftSpeed: 0.5 + Math.random() * 1.1,
        driftAmp: isForeground ? 18 + Math.random() * 16 : 8 + Math.random() * 12,
        phase: Math.random() * Math.PI * 2,
        opacity: isForeground
          ? 0.28 + Math.random() * 0.25
          : 0.35 + Math.random() * 0.5,
        soft: isForeground,
      };
    });

    const tick = (now) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      if (
        !document.hidden &&
        !document.documentElement.classList.contains('muvi-motion-paused')
      ) {
        ctx.clearRect(0, 0, width, height);

        for (let i = 0; i < flakes.length; i += 1) {
          const f = flakes[i];
          f.y += f.speedY * dt;
          f.phase += f.driftSpeed * dt;
          const drawX = f.x + Math.sin(f.phase) * f.driftAmp;

          if (f.y - f.radius > height) {
            f.y = -f.radius * 2;
            f.x = Math.random() * width;
          }

          if (f.soft) {
            const grad = ctx.createRadialGradient(
              drawX,
              f.y,
              0,
              drawX,
              f.y,
              f.radius * 1.9,
            );
            grad.addColorStop(0, `rgba(240, 249, 255, ${f.opacity})`);
            grad.addColorStop(1, 'rgba(240, 249, 255, 0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(drawX, f.y, f.radius * 1.9, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillStyle = `rgba(248, 251, 255, ${f.opacity})`;
            ctx.beginPath();
            ctx.arc(drawX, f.y, f.radius, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      animationId = window.requestAnimationFrame(tick);
    };

    animationId = window.requestAnimationFrame(tick);
    window.addEventListener('resize', resize);

    return () => {
      window.cancelAnimationFrame(animationId);
      window.removeEventListener('resize', resize);
    };
  }, [isChristmas]);

  if (!isChristmas) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[95]"
    />
  );
}
