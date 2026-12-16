export function rangeGeometry(min: number, max: number, low: number, high: number, current?: number) {
  if (![min, max, low, high].every(Number.isFinite) || max <= min) return { start: 0, width: 0, marker: undefined };
  const percent = (value: number) => Math.max(0, Math.min(100, (value - min) / (max - min) * 100));
  const start = percent(Math.min(low, high)), end = percent(Math.max(low, high));
  return { start, width: end - start, marker: current !== undefined && Number.isFinite(current) ? percent(current) : undefined };
}

// Deterministic pseudo-random stars avoid jumping positions on React renders.
export function starField(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    x: ((index * 73.13 + 7.41) % 100), y: ((index * 37.71 + 3.17) % 100),
    large: index % 4 === 0, phase: -(index % 8), brightness: (index % 7) / 6
  }));
}
