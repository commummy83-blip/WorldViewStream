import { Compass } from 'lucide-react';
import type { SteerMinimapState } from '../lib/steerMinimap';

interface SteerMinimapOverlayProps {
  state: SteerMinimapState;
}

export function SteerMinimapOverlay({ state }: SteerMinimapOverlayProps) {
  const size = 128;
  const center = size / 2;
  const maxR = center - 12;

  let maxCoord = 14;
  for (const pt of state.trail) {
    const dist = Math.hypot(pt.x, pt.z);
    if (dist > maxCoord) maxCoord = dist;
  }
  const playerDist = Math.hypot(state.x, state.z);
  if (playerDist > maxCoord) maxCoord = playerDist;
  const range = Math.max(18, maxCoord * 1.25);

  const project = (wx: number, wz: number) => ({
    cx: center + (wx / range) * maxR,
    cy: center + (wz / range) * maxR,
  });

  const polylinePoints = state.trail
    .map((pt) => {
      const p = project(pt.x, pt.z);
      return `${p.cx.toFixed(1)},${p.cy.toFixed(1)}`;
    })
    .join(' ');

  const playerPt = project(state.x, state.z);
  const headingDeg = (state.headingRad * 180) / Math.PI;
  const eastMeters = Math.round(state.x);
  const northMeters = Math.round(-state.z);

  return (
    <section
      role="region"
      aria-label="Relative Position Mini-Map"
      className="pointer-events-auto w-[154px] rounded-xl border border-white/15 bg-[#090B0E]/82 p-2.5 text-[#E8ECF2]"
    >
      <div className="mb-1.5 flex items-center justify-between gap-1 text-[11px]">
        <span className="inline-flex items-center gap-1 font-display font-semibold text-[#F4F5F7]">
          <Compass className="h-3.5 w-3.5 text-[#E59A38]" />
          <span>Mini-Map</span>
        </span>
        <span className="font-mono text-[10px] tabular-nums text-[#9BA3B0]">
          {state.steerCount} {state.steerCount === 1 ? 'steer' : 'steers'}
        </span>
      </div>

      <div className="flex justify-center">
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          aria-label="Steer trajectory mini-map canvas"
          className="rounded-full border border-white/15 bg-[#0D1117]"
        >
          <circle cx={center} cy={center} r={maxR * 0.5} stroke="rgba(255,255,255,0.08)" fill="none" />
          <circle cx={center} cy={center} r={maxR} stroke="rgba(255,255,255,0.1)" fill="none" />
          <line x1={center} y1={8} x2={center} y2={size - 8} stroke="rgba(255,255,255,0.06)" />
          <line x1={8} y1={center} x2={size - 8} y2={center} stroke="rgba(255,255,255,0.06)" />

          <text
            x={center}
            y={12}
            textAnchor="middle"
            fill="#8F98A6"
            fontSize="8"
            fontFamily="JetBrains Mono, monospace"
          >
            N
          </text>

          {/* Origin marker */}
          <circle cx={center} cy={center} r="2.6" fill="#64748b" />

          {/* Steer path polyline */}
          {state.trail.length > 1 && (
            <polyline
              points={polylinePoints}
              fill="none"
              stroke="rgba(229,154,56,0.75)"
              strokeWidth="1.6"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {/* Steer command waypoints */}
          {state.trail.map((pt, idx) => {
            if (pt.kind !== 'steer') return null;
            const pos = project(pt.x, pt.z);
            return (
              <circle
                key={`steer-${idx}`}
                cx={pos.cx}
                cy={pos.cy}
                r="2.6"
                fill="#E59A38"
                stroke="#090B0E"
                strokeWidth="0.9"
              />
            );
          })}

          {/* Approximated player position & heading */}
          <g transform={`translate(${playerPt.cx.toFixed(1)}, ${playerPt.cy.toFixed(1)}) rotate(${headingDeg.toFixed(1)})`}>
            <polygon
              points="0,-6.5 4.8,5 0,2.4 -4.8,5"
              fill="#F4F5F7"
              stroke="#090B0E"
              strokeWidth="1"
            />
          </g>
        </svg>
      </div>

      <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] tabular-nums text-[#A9B2BF]">
        <span>
          {northMeters >= 0 ? `N+${northMeters}` : `S${Math.abs(northMeters)}`}m
        </span>
        <span>
          {eastMeters >= 0 ? `E+${eastMeters}` : `W${Math.abs(eastMeters)}`}m
        </span>
      </div>
      {state.lastSteerSummary && (
        <p className="mt-0.5 truncate text-[10px] text-[#E59A38]" title={state.lastSteerSummary}>
          {state.lastSteerSummary}
        </p>
      )}
    </section>
  );
}
