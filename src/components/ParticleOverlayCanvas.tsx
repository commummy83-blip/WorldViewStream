import React, { useEffect, useRef } from 'react';
import {
  createParticles,
  stepParticles,
  type Particle,
  type ParticleEffectId,
} from '../lib/particleEffects';

interface ParticleOverlayCanvasProps {
  effect: ParticleEffectId;
  active: boolean;
  canvasRef?: React.RefObject<HTMLCanvasElement | null>;
}

export function ParticleOverlayCanvas({
  effect,
  active,
  canvasRef: externalRef,
}: ParticleOverlayCanvasProps) {
  const internalRef = useRef<HTMLCanvasElement | null>(null);
  const resolvedRef = externalRef ?? internalRef;

  useEffect(() => {
    const canvas = resolvedRef.current;
    if (!canvas || !active || effect === 'off') {
      if (canvas) {
        const ctx = canvas.getContext('2d');
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let particles: Particle[] = [];

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      particles = createParticles(effect, width, height);
    };

    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      stepParticles(particles, effect, width, height, dt, elapsed);

      ctx.clearRect(0, 0, width, height);

      if (effect === 'snow') {
        for (let i = 0; i < particles.length; i += 1) {
          const p = particles[i];
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(241, 245, 255, ${p.alpha})`;
          ctx.fill();
        }
      } else if (effect === 'rain') {
        ctx.lineWidth = 1.25;
        ctx.lineCap = 'round';
        for (let i = 0; i < particles.length; i += 1) {
          const p = particles[i];
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.size * 0.16, p.y + p.size);
          ctx.strokeStyle = `rgba(186, 222, 255, ${p.alpha})`;
          ctx.stroke();
        }
      } else if (effect === 'embers') {
        for (let i = 0; i < particles.length; i += 1) {
          const p = particles[i];
          const flicker = 0.72 + 0.28 * Math.sin(elapsed * 5 + p.phase);
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 168, 56, ${p.alpha * flicker})`;
          ctx.fill();

          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 2.2, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 108, 28, ${p.alpha * 0.22 * flicker})`;
          ctx.fill();
        }
      }

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [active, effect, resolvedRef]);

  if (!active || effect === 'off') {
    return null;
  }

  return (
    <canvas
      ref={resolvedRef}
      aria-hidden="true"
      data-particle-effect={effect}
      className="pointer-events-none fixed inset-0 z-[5] h-full w-full"
    />
  );
}
