import { presetColors } from './templates';

/** The preset closest to a color, or "Custom" when none is close. */
export function nearestColor(hex: string): { colorName: string; hex: string } {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [r, g, b] = rgb(hex);
  let best = presetColors[0];
  let bestD = Infinity;
  for (const c of presetColors) {
    const [r2, g2, b2] = rgb(c.hex);
    const d = (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2;
    if (d < bestD) [best, bestD] = [c, d];
  }
  return bestD < 60 ** 2 ? { colorName: best.name, hex: best.hex } : { colorName: 'Custom', hex };
}
