// Checks on the two stylesheets themselves, read as text [R8.3, R8.5, R8.8]:
//  - every text/background pair in BOTH themes meets WCAG AA contrast
//  - the Graveyard theme overrides every colour, so no light-theme colour leaks into it
//  - nothing animates or transitions unless the user has not asked for reduced motion
//
// These cannot show how the page LOOKS. That needs a real browser (Phase 6).

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const base = readFileSync(new URL('../src/styles/base.css', import.meta.url), 'utf8');
const graveyard = readFileSync(new URL('../src/styles/graveyard.css', import.meta.url), 'utf8');

/** The `--name: value;` pairs inside the first block that starts with `selector {`. */
function variablesOf(css: string, selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`selector ${selector} not found`);
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  const block = css.slice(open + 1, close);
  const vars: Record<string, string> = {};
  for (const match of block.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) vars[match[1]!] = match[2]!.trim();
  return vars;
}

const mainTheme = variablesOf(base, ':root');
const graveyardOverrides = variablesOf(graveyard, "[data-theme='graveyard']");
/** What a Graveyard element actually sees: its own values, otherwise the ones it inherits from :root. */
const graveyardTheme = { ...mainTheme, ...graveyardOverrides };

const channel = (c: number) => {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

type Pair = [label: string, foreground: string, background: string, minimum: number];

/** Text needs 4.5:1. Control borders, focus rings and error borders are not text and need 3:1. */
const SHARED_PAIRS: Pair[] = [
  ['body text on the page', 'text', 'bg', 4.5],
  ['body text on a card', 'text', 'surface', 4.5],
  ['muted text on the page', 'text-muted', 'bg', 4.5],
  ['muted text on a card', 'text-muted', 'surface', 4.5],
  ['links on a card', 'accent', 'surface', 4.5],
  ['links on the page', 'accent', 'bg', 4.5],
  ['primary button text', 'accent-contrast', 'accent', 4.5],
  ['primary button text on hover', 'accent-contrast', 'accent-hover', 4.5],
  ['danger button text', 'danger-contrast', 'danger', 4.5],
  ['danger button text on hover', 'danger-contrast', 'danger-hover', 4.5],
  ['error text on a card', 'error', 'surface', 4.5],
  ['category pill text', 'accent-soft-text', 'accent-soft', 4.5],
  ['button text on hover', 'text', 'accent-soft', 4.5],
  ['warning banner text', 'warn-text', 'warn-bg', 4.5],
  ['confirmation banner text', 'ok-text', 'ok-bg', 4.5],
  ['inactive tab text on the switch', 'tab-text', 'surface', 4.5],
  ['active tab and chip text', 'tab-active-text', 'tab-active-bg', 4.5],
  ['input border on a card (3:1)', 'control-border', 'surface', 3],
  ['input border on the page (3:1)', 'control-border', 'bg', 3],
  ['focus ring on the page (3:1)', 'accent', 'bg', 3],
  ['focus ring on a card (3:1)', 'accent', 'surface', 3],
  ['error border on a card (3:1)', 'error', 'surface', 3],
];

const MAIN_ONLY_PAIRS: Pair[] = [
  ['urgent badge', 'urgent-text', 'urgent-bg', 4.5],
  ['30-day badge', 'soon-text', 'soon-bg', 4.5],
];

const GRAVEYARD_ONLY_PAIRS: Pair[] = [
  // The fog and gradients may lighten the page background, but never past --fog-limit.
  ['body text on the lightest fog', 'text', 'fog-limit', 4.5],
  ['muted text on the lightest fog', 'text-muted', 'fog-limit', 4.5],
  ['tombstone names (ghost lavender) on a card', 'ghost', 'surface', 4.5],
  ['tombstone names on the lightest fog', 'ghost', 'fog-limit', 4.5],
];

function check(theme: Record<string, string>, pairs: Pair[]) {
  for (const [label, fg, bg, minimum] of pairs) {
    it(`${label}: ${fg} on ${bg} is at least ${minimum}:1`, () => {
      const foreground = theme[fg];
      const background = theme[bg];
      expect(foreground, `--${fg} must be defined`).toMatch(/^#[0-9a-f]{6}$/i);
      expect(background, `--${bg} must be defined`).toMatch(/^#[0-9a-f]{6}$/i);
      expect(contrast(foreground!, background!)).toBeGreaterThanOrEqual(minimum);
    });
  }
}

describe('main theme contrast (R8.3)', () => {
  check(mainTheme, [...SHARED_PAIRS, ...MAIN_ONLY_PAIRS]);
});

describe('Graveyard theme contrast (R8.3)', () => {
  check(graveyardTheme, [...SHARED_PAIRS, ...GRAVEYARD_ONLY_PAIRS]);

  it('keeps the fog limit dark: no lighter than #2f2a45, so it cannot wash text out', () => {
    expect(luminance(graveyardTheme['fog-limit']!)).toBeLessThan(luminance('#2f2a45'));
  });

  it('uses no page-background colour lighter than the fog limit', () => {
    const limit = luminance(graveyardTheme['fog-limit']!);
    // Every hex colour used in a background gradient or the dark page background in graveyard.css.
    const pageBackgrounds = [...graveyard.matchAll(/radial-gradient\([^)]*?(#[0-9a-f]{6})/gi)].map((m) => m[1]!);
    expect(pageBackgrounds.length).toBeGreaterThan(0);
    for (const colour of pageBackgrounds) expect(luminance(colour)).toBeLessThanOrEqual(limit + 1e-9);
  });
});

describe('the Graveyard theme overrides every colour (no light-theme colour leaks in)', () => {
  // Variables that are not colours, or that are only used by the main view (badges), may be inherited.
  const MAY_INHERIT = new Set([
    'radius',
    'radius-small',
    'font',
    'urgent-bg',
    'urgent-text',
    'soon-bg',
    'soon-text',
  ]);
  const colourVariables = Object.entries(mainTheme)
    .filter(([name, value]) => (/^#[0-9a-f]{3,8}$/i.test(value) || value.startsWith('rgb(')) && !MAY_INHERIT.has(name))
    .map(([name]) => name);

  it('has colour variables to check', () => {
    expect(colourVariables.length).toBeGreaterThan(15);
  });

  for (const name of colourVariables) {
    it(`overrides --${name}`, () => {
      expect(graveyardOverrides[name], `--${name} is only defined for the main theme`).toBeDefined();
    });
  }

  it('changes the colour scheme so date pickers and scrollbars are dark', () => {
    // color-scheme is an ordinary property, not a --variable, so read it from the theme block directly.
    const start = graveyard.indexOf("[data-theme='graveyard'] {");
    const block = graveyard.slice(start, graveyard.indexOf('}', start));
    expect(block).toMatch(/color-scheme:\s*dark;/);
  });
});

describe('the dark page background stays in step with --bg', () => {
  it('uses the same colour for the area behind the page as --bg', () => {
    const rule = /body:has\(\.theme-root\[data-theme='graveyard'\]\)\s*\{\s*background:\s*(#[0-9a-f]{6})/i.exec(graveyard);
    expect(rule?.[1]?.toLowerCase()).toBe(graveyardOverrides.bg?.toLowerCase());
  });
});

/** Remove every `@media (prefers-reduced-motion: no-preference) { ... }` block, matching braces. */
function withoutNoPreferenceBlocks(css: string): string {
  const marker = '@media (prefers-reduced-motion: no-preference)';
  let result = css;
  for (;;) {
    const start = result.indexOf(marker);
    if (start < 0) return result;
    const open = result.indexOf('{', start);
    let depth = 0;
    let end = open;
    for (let i = open; i < result.length; i += 1) {
      if (result[i] === '{') depth += 1;
      if (result[i] === '}') {
        depth -= 1;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    result = result.slice(0, start) + result.slice(end + 1);
  }
}

describe('motion only when the user has not asked for less (R8.5)', () => {
  for (const [name, css] of [['base.css', base], ['graveyard.css', graveyard]] as const) {
    it(`${name}: no animation, transition or keyframes outside a no-preference block`, () => {
      const rest = withoutNoPreferenceBlocks(css)
        // Ignore comments, which may mention these words.
        .replace(/\/\*[\s\S]*?\*\//g, '');
      expect(rest).not.toMatch(/animation\s*:/);
      expect(rest).not.toMatch(/animation-name\s*:/);
      expect(rest).not.toMatch(/transition\s*:/);
      expect(rest).not.toMatch(/@keyframes/);
      expect(rest).not.toMatch(/scroll-behavior\s*:\s*smooth/);
    });
  }

  it('the Graveyard does have motion, and it is inside the no-preference block (so the check above means something)', () => {
    const inside = graveyard.slice(graveyard.indexOf('@media (prefers-reduced-motion: no-preference)'));
    expect(inside).toMatch(/animation\s*:/);
    expect(inside).toMatch(/@keyframes fog-drift/);
    expect(inside).toMatch(/@keyframes ghost-float/);
  });

  it('the helper really removes nested blocks (the keyframes sit inside the media block)', () => {
    const sample = '.a { color: red; } @media (prefers-reduced-motion: no-preference) { .b { animation: x 1s; } @keyframes x { from { opacity: 0; } } } .c { color: blue; }';
    expect(withoutNoPreferenceBlocks(sample)).toBe('.a { color: red; }  .c { color: blue; }');
  });
});

describe('the fog never covers the content (R8.8)', () => {
  it('sits behind the app (z-index 0 against the app above it) and ignores the pointer', () => {
    const fog = graveyard.slice(graveyard.indexOf("[data-theme='graveyard']::before"));
    const block = fog.slice(0, fog.indexOf('}'));
    expect(block).toMatch(/z-index:\s*0/);
    expect(block).toMatch(/pointer-events:\s*none/);
    expect(base).toMatch(/\.app\s*\{[^}]*z-index:\s*1/);
    expect(base).toMatch(/\.app\s*\{[^}]*position:\s*relative/);
  });
});
