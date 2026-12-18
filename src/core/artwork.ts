import type { GenerationRecipe } from './types';

function hashSeed(input: string | number): number {
  const str = String(input);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1337;
}

function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function normalizeHexPalette(
  palette: readonly string[] | undefined,
  fallback: readonly string[] = ['#15161b', '#232836', '#f5a623', '#ffd166', '#4ecdc4'],
): readonly string[] {
  const valid = (palette ?? [])
    .map((c) => c.trim())
    .filter((c) => /^#[0-9a-fA-F]{6}$/.test(c));
  if (valid.length >= 4) return valid.slice(0, 6);
  const merged = [...valid];
  for (const item of fallback) {
    if (merged.length >= 5) break;
    if (!merged.includes(item)) merged.push(item);
  }
  return merged;
}

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Generates crisp procedural SVG artwork data URLs for the 4 starter gallery pieces
 * and any custom/AI-directed recipe so thumbnails and base layers render deterministically
 * offline with zero external image dependencies.
 */
export function buildProceduralSvgMarkup(options: {
  readonly proceduralKey?: string;
  readonly title: string;
  readonly palette?: readonly string[];
  readonly seed: number;
  readonly width?: number;
  readonly height?: number;
}): string {
  const w = Math.max(256, Math.min(1024, Math.round(options.width ?? 512)));
  const h = Math.max(256, Math.min(1024, Math.round(options.height ?? 512)));
  const key = options.proceduralKey;

  if (key === 'bioluminescent-terrarium') {
    return buildBioluminescentTerrariumSvg(w, h);
  }
  if (key === 'brutalist-rain-station') {
    return buildBrutalistRainStationSvg(w, h);
  }
  if (key === 'ceramic-tea-still-life') {
    return buildCeramicTeaStillLifeSvg(w, h);
  }
  if (key === 'paper-cut-alpine-map') {
    return buildPaperCutAlpineMapSvg(w, h);
  }

  return buildPaletteStudioArtworkSvg({
    title: options.title,
    palette: normalizeHexPalette(options.palette),
    seed: options.seed,
    width: w,
    height: h,
  });
}

export function buildProceduralArtworkDataUrl(options: {
  readonly proceduralKey?: string;
  readonly title: string;
  readonly palette?: readonly string[];
  readonly seed: number;
  readonly width?: number;
  readonly height?: number;
}): string {
  return svgToDataUrl(buildProceduralSvgMarkup(options));
}

export function buildRecipeArtworkDataUrl(
  recipe: Pick<GenerationRecipe, 'title' | 'palette' | 'seed' | 'width' | 'height'>,
  proceduralKey?: string,
): string {
  return buildProceduralArtworkDataUrl({
    proceduralKey,
    title: recipe.title,
    palette: recipe.palette,
    seed: recipe.seed,
    width: recipe.width,
    height: recipe.height,
  });
}

function buildBioluminescentTerrariumSvg(w: number, h: number): string {
  const cx = w * 0.5;
  const cy = h * 0.52;
  const r = Math.min(w, h) * 0.36;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <defs>
    <radialGradient id="bg-bio" cx="50%" cy="46%" r="72%">
      <stop offset="0%" stop-color="#11333b"/>
      <stop offset="55%" stop-color="#0a1921"/>
      <stop offset="100%" stop-color="#050b10"/>
    </radialGradient>
    <radialGradient id="orb-glow" cx="50%" cy="54%" r="48%">
      <stop offset="0%" stop-color="#2cf2c2" stop-opacity="0.46"/>
      <stop offset="58%" stop-color="#0b8c7c" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="#061219" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="glass-rim" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#a8ffea" stop-opacity="0.72"/>
      <stop offset="50%" stop-color="#22c7a9" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#f5a623" stop-opacity="0.45"/>
    </linearGradient>
    <linearGradient id="moss" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#196b57"/>
      <stop offset="100%" stop-color="#0a2826"/>
    </linearGradient>
    <clipPath id="dome-clip">
      <circle cx="${cx}" cy="${cy}" r="${r}"/>
    </clipPath>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#bg-bio)"/>
  <ellipse cx="${cx}" cy="${cy + r * 0.96}" rx="${r * 0.85}" ry="${r * 0.16}" fill="#03080c" opacity="0.8"/>
  <circle cx="${cx}" cy="${cy}" r="${r * 1.35}" fill="url(#orb-glow)"/>
  <g clip-path="url(#dome-clip)">
    <rect x="${cx - r}" y="${cy - r}" width="${r * 2}" height="${r * 2}" fill="#081c22"/>
    <path d="M${cx - r} ${cy + r * 0.25} Q${cx - r * 0.3} ${cy + r * 0.02} ${cx + r * 0.2} ${cy + r * 0.28} T${cx + r} ${cy + r * 0.18} L${cx + r} ${cy + r} L${cx - r} ${cy + r} Z" fill="url(#moss)"/>
    <ellipse cx="${cx - r * 0.32}" cy="${cy + r * 0.44}" rx="${r * 0.24}" ry="${r * 0.14}" fill="#1a343b"/>
    <ellipse cx="${cx + r * 0.28}" cy="${cy + r * 0.5}" rx="${r * 0.28}" ry="${r * 0.15}" fill="#132930"/>
    <path d="M${cx - r * 0.18} ${cy + r * 0.35} C${cx - r * 0.42} ${cy - r * 0.05}, ${cx - r * 0.12} ${cy - r * 0.48}, ${cx - r * 0.04} ${cy - r * 0.56}" stroke="#35f5c6" stroke-width="5" fill="none" stroke-linecap="round"/>
    <path d="M${cx - r * 0.08} ${cy + r * 0.38} C${cx + r * 0.02} ${cy - r * 0.12}, ${cx + r * 0.35} ${cy - r * 0.24}, ${cx + r * 0.44} ${cy - r * 0.44}" stroke="#1ad9a8" stroke-width="4" fill="none" stroke-linecap="round"/>
    <path d="M${cx + r * 0.12} ${cy + r * 0.42} C${cx + r * 0.1} ${cy + r * 0.04}, ${cx - r * 0.38} ${cy - r * 0.18}, ${cx - r * 0.52} ${cy - r * 0.22}" stroke="#6effdc" stroke-width="3.2" fill="none" stroke-linecap="round"/>
    <circle cx="${cx - r * 0.04}" cy="${cy - r * 0.56}" r="11" fill="#9effe8" opacity="0.92"/>
    <circle cx="${cx + r * 0.44}" cy="${cy - r * 0.44}" r="9" fill="#52ffd4" opacity="0.88"/>
    <circle cx="${cx - r * 0.52}" cy="${cy - r * 0.22}" r="7" fill="#ffd97d" opacity="0.92"/>
    <circle cx="${cx + r * 0.08}" cy="${cy - r * 0.14}" r="5" fill="#fff0b5" opacity="0.9"/>
    <circle cx="${cx - r * 0.28}" cy="${cy - r * 0.32}" r="3.5" fill="#7dffdf" opacity="0.85"/>
    <circle cx="${cx + r * 0.26}" cy="${cy + r * 0.08}" r="4" fill="#ffe184" opacity="0.85"/>
    <circle cx="${cx - r * 0.14}" cy="${cy + r * 0.12}" r="3" fill="#89ffea" opacity="0.75"/>
  </g>
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="url(#glass-rim)" stroke-width="4"/>
  <path d="M${cx - r * 0.68} ${cy - r * 0.42} A${r * 0.84} ${r * 0.84} 0 0 1 ${cx - r * 0.12} ${cy - r * 0.78}" stroke="#d6fff5" stroke-width="5" stroke-linecap="round" opacity="0.45" fill="none"/>
  <rect x="${cx - r * 0.26}" y="${cy - r - 18}" width="${r * 0.52}" height="24" rx="6" fill="#2d261f" stroke="#f5a623" stroke-opacity="0.45" stroke-width="2"/>
</svg>`;
}

function buildBrutalistRainStationSvg(w: number, h: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <defs>
    <linearGradient id="sky-brut" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#171a22"/>
      <stop offset="56%" stop-color="#272c38"/>
      <stop offset="100%" stop-color="#12141a"/>
    </linearGradient>
    <radialGradient id="amber-lamp" cx="50%" cy="48%" r="42%">
      <stop offset="0%" stop-color="#ffb84d" stop-opacity="0.72"/>
      <stop offset="45%" stop-color="#f5a623" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#171a22" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="wet-floor" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#1f232d"/>
      <stop offset="100%" stop-color="#0d0f14"/>
    </linearGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#sky-brut)"/>
  <rect x="0" y="${h * 0.66}" width="${w}" height="${h * 0.34}" fill="url(#wet-floor)"/>
  <circle cx="${w * 0.5}" cy="${h * 0.46}" r="${w * 0.42}" fill="url(#amber-lamp)"/>
  <polygon points="0,0 ${w * 0.28},0 ${w * 0.44},${h * 0.66} 0,${h * 0.66}" fill="#232732"/>
  <polygon points="${w},0 ${w * 0.72},0 ${w * 0.56},${h * 0.66} ${w},${h * 0.66}" fill="#1d202a"/>
  <rect x="${w * 0.14}" y="0" width="${w * 0.72}" height="${h * 0.15}" fill="#181b23"/>
  <path d="M${w * 0.26} ${h * 0.66} L${w * 0.26} ${h * 0.22} Q${w * 0.5} ${h * 0.08} ${w * 0.74} ${h * 0.22} L${w * 0.74} ${h * 0.66}" fill="none" stroke="#3c4252" stroke-width="18"/>
  <path d="M${w * 0.36} ${h * 0.66} L${w * 0.36} ${h * 0.32} Q${w * 0.5} ${h * 0.22} ${w * 0.64} ${h * 0.32} L${w * 0.64} ${h * 0.66}" fill="none" stroke="#2c313f" stroke-width="12"/>
  <rect x="${w * 0.45}" y="${h * 0.37}" width="${w * 0.1}" height="8" rx="4" fill="#ffd27d"/>
  <polygon points="${w * 0.44},${h * 0.66} ${w * 0.56},${h * 0.66} ${w * 0.7},${h} ${w * 0.3},${h}" fill="#f5a623" opacity="0.22"/>
  <line x1="${w * 0.47}" y1="${h * 0.72}" x2="${w * 0.53}" y2="${h * 0.72}" stroke="#ffd27d" stroke-width="3" opacity="0.7"/>
  <line x1="${w * 0.42}" y1="${h * 0.8}" x2="${w * 0.58}" y2="${h * 0.8}" stroke="#f5a623" stroke-width="2.5" opacity="0.52"/>
  <line x1="${w * 0.36}" y1="${h * 0.89}" x2="${w * 0.64}" y2="${h * 0.89}" stroke="#f5a623" stroke-width="2" opacity="0.35"/>
  <g stroke="#9fb3d4" stroke-opacity="0.26" stroke-width="1.5">
    <line x1="${w * 0.18}" y1="${h * 0.08}" x2="${w * 0.12}" y2="${h * 0.58}"/>
    <line x1="${w * 0.32}" y1="${h * 0.12}" x2="${w * 0.25}" y2="${h * 0.64}"/>
    <line x1="${w * 0.55}" y1="${h * 0.05}" x2="${w * 0.49}" y2="${h * 0.55}"/>
    <line x1="${w * 0.74}" y1="${h * 0.1}" x2="${w * 0.68}" y2="${h * 0.62}"/>
    <line x1="${w * 0.88}" y1="${h * 0.06}" x2="${w * 0.81}" y2="${h * 0.59}"/>
  </g>
</svg>`;
}

function buildCeramicTeaStillLifeSvg(w: number, h: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <defs>
    <linearGradient id="wall-tea" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#352d27"/>
      <stop offset="55%" stop-color="#231e1b"/>
      <stop offset="100%" stop-color="#171412"/>
    </linearGradient>
    <linearGradient id="sun-beam" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffe0a3" stop-opacity="0.32"/>
      <stop offset="100%" stop-color="#f5a623" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="cedar-table" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#6b4b32"/>
      <stop offset="100%" stop-color="#3a2719"/>
    </linearGradient>
    <radialGradient id="teapot-glaze" cx="35%" cy="32%" r="65%">
      <stop offset="0%" stop-color="#d8c3a5"/>
      <stop offset="55%" stop-color="#8c7156"/>
      <stop offset="100%" stop-color="#3c2f24"/>
    </radialGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#wall-tea)"/>
  <polygon points="${w * 0.05},0 ${w * 0.45},0 ${w * 0.88},${h * 0.72} ${w * 0.36},${h * 0.72}" fill="url(#sun-beam)"/>
  <rect x="0" y="${h * 0.67}" width="${w}" height="${h * 0.33}" fill="url(#cedar-table)"/>
  <ellipse cx="${w * 0.44}" cy="${h * 0.73}" rx="${w * 0.22}" ry="${h * 0.05}" fill="#1b110a" opacity="0.55"/>
  <ellipse cx="${w * 0.72}" cy="${h * 0.76}" rx="${w * 0.11}" ry="${h * 0.032}" fill="#1b110a" opacity="0.5"/>
  <path d="M${w * 0.28} ${h * 0.52} Q${w * 0.21} ${h * 0.45} ${w * 0.2} ${h * 0.41}" stroke="#7b634b" stroke-width="14" stroke-linecap="round" fill="none"/>
  <rect x="${w * 0.56}" y="${h * 0.49}" width="${w * 0.14}" height="14" rx="7" transform="rotate(-14 ${w * 0.56} ${h * 0.49})" fill="#523f2f"/>
  <ellipse cx="${w * 0.44}" cy="${h * 0.58}" rx="${w * 0.17}" ry="${h * 0.14}" fill="url(#teapot-glaze)"/>
  <ellipse cx="${w * 0.44}" cy="${h * 0.46}" rx="${w * 0.1}" ry="${h * 0.034}" fill="#9e8264" stroke="#3c2f24" stroke-width="2"/>
  <circle cx="${w * 0.44}" cy="${h * 0.42}" r="9" fill="#d8c3a5"/>
  <path d="M${w * 0.64} ${h * 0.63} L${w * 0.8} ${h * 0.63} Q${w * 0.79} ${h * 0.75} ${w * 0.72} ${h * 0.75} Q${w * 0.65} ${h * 0.75} ${w * 0.64} ${h * 0.63} Z" fill="#465445" stroke="#859a7d" stroke-width="2"/>
  <ellipse cx="${w * 0.72}" cy="${h * 0.63}" rx="${w * 0.08}" ry="${h * 0.018}" fill="#8bb174"/>
  <path d="M${w * 0.71} ${h * 0.59} C${w * 0.68} ${h * 0.51}, ${w * 0.76} ${h * 0.46}, ${w * 0.72} ${h * 0.37}" stroke="#fff1d6" stroke-opacity="0.38" stroke-width="4" fill="none" stroke-linecap="round"/>
</svg>`;
}

function buildPaperCutAlpineMapSvg(w: number, h: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <defs>
    <linearGradient id="alpine-sky" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#1e2742"/>
      <stop offset="60%" stop-color="#35446b"/>
      <stop offset="100%" stop-color="#e99a4b"/>
    </linearGradient>
    <filter id="paper-shadow" x="-10%" y="-10%" width="120%" height="130%">
      <feDropShadow dx="0" dy="-5" stdDeviation="6" flood-color="#090d1a" flood-opacity="0.55"/>
    </filter>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#alpine-sky)"/>
  <circle cx="${w * 0.68}" cy="${h * 0.28}" r="${Math.min(w, h) * 0.13}" fill="#f5a623"/>
  <circle cx="${w * 0.68}" cy="${h * 0.28}" r="${Math.min(w, h) * 0.17}" fill="#ffd27d" opacity="0.22"/>
  <path d="M0 ${h * 0.56} L${w * 0.18} ${h * 0.34} L${w * 0.36} ${h * 0.48} L${w * 0.56} ${h * 0.26} L${w * 0.79} ${h * 0.46} L${w} ${h * 0.36} L${w} ${h} L0 ${h} Z" fill="#e8e2d5" filter="url(#paper-shadow)"/>
  <path d="M0 ${h * 0.66} Q${w * 0.22} ${h * 0.47} ${w * 0.42} ${h * 0.61} T${w * 0.78} ${h * 0.52} T${w} ${h * 0.62} L${w} ${h} L0 ${h} Z" fill="#8fa3bf" filter="url(#paper-shadow)"/>
  <path d="M0 ${h * 0.76} Q${w * 0.26} ${h * 0.6} ${w * 0.52} ${h * 0.74} T${w} ${h * 0.68} L${w} ${h} L0 ${h} Z" fill="#445878" filter="url(#paper-shadow)"/>
  <path d="M0 ${h * 0.87} Q${w * 0.34} ${h * 0.74} ${w * 0.66} ${h * 0.85} T${w} ${h * 0.8} L${w} ${h} L0 ${h} Z" fill="#1f2a40" filter="url(#paper-shadow)"/>
  <g stroke="#f5a623" stroke-opacity="0.32" stroke-width="1.5" fill="none" stroke-dasharray="6 6">
    <path d="M${w * 0.08} ${h * 0.78} Q${w * 0.44} ${h * 0.68} ${w * 0.86} ${h * 0.76}"/>
    <path d="M${w * 0.14} ${h * 0.88} Q${w * 0.52} ${h * 0.78} ${w * 0.9} ${h * 0.88}"/>
  </g>
</svg>`;
}

function buildPaletteStudioArtworkSvg(options: {
  readonly title: string;
  readonly palette: readonly string[];
  readonly seed: number;
  readonly width: number;
  readonly height: number;
}): string {
  const { title, palette, seed, width: w, height: h } = options;
  const rng = createRng(hashSeed(`${title}:${seed}`));
  const c0 = palette[0] ?? '#171922';
  const c1 = palette[1] ?? '#2a2e3f';
  const c2 = palette[2] ?? '#f5a623';
  const c3 = palette[3] ?? '#ffd166';
  const c4 = palette[4] ?? '#58c4b8';

  const sunX = Math.round(w * (0.28 + rng() * 0.44));
  const sunY = Math.round(h * (0.24 + rng() * 0.22));
  const sunR = Math.round(Math.min(w, h) * (0.1 + rng() * 0.08));

  const ridge1Y = Math.round(h * (0.56 + rng() * 0.08));
  const ridge2Y = Math.round(h * (0.7 + rng() * 0.08));
  const peakX1 = Math.round(w * (0.22 + rng() * 0.2));
  const peakX2 = Math.round(w * (0.58 + rng() * 0.22));

  const particles: string[] = [];
  for (let i = 0; i < 16; i += 1) {
    const px = Math.round(w * (0.08 + rng() * 0.84));
    const py = Math.round(h * (0.08 + rng() * 0.72));
    const pr = (1.5 + rng() * 3.8).toFixed(1);
    const color = i % 2 === 0 ? c3 : c4;
    const opacity = (0.25 + rng() * 0.55).toFixed(2);
    particles.push(`<circle cx="${px}" cy="${py}" r="${pr}" fill="${color}" opacity="${opacity}"/>`);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <defs>
    <linearGradient id="sky-p" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${c0}"/>
      <stop offset="62%" stop-color="${c1}"/>
      <stop offset="100%" stop-color="${c2}"/>
    </linearGradient>
    <radialGradient id="beam-p" cx="${Math.round((sunX / w) * 100)}%" cy="${Math.round((sunY / h) * 100)}%" r="54%">
      <stop offset="0%" stop-color="${c3}" stop-opacity="0.72"/>
      <stop offset="48%" stop-color="${c2}" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="${c0}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#sky-p)"/>
  <rect width="${w}" height="${h}" fill="url(#beam-p)"/>
  <polygon points="${sunX - sunR * 0.4},0 ${sunX + sunR * 1.4},0 ${w * 0.92},${h} ${w * 0.16},${h}" fill="${c3}" opacity="0.11"/>
  <circle cx="${sunX}" cy="${sunY}" r="${sunR}" fill="${c3}" opacity="0.92"/>
  <circle cx="${sunX}" cy="${sunY}" r="${Math.round(sunR * 1.45)}" fill="${c2}" opacity="0.22"/>
  <path d="M0 ${ridge1Y} Q${peakX1} ${ridge1Y - h * 0.18} ${w * 0.5} ${ridge1Y - h * 0.04} T${w} ${ridge1Y - h * 0.06} L${w} ${h} L0 ${h} Z" fill="${c1}" opacity="0.9"/>
  <path d="M0 ${ridge2Y} Q${peakX2} ${ridge2Y - h * 0.14} ${w} ${ridge2Y - h * 0.02} L${w} ${h} L0 ${h} Z" fill="${c0}" opacity="0.96"/>
  <rect x="${Math.round(w * 0.12)}" y="${Math.round(h * 0.58)}" width="${Math.round(w * 0.16)}" height="${Math.round(h * 0.24)}" rx="6" fill="${c4}" opacity="0.22" stroke="${c3}" stroke-opacity="0.35" stroke-width="2"/>
  <line x1="${Math.round(w * 0.08)}" y1="${Math.round(h * 0.86)}" x2="${Math.round(w * 0.92)}" y2="${Math.round(h * 0.86)}" stroke="${c3}" stroke-opacity="0.35" stroke-width="2"/>
  ${particles.join('\n  ')}
  <text x="${Math.round(w * 0.05)}" y="${Math.round(h * 0.94)}" fill="${c3}" opacity="0.62" font-family="ui-sans-serif, system-ui, sans-serif" font-size="${Math.max(12, Math.round(w * 0.026))}" font-weight="600">${escapeXml(title.slice(0, 44))}</text>
</svg>`;
}

/**
 * Direct Canvas 2D fallback painter so HTML5 <canvas> renders crisp visuals immediately
 * even before async Image decode completes (and works reliably in headless/jsdom tests).
 */
export function paintProceduralFallbackToContext(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  options: {
    readonly palette?: readonly string[];
    readonly seed?: number;
    readonly title?: string;
  },
): void {
  const palette = normalizeHexPalette(options.palette);
  const c0 = palette[0] ?? '#171922';
  const c1 = palette[1] ?? '#282c3c';
  const c2 = palette[2] ?? '#f5a623';
  const c3 = palette[3] ?? '#ffd166';
  const c4 = palette[4] ?? '#4ecdc4';
  const rng = createRng(hashSeed(`${options.title ?? 'invoke'}:${options.seed ?? 42}`));

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();

  const grad = ctx.createLinearGradient(x, y, x + width, y + height);
  grad.addColorStop(0, c0);
  grad.addColorStop(0.6, c1);
  grad.addColorStop(1, c2);
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, width, height);

  const cx = x + width * (0.35 + rng() * 0.3);
  const cy = y + height * (0.28 + rng() * 0.2);
  const r = Math.min(width, height) * 0.16;

  ctx.fillStyle = c3;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = 0.82;
  ctx.fillStyle = c1;
  ctx.beginPath();
  ctx.moveTo(x, y + height * 0.64);
  ctx.quadraticCurveTo(x + width * 0.35, y + height * 0.46, x + width, y + height * 0.62);
  ctx.lineTo(x + width, y + height);
  ctx.lineTo(x, y + height);
  ctx.closePath();
  ctx.fill();

  ctx.globalAlpha = 0.92;
  ctx.fillStyle = c0;
  ctx.beginPath();
  ctx.moveTo(x, y + height * 0.78);
  ctx.quadraticCurveTo(x + width * 0.62, y + height * 0.66, x + width, y + height * 0.76);
  ctx.lineTo(x + width, y + height);
  ctx.lineTo(x, y + height);
  ctx.closePath();
  ctx.fill();

  ctx.globalAlpha = 0.42;
  ctx.strokeStyle = c4;
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i += 1) {
    const px = x + width * (0.1 + rng() * 0.8);
    const py = y + height * (0.12 + rng() * 0.68);
    ctx.beginPath();
    ctx.arc(px, py, 3 + rng() * 5, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}
