export function clampOverlayOpacity(value: number | null | undefined, fallback = 78): number {
  const raw = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

export function describeOverlayOpacity(value: number): string {
  const pct = clampOverlayOpacity(value);
  if (pct <= 15) return 'Hampir Transparan';
  if (pct <= 45) return 'Cerah • Foto Jelas';
  if (pct <= 65) return 'Seimbang Terang';
  if (pct <= 85) return 'Ideal • Teks Tajam';
  return 'Pekat • Kontras Tinggi';
}

export function buildBannerOverlayGradient(opacityPercent: number | null | undefined): string {
  const pct = clampOverlayOpacity(opacityPercent);
  const p = pct / 100;

  if (p <= 0) {
    return 'linear-gradient(95deg, rgba(13,38,22,0) 0%, rgba(13,38,22,0) 100%)';
  }

  const leftAlpha = Math.min(0.98, p * 1.16).toFixed(2);
  const midAlpha = Math.min(0.96, p <= 0.78 ? p * 0.72 : 0.56 + ((p - 0.78) / 0.22) * 0.4).toFixed(
    2,
  );
  const rightAlpha = Math.min(
    0.94,
    p <= 0.78 ? p * 0.38 : 0.3 + ((p - 0.78) / 0.22) * 0.64,
  ).toFixed(2);
  const topAlpha = Math.min(0.85, p <= 0.78 ? p * 0.14 : 0.11 + ((p - 0.78) / 0.22) * 0.74).toFixed(
    2,
  );
  const bottomAlpha = Math.min(
    0.95,
    p <= 0.78 ? p * 0.62 : 0.48 + ((p - 0.78) / 0.22) * 0.47,
  ).toFixed(2);

  return `linear-gradient(95deg, rgba(13,38,22,${leftAlpha}) 0%, rgba(13,38,22,${leftAlpha}) 35%, rgba(13,38,22,${midAlpha}) 65%, rgba(13,38,22,${rightAlpha}) 100%), linear-gradient(180deg, rgba(13,38,22,${topAlpha}) 0%, rgba(13,38,22,${bottomAlpha}) 100%)`;
}
