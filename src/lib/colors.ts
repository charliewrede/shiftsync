/** Relative luminance per WCAG 2.x, or null for an unparseable color. */
function luminance(hex: string): number | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const DARK_TEXT = '#202124';
const DARK_LUM = luminance(DARK_TEXT)!;

/** Pick readable text (white or near-black) for a background color, by WCAG contrast. */
export function textColorFor(hex: string): string {
  const l = luminance(hex);
  if (l === null) return '#ffffff';
  const onWhite = 1.05 / (l + 0.05);
  const onDark = (l + 0.05) / (DARK_LUM + 0.05);
  return onWhite >= onDark ? '#ffffff' : DARK_TEXT;
}
