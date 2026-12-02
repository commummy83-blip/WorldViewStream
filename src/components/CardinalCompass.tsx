import { computeCompassOrientation } from '../lib/hudNavigation';

interface CardinalCompassProps {
  headingRad: number;
}

const CARDINAL_POINTS = [
  { label: 'N', angleDeg: 0, x: 38, y: 15, accent: true },
  { label: 'E', angleDeg: 90, x: 61, y: 38, accent: false },
  { label: 'S', angleDeg: 180, x: 38, y: 61, accent: false },
  { label: 'W', angleDeg: 270, x: 15, y: 38, accent: false },
] as const;

const DEGREE_TICKS = Array.from({ length: 24 }, (_, idx) => {
  const angleDeg = idx * 15;
  const isCardinal = angleDeg % 90 === 0;
  const isIntercardinal = angleDeg % 45 === 0 && !isCardinal;
  const rad = (angleDeg * Math.PI) / 180;
  const outerR = 34;
  const innerR = isCardinal ? 28.5 : isIntercardinal ? 30 : 31.8;
  return {
    angleDeg,
    isCardinal,
    isIntercardinal,
    x1: 38 + Math.sin(rad) * innerR,
    y1: 38 - Math.cos(rad) * innerR,
    x2: 38 + Math.sin(rad) * outerR,
    y2: 38 - Math.cos(rad) * outerR,
  };
});

export function CardinalCompass({ headingRad }: CardinalCompassProps) {
  const orientation = computeCompassOrientation(headingRad);
  const dialRot = orientation.dialRotationDeg.toFixed(2);
  const counterRot = (-orientation.dialRotationDeg).toFixed(2);
  const formattedBearing = `${String(orientation.bearingDeg).padStart(3, '0')}°`;

  return (
    <section
      role="region"
      aria-label={`Cardinal Direction Compass: Facing ${orientation.cardinal} ${formattedBearing}`}
      data-testid="cardinal-compass"
      data-cardinal={orientation.cardinal}
      data-heading-deg={orientation.bearingDeg}
      className="pointer-events-auto inline-flex items-center gap-3 rounded-xl border border-white/15 bg-[#090B0E]/85 px-3 py-2 text-[#F4F5F7]"
    >
      <div className="relative h-[76px] w-[76px] shrink-0">
        <svg
          width="76"
          height="76"
          viewBox="0 0 76 76"
          aria-hidden="true"
          className="block overflow-visible"
        >
          {/* Outer housing ring */}
          <circle
            cx="38"
            cy="38"
            r="36"
            fill="#0D1117"
            stroke="rgba(255,255,255,0.16)"
            strokeWidth="1.2"
          />
          <circle
            cx="38"
            cy="38"
            r="24"
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="1"
          />

          {/* Rotating compass dial driven by camera heading */}
          <g
            data-testid="cardinal-compass-dial"
            style={{
              transform: `rotate(${dialRot}deg)`,
              transformOrigin: '38px 38px',
              transition: 'transform 110ms linear',
            }}
          >
            {DEGREE_TICKS.map((tick) => (
              <line
                key={tick.angleDeg}
                x1={tick.x1.toFixed(2)}
                y1={tick.y1.toFixed(2)}
                x2={tick.x2.toFixed(2)}
                y2={tick.y2.toFixed(2)}
                stroke={
                  tick.angleDeg === 0
                    ? '#E59A38'
                    : tick.isCardinal
                      ? 'rgba(244,245,247,0.78)'
                      : tick.isIntercardinal
                        ? 'rgba(244,245,247,0.42)'
                        : 'rgba(255,255,255,0.18)'
                }
                strokeWidth={tick.isCardinal ? '1.6' : '1'}
                strokeLinecap="round"
              />
            ))}

            {/* North needle pointer on the dial */}
            <polygon
              points="38,24 41.2,38 38,35.6 34.8,38"
              fill="#E59A38"
              opacity="0.92"
            />
            <polygon
              points="38,52 40.6,38 38,40 35.4,38"
              fill="rgba(255,255,255,0.22)"
            />

            {/* Cardinal letters counter-rotated to remain upright */}
            {CARDINAL_POINTS.map((pt) => (
              <text
                key={pt.label}
                x={pt.x}
                y={pt.y}
                textAnchor="middle"
                dominantBaseline="central"
                fill={pt.accent ? '#E59A38' : '#E8ECF2'}
                fontFamily="Chakra Petch, system-ui, sans-serif"
                fontWeight="700"
                fontSize={pt.accent ? '10.5' : '9'}
                style={{
                  transform: `rotate(${counterRot}deg)`,
                  transformOrigin: `${pt.x}px ${pt.y}px`,
                  transition: 'transform 110ms linear',
                }}
              >
                {pt.label}
              </text>
            ))}
          </g>

          {/* Center hub */}
          <circle cx="38" cy="38" r="2.3" fill="#F4F5F7" stroke="#090B0E" strokeWidth="1" />

          {/* Fixed camera-forward lubber marker at top 12 o'clock */}
          <polygon
            points="38,6.5 34.2,0.5 41.8,0.5"
            fill="#E59A38"
            stroke="#090B0E"
            strokeWidth="0.9"
          />
        </svg>
      </div>

      <div className="flex min-w-[54px] flex-col">
        <span className="text-[10px] font-medium uppercase tracking-wider text-[#8F98A6]">
          Heading
        </span>
        <span className="font-display text-xl font-bold leading-tight text-[#E59A38]">
          {orientation.cardinal}
        </span>
        <span className="font-mono text-xs font-semibold tabular-nums text-[#E8ECF2]">
          {formattedBearing}
        </span>
      </div>
    </section>
  );
}
