import { useMemo } from 'react';

/**
 * Lightweight inline SVG area sparkline for index & stock cards.
 * Uses a deterministic wave anchored to direction (positive/negative) when history isn't passed.
 */
export function Sparkline({ positive = true, seed = 1, values = null, width = 96, height = 28 }) {
  const { linePath, areaPath } = useMemo(() => {
    const pts =
      Array.isArray(values) && values.length >= 2
        ? values
        : Array.from({ length: 14 }, (_, i) => {
            const t = i / 13;
            const trend = positive ? t * 1.1 : (1 - t) * 1.1;
            const wave =
              Math.sin((i + seed) * 1.45) * 0.22 + Math.cos((i + seed * 2) * 0.9) * 0.14;
            return trend + wave;
          });

    const min = Math.min(...pts);
    const max = Math.max(...pts);
    const span = max - min || 1;
    const pad = 2;

    const coords = pts.map((v, i) => ({
      x: (i / (pts.length - 1)) * width,
      y: pad + ((max - v) / span) * (height - pad * 2)
    }));

    const line = coords
      .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const area = `${line} L ${width} ${height} L 0 ${height} Z`;

    return { linePath: line, areaPath: area };
  }, [positive, seed, values, width, height]);

  const stroke = positive ? '#10b981' : '#f43f5e';
  const fill = positive ? 'rgba(16, 185, 129, 0.14)' : 'rgba(244, 63, 94, 0.14)';

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="overflow-visible shrink-0"
      aria-hidden="true"
    >
      <path d={areaPath} fill={fill} />
      <path d={linePath} fill="none" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
