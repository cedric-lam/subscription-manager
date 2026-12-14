// @vitest-environment jsdom
// The small script in index.html that sets the mode BEFORE the first paint [R12.4]. The same rule also lives in
// src/state/colorMode.ts, so this test runs the REAL script text from index.html and checks that the two always agree.
// If they ever drifted apart, a dark-mode user would see a bright flash on every page load.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COLOR_MODE_KEY, parseStoredMode, resolveMode } from '../src/state/colorMode.ts';

// Resolved from the project folder (where the tests are run from). import.meta.url is not a file: URL under jsdom.
const indexHtml = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');

/** The text of the first plain <script> in index.html (not the module script that starts the app). */
function inlineScript(): string {
  const match = /<script>([\s\S]*?)<\/script>/.exec(indexHtml);
  if (!match) throw new Error('no inline script found in index.html');
  return match[1]!;
}

/** Run the page script, as the browser would, with a saved value and a system setting. Returns the mode it set. */
function runScript(saved: string | null, systemDark: boolean | 'no-matchMedia' | 'throws'): string | null {
  document.documentElement.removeAttribute('data-mode');
  localStorage.clear();
  if (saved !== null) localStorage.setItem(COLOR_MODE_KEY, saved);

  if (systemDark === 'no-matchMedia') vi.stubGlobal('matchMedia', undefined);
  else if (systemDark === 'throws')
    vi.stubGlobal('matchMedia', () => {
      throw new Error('blocked');
    });
  else vi.stubGlobal('matchMedia', () => ({ matches: systemDark }));

  new Function(inlineScript())();
  return document.documentElement.getAttribute('data-mode');
}

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.documentElement.removeAttribute('data-mode');
  localStorage.clear();
});

describe('the page script agrees with the app logic (R12.4)', () => {
  const saved: Array<string | null> = [null, 'bright', 'dark', '', 'Dark', 'light', 'purple', ' dark', '1', '{"mode":"dark"}'];

  for (const value of saved) {
    for (const system of [false, true]) {
      it(`saved ${JSON.stringify(value)}, system ${system ? 'dark' : 'bright'}: same mode as the app`, () => {
        const expected = resolveMode(parseStoredMode(value), system);
        expect(runScript(value, system)).toBe(expected);
      });
    }
  }
});

describe('the page script, case by case', () => {
  it('uses the saved choice over the system, both ways', () => {
    expect(runScript('dark', false)).toBe('dark');
    expect(runScript('bright', true)).toBe('bright');
  });

  it('follows the system when nothing is saved', () => {
    expect(runScript(null, true)).toBe('dark');
    expect(runScript(null, false)).toBe('bright');
  });

  it('ignores a damaged saved value and follows the system', () => {
    expect(runScript('purple', true)).toBe('dark');
    expect(runScript('Dark', false)).toBe('bright');
  });

  it('never saves anything: it only reads', () => {
    runScript(null, true);
    expect(localStorage.length).toBe(0);
  });

  it('with no matchMedia it falls back to bright instead of crashing', () => {
    expect(runScript(null, 'no-matchMedia')).toBe('bright');
  });

  it('with a matchMedia that throws it falls back to bright instead of crashing', () => {
    expect(runScript(null, 'throws')).toBe('bright');
  });

  it('with blocked storage it falls back to the system instead of crashing', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    document.documentElement.removeAttribute('data-mode');
    expect(() => new Function(inlineScript())()).not.toThrow();
    expect(document.documentElement.getAttribute('data-mode')).toBe('dark');
  });

  it('uses the same storage key and the same media query as the app', () => {
    const script = inlineScript();
    expect(script).toContain(`'${COLOR_MODE_KEY}'`);
    expect(script).toContain("'(prefers-color-scheme: dark)'");
  });
});

describe('where the script sits in index.html', () => {
  it('is in the <head>, before the module script that starts the app, so the mode is set before the first paint', () => {
    const head = indexHtml.slice(indexHtml.indexOf('<head>'), indexHtml.indexOf('</head>'));
    expect(head).toContain('<script>');
    expect(indexHtml.indexOf('<script>')).toBeLessThan(indexHtml.indexOf('<script type="module"'));
  });

  it('is plain and synchronous: not a module and not deferred', () => {
    const tag = /<script([^>]*)>/.exec(indexHtml)![1]!;
    expect(tag).not.toMatch(/type=|defer|async/);
  });

  it('is small, so it does not slow the first paint', () => {
    expect(inlineScript().length).toBeLessThan(1200);
  });

  it('loads nothing and contacts nothing', () => {
    const code = inlineScript().replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/fetch\s*\(|XMLHttpRequest|import\s*\(|https?:\/\//);
  });
});
