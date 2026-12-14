// Checks on the stylesheets themselves, read as text [R8.3, R8.5, R8.8, R11.5, R12]:
//  - every text/background pair in ALL THREE themes (bright main, bright Christmas, dark) meets WCAG AA contrast
//  - the Christmas theme overrides every colour, so no main-theme colour leaks into it
//  - nothing animates or transitions unless the user allows motion, and there is no snow at all otherwise
//  - the snow sits behind the content, and gold is never used for text
//
// These cannot show how the page LOOKS. That needs a real browser (Phase 6).

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const base = readFileSync(new URL('../src/styles/base.css', import.meta.url), 'utf8');
const christmas = readFileSync(new URL('../src/styles/christmas.css', import.meta.url), 'utf8');
const dark = readFileSync(new URL('../src/styles/dark.css', import.meta.url), 'utf8');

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
const BRIGHT_CHRISTMAS = ":root:not([data-mode='dark']) [data-theme='christmas']";
const christmasOverrides = variablesOf(christmas, BRIGHT_CHRISTMAS);
/** What a Naughty List element actually sees: its own values, otherwise the ones it inherits from :root. */
const christmasTheme = { ...mainTheme, ...christmasOverrides };
const DARK = ":root[data-mode='dark']";
const darkOverrides = variablesOf(dark, DARK);
/** What ANY element sees in dark mode, on either view: the dark block, over :root. */
const darkTheme = { ...mainTheme, ...darkOverrides };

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
  ['error text on the page', 'error', 'bg', 4.5],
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

const CHRISTMAS_ONLY_PAIRS: Pair[] = [
  // Snow flakes are drawn behind the content. The darkest flake colour is --snow-limit, so text must pass on it.
  ['body text on the darkest snow', 'text', 'snow-limit', 4.5],
  ['muted text on the darkest snow', 'text-muted', 'snow-limit', 4.5],
  ['titles and gift tag names (pine green) on a card', 'heading', 'surface', 4.5],
  ['titles on the page', 'heading', 'bg', 4.5],
  ['titles on the darkest snow', 'heading', 'snow-limit', 4.5],
  ['text on the page glow (top left)', 'text', 'glow-a', 4.5],
  ['text on the page glow (top right)', 'text', 'glow-b', 4.5],
  ['muted text on the page glow', 'text-muted', 'glow-b', 4.5],
  ['white text on the red ribbon colour', 'accent-contrast', 'red', 4.5],
  ['white text on the green ribbon colour', 'accent-contrast', 'green', 4.5],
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

describe('Christmas theme contrast (R8.3)', () => {
  check(christmasTheme, [...SHARED_PAIRS, ...CHRISTMAS_ONLY_PAIRS]);

  it('has a cream page, a pine green accent and a warm red, as asked', () => {
    // Cream: very light and warm (red channel highest, blue lowest). Pine green: green channel highest. Warm red: red highest.
    const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
    const [cr, cg, cb] = rgb(christmasTheme.bg!);
    expect(Math.min(cr, cg, cb)).toBeGreaterThan(215);
    expect(cr).toBeGreaterThanOrEqual(cg);
    expect(cg).toBeGreaterThan(cb);
    const [gr, gg, gb] = rgb(christmasTheme.green!);
    expect(gg).toBeGreaterThan(gr);
    expect(gg).toBeGreaterThan(gb);
    expect(luminance(christmasTheme.green!)).toBeLessThan(0.15); // deep
    const [rr, rg, rb] = rgb(christmasTheme.red!);
    expect(rr).toBeGreaterThan(rg + 60);
    expect(rr).toBeGreaterThan(rb + 60);
    // Gold: red and green high, blue low.
    const [or, og, ob] = rgb(christmasTheme.gold!);
    expect(or).toBeGreaterThan(180);
    expect(og).toBeGreaterThan(140);
    expect(ob).toBeLessThan(80);
  });

  it('uses pine green for buttons, links and focus rings, and warm red for danger', () => {
    expect(christmasTheme.accent).toBe(christmasTheme.green);
    expect(christmasTheme.danger).toBe(christmasTheme.red);
  });

  it('never uses gold for text: gold on cream is only about 2.2:1', () => {
    // No text colour variable may be the gold colour, and no CSS rule may set `color:` to it.
    for (const name of ['text', 'text-muted', 'accent', 'accent-soft-text', 'error', 'warn-text', 'ok-text', 'tab-text']) {
      expect(christmasTheme[name]?.toLowerCase(), `--${name} must not be gold`).not.toBe(christmasTheme.gold?.toLowerCase());
    }
    expect(christmas).not.toMatch(/(^|[;{\s])color:\s*var\(--gold\)/m);
    expect(contrast(christmasTheme.gold!, christmasTheme.bg!)).toBeLessThan(3); // proves why
  });

  it('keeps the darkest snow colour light enough that text on it still passes', () => {
    expect(luminance(christmasTheme['snow-limit']!)).toBeGreaterThan(0.55);
  });

  it('uses no snow flake colour darker than the snow limit', () => {
    const limit = luminance(christmasTheme['snow-limit']!);
    for (const name of ['snow-flake-a', 'snow-flake-b']) {
      expect(christmasTheme[name], `--${name} must be defined`).toMatch(/^#[0-9a-f]{6}$/i);
      expect(luminance(christmasTheme[name]!), name).toBeGreaterThanOrEqual(limit - 1e-9);
    }
    // The gradients must use those variables, so a flake colour cannot be written in directly and escape this check.
    const flakes = [...christmas.matchAll(/radial-gradient\(circle,\s*([^\s]+)/g)].map((m) => m[1]!);
    expect(flakes.length).toBeGreaterThan(0);
    for (const flake of flakes) expect(flake).toMatch(/^var\(--snow-flake-[ab]\)$/);
  });

  it('uses no literal colour anywhere in christmas.css outside its variable block, so every colour can be themed', () => {
    const start = christmas.indexOf(`${BRIGHT_CHRISTMAS} {`);
    const end = christmas.indexOf('}', start);
    const outside = withoutComments(christmas.slice(0, start) + christmas.slice(end + 1));
    expect(outside).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(outside).not.toMatch(/\brgba?\(/);
  });
});

describe('the Christmas theme overrides every colour (no main-theme colour leaks in)', () => {
  // Variables that are not colours, or that are only used by the main view (badges), may be inherited.
  const MAY_INHERIT = new Set(['radius', 'radius-small', 'font', 'urgent-bg', 'urgent-text', 'soon-bg', 'soon-text']);
  const colourVariables = Object.entries(mainTheme)
    .filter(([name, value]) => (/^#[0-9a-f]{3,8}$/i.test(value) || value.startsWith('rgb(')) && !MAY_INHERIT.has(name))
    .map(([name]) => name);

  it('has colour variables to check', () => {
    expect(colourVariables.length).toBeGreaterThan(15);
  });

  for (const name of colourVariables) {
    it(`overrides --${name}`, () => {
      expect(christmasOverrides[name], `--${name} is only defined for the main theme`).toBeDefined();
    });
  }

  it('is a light theme, so the browser keeps light date pickers and scrollbars', () => {
    const start = christmas.indexOf(`${BRIGHT_CHRISTMAS} {`);
    const block = christmas.slice(start, christmas.indexOf('}', start));
    expect(block).toMatch(/color-scheme:\s*light;/);
  });
});

// ---------- Dark mode [R12] ----------

const DARK_ONLY_PAIRS: Pair[] = [
  // Flakes are LIGHTER than the dark page, so the lightest flake is --snow-limit. Text must still pass on it.
  ["body text on the lightest snow", "text", "snow-limit", 4.5],
  ["muted text on the lightest snow", "text-muted", "snow-limit", 4.5],
  ["titles on the lightest snow", "heading", "snow-limit", 4.5],
  ["titles (pale gold) on the page", "heading", "bg", 4.5],
  ["titles on a card", "heading", "surface", 4.5],
  ["text on the page glow (top left)", "text", "glow-a", 4.5],
  ["text on the page glow (top right)", "text", "glow-b", 4.5],
  ["muted text on the page glow", "text-muted", "glow-b", 4.5],
  ["titles on the page glow", "heading", "glow-b", 4.5],
  // The keyboard focus ring must stay CLEARLY visible. WCAG asks for 3:1. This theme asks for 7:1.
  ["FOCUS RING on the page is at least 7:1 (WCAG asks 3:1)", "accent", "bg", 7],
  ["FOCUS RING on a card is at least 7:1", "accent", "surface", 7],
  ["FOCUS RING on a hovered button is at least 3:1", "accent", "accent-soft", 3],
];

describe("dark theme contrast (R12.6)", () => {
  check(darkTheme, [...SHARED_PAIRS, ...MAIN_ONLY_PAIRS, ...DARK_ONLY_PAIRS]);

  it("is the palette that was asked for: deep pine green page, cream text, gold and warm red accents, slightly lighter cards", () => {
    const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

    // Deep pine green: very dark, and green is the strongest channel.
    const [r, g, b] = rgb(darkTheme.bg!);
    // Deep, not black: well under the first dark page (#0d2218, luminance 0.0130), but above pure black.
    expect(luminance(darkTheme.bg!)).toBeLessThan(0.008);
    expect(luminance(darkTheme.bg!)).toBeGreaterThan(0.003);
    expect(g).toBeGreaterThan(r + 10);
    expect(g).toBeGreaterThan(b);

    // Cream text: very light, warm (red at least green, green above blue).
    const [tr, tg, tb] = rgb(darkTheme.text!);
    expect(Math.min(tr, tg, tb)).toBeGreaterThan(200);
    expect(tr).toBeGreaterThanOrEqual(tg);
    expect(tg).toBeGreaterThan(tb);

    // Cards slightly lighter than the page: lighter, but only a little (contrast under 1.6:1).
    expect(luminance(darkTheme.surface!)).toBeGreaterThan(luminance(darkTheme.bg!));
    expect(contrast(darkTheme.surface!, darkTheme.bg!)).toBeLessThan(1.6);
    expect(contrast(darkTheme.surface!, darkTheme.bg!)).toBeGreaterThan(1.05);
    // Cards stay lighter than every part of the page, the glows included.
    for (const name of ["glow-a", "glow-b"]) {
      expect(luminance(darkTheme.surface!), `card vs --${name}`).toBeGreaterThan(luminance(darkTheme[name]!));
    }
    // Cards are still green, not grey.
    const [sr, sg, sb] = rgb(darkTheme.surface!);
    expect(sg).toBeGreaterThan(sr);
    expect(sg).toBeGreaterThan(sb);

    // Gold: red and green high, blue low. Used for the accent (buttons, links, focus ring) and the decoration.
    for (const name of ["accent", "gold"]) {
      const [or, og, ob] = rgb(darkTheme[name]!);
      expect(or, name).toBeGreaterThan(200);
      expect(og, name).toBeGreaterThan(150);
      expect(ob, name).toBeLessThan(110);
    }
    // Warm red: red far above green and blue. Used for danger and the ribbon.
    for (const name of ["danger", "red"]) {
      const [rr, rg, rb] = rgb(darkTheme[name]!);
      expect(rr, name).toBeGreaterThan(rg + 80);
      expect(rr, name).toBeGreaterThan(rb + 80);
    }
  });

  it("uses gold for buttons, links and the focus ring", () => {
    expect(darkTheme.accent).toBe("#e6bc4f");
    expect(darkOverrides["tab-active-bg"]).toBe(darkTheme.accent);
  });

  it("keeps every snow flake no lighter than the snow limit, so text over a flake still passes", () => {
    const limit = luminance(darkTheme["snow-limit"]!);
    for (const name of ["snow-flake-a", "snow-flake-b"]) {
      expect(darkTheme[name], name).toMatch(/^#[0-9a-f]{6}$/i);
      expect(luminance(darkTheme[name]!), name).toBeLessThanOrEqual(limit + 1e-9);
    }
  });

  it("keeps the page glows no lighter than the snow limit either", () => {
    const limit = luminance(darkTheme["snow-limit"]!);
    for (const name of ["glow-a", "glow-b"]) expect(luminance(darkTheme[name]!), name).toBeLessThanOrEqual(limit + 1e-9);
  });

  it("makes the picture visible against the dark card: the reindeer, antlers and trunk are light enough", () => {
    for (const name of ["art-reindeer", "art-antler", "art-trunk"]) {
      expect(contrast(darkTheme[name]!, darkTheme.surface!), name).toBeGreaterThanOrEqual(3);
    }
  });

  it("is a dark colour scheme, so date pickers, scrollbars and form controls are dark", () => {
    const start = dark.indexOf(`${DARK} {`);
    const block = dark.slice(start, dark.indexOf("}", start));
    expect(block).toMatch(/color-scheme:\s*dark;/);
    expect(base).toMatch(/:root\s*\{[^}]*color-scheme:\s*light;/);
  });
});

describe("the dark theme overrides every colour (no bright colour leaks in) (R12.5)", () => {
  const isColour = (value: string) => /^#[0-9a-f]{3,8}$/i.test(value) || value.startsWith("rgb(");
  const NOT_COLOURS = new Set(["radius", "radius-small", "font", "font-serif"]);
  const needed = [
    ...Object.entries(mainTheme),
    ...Object.entries(christmasOverrides),
  ]
    .filter(([name, value]) => isColour(value) && !NOT_COLOURS.has(name))
    .map(([name]) => name);

  it("has colour variables to check, from both the main and the Christmas theme", () => {
    expect(new Set(needed).size).toBeGreaterThan(35);
  });

  for (const name of [...new Set(needed)]) {
    it(`overrides --${name}`, () => {
      expect(darkOverrides[name], `--${name} is only defined for a bright theme`).toBeDefined();
    });
  }

  it("defines nothing that no bright theme has (no stray or misspelt variable)", () => {
    const known = new Set([...Object.keys(mainTheme), ...Object.keys(christmasOverrides)]);
    for (const name of Object.keys(darkOverrides)) expect(known.has(name), `--${name} is only in dark.css`).toBe(true);
  });
});

describe("dark.css (R12.7)", () => {
  it("uses no animation, transition, keyframes or smooth scrolling at all", () => {
    const code = withoutComments(dark);
    expect(code).not.toMatch(/animation\s*:|animation-name\s*:|transition\s*:|@keyframes|scroll-behavior/);
  });

  it("contains only the one dark block, and only variables (no rules that could change the layout)", () => {
    const code = withoutComments(dark).trim();
    const blocks = code.match(/\{/g) ?? [];
    expect(blocks).toHaveLength(1);
    expect(code.startsWith(DARK)).toBe(true);
  });

  it("is applied by an attribute on the root element, so every dialog and the error screen get it too", () => {
    expect(dark).toContain(DARK);
    expect(withoutComments(dark)).not.toMatch(/\.theme-root|\.app\b|dialog/); // rules only: the comments may use these words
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

const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

describe('motion only when the user has not asked for less (R8.5)', () => {
  for (const [name, css] of [['base.css', base], ['christmas.css', christmas], ['dark.css', dark]] as const) {
    it(`${name}: no animation, transition or keyframes outside a no-preference block`, () => {
      const rest = withoutComments(withoutNoPreferenceBlocks(css));
      expect(rest).not.toMatch(/animation\s*:/);
      expect(rest).not.toMatch(/animation-name\s*:/);
      expect(rest).not.toMatch(/transition\s*:/);
      expect(rest).not.toMatch(/@keyframes/);
      expect(rest).not.toMatch(/scroll-behavior\s*:\s*smooth/);
    });
  }

  it('the snow does move, and all of it is inside the no-preference block (so the check above means something)', () => {
    const inside = christmas.slice(christmas.indexOf('@media (prefers-reduced-motion: no-preference)'));
    expect(inside).toMatch(/animation\s*:/);
    expect(inside).toMatch(/@keyframes snow-fall-near/);
    expect(inside).toMatch(/@keyframes snow-fall-far/);
  });

  it('the helper really removes nested blocks (the keyframes sit inside the media block)', () => {
    const sample =
      '.a { color: red; } @media (prefers-reduced-motion: no-preference) { .b { animation: x 1s; } @keyframes x { from { opacity: 0; } } } .c { color: blue; }';
    expect(withoutNoPreferenceBlocks(sample)).toBe('.a { color: red; }  .c { color: blue; }');
  });
});

describe('there is no snow at all when the user asks for reduced motion (R8.5)', () => {
  const outside = withoutComments(withoutNoPreferenceBlocks(christmas));

  it('draws no snow layer outside the no-preference block: not even a still one', () => {
    expect(outside).not.toMatch(/::before/);
    // ::after is used once outside the block, for the gift tag hole. The next test pins that down exactly.
  });

  it('only the gift tag hole uses a pseudo-element outside the block', () => {
    const uses = [...outside.matchAll(/([^{}]+)::after\s*\{/g)].map((m) => m[1]!.trim());
    expect(uses).toEqual(['.gift-tag']);
  });

  it('the snow layers are inside the block, in two layers, and use flake colours that suit cream', () => {
    const inside = christmas.slice(christmas.indexOf('@media (prefers-reduced-motion: no-preference)'));
    expect(inside).toMatch(/\[data-theme='christmas'\]::before/);
    expect(inside).toMatch(/\[data-theme='christmas'\]::after/);
  });
});

describe('the snow never covers the content (R8.8)', () => {
  it('sits behind the app (z-index 0 against the app above it) and ignores the pointer', () => {
    const inside = christmas.slice(christmas.indexOf('@media (prefers-reduced-motion: no-preference)'));
    const layerRule = inside.slice(inside.indexOf("[data-theme='christmas']::before,"), inside.indexOf('}', inside.indexOf("[data-theme='christmas']::before,")));
    expect(layerRule).toMatch(/z-index:\s*0/);
    expect(layerRule).toMatch(/pointer-events:\s*none/);
    expect(layerRule).toMatch(/position:\s*fixed/);
    expect(base).toMatch(/\.app\s*\{[^}]*z-index:\s*1/);
    expect(base).toMatch(/\.app\s*\{[^}]*position:\s*relative/);
  });
});

describe('no leftover Halloween styling', () => {
  it('has none of the old class names or words in the stylesheets', () => {
    for (const old of ['tombstone', 'ghost', 'fog', 'graveyard', 'eerie', 'halloween', 'costume']) {
      expect(withoutComments(christmas).toLowerCase(), old).not.toContain(old);
      expect(withoutComments(base).toLowerCase(), old).not.toContain(old);
    }
  });

  it('the data-theme attribute the app sets is the one the stylesheet targets', () => {
    expect(christmas).toContain("[data-theme='christmas']");
    expect(christmas).not.toContain("[data-theme='graveyard']");
    expect(christmas).toContain(BRIGHT_CHRISTMAS);
  });
});

describe('the gift tag (R8.2)', () => {
  const rule = (selector: string) => {
    const start = christmas.indexOf(`${selector} {`);
    return christmas.slice(start, christmas.indexOf('}', start));
  };

  it('has rounded corners', () => {
    expect(rule('.gift-tag')).toMatch(/border-radius:\s*[\d.]+rem/);
  });

  it('has a ribbon strip along the top made of red and green stripes', () => {
    const ribbon = rule('.gift-tag-ribbon');
    expect(ribbon).toMatch(/repeating-linear-gradient/);
    expect(ribbon).toContain('var(--red)');
    expect(ribbon).toContain('var(--green)');
    expect(ribbon).toMatch(/inset:\s*0 0 auto 0/); // along the top edge
  });
});
