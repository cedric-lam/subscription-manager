// @vitest-environment jsdom
// The Bright / Dark switch in the REAL app, in a simulated browser [R12]: a click, the page attribute, the saved choice,
// a reload, and the system setting.

import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App.tsx';
import type { MusicPlayer, StartResult } from '../src/audio/musicPlayer.ts';
import { browserColorModeDeps, COLOR_MODE_KEY, createColorModeStore } from '../src/state/colorMode.ts';
import type { ColorModeStore } from '../src/state/colorMode.ts';
import { FOCUS_TARGETS } from '../src/ui/focus.ts';
import { click, installDialogPolyfill, mount } from './domHelpers.tsx';
import type { Mounted } from './domHelpers.tsx';
import { FakeStore } from './helpers.ts';
import { STORAGE_KEY } from '../src/data/storage.ts';
import { makeStore } from './screenHelpers.tsx';

installDialogPolyfill();

/** A system setting the test can flip, standing in for window.matchMedia. */
class FakeMediaQuery {
  matches: boolean;
  listeners = new Set<(event: { matches: boolean }) => void>();
  constructor(dark: boolean) {
    this.matches = dark;
  }
  addEventListener(_type: string, listener: (event: { matches: boolean }) => void) {
    this.listeners.add(listener);
  }
  removeEventListener(_type: string, listener: (event: { matches: boolean }) => void) {
    this.listeners.delete(listener);
  }
  flip(dark: boolean) {
    this.matches = dark;
    act(() => {
      for (const listener of [...this.listeners]) listener({ matches: dark });
    });
  }
}

let system: FakeMediaQuery;
const stores: ColorModeStore[] = [];
let mounted: Mounted | null = null;

/** A mode store built from the REAL browser pieces (the real localStorage and the real <html> element). */
function newModeStore(): ColorModeStore {
  const store = createColorModeStore(browserColorModeDeps());
  stores.push(store);
  return store;
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-mode');
  system = new FakeMediaQuery(false);
  vi.stubGlobal('matchMedia', (query: string) => {
    expect(query).toBe('(prefers-color-scheme: dark)');
    return system;
  });
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
  for (const store of stores.splice(0)) store.dispose();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('data-mode');
  localStorage.clear();
});

const modeSwitch = (root: ParentNode = document) => root.querySelector<HTMLButtonElement>('button[role="switch"]')!;
const htmlMode = () => document.documentElement.getAttribute('data-mode');
const app = (options: { initialView?: 'active' | 'naughty'; music?: MusicPlayer } = {}) => {
  const modeStore = newModeStore();
  const { store } = makeStore();
  mounted = mount(
    <App
      store={store}
      colorModeStore={modeStore}
      {...(options.initialView ? { initialView: options.initialView } : {})}
      {...(options.music ? { musicPlayer: options.music } : {})}
    />,
  );
  return { modeStore, store };
};

describe('the switch in the header (R12.1)', () => {
  it('is in the header, labelled Bright and Dark, on the Active view', () => {
    app();
    const header = mounted!.container.querySelector('header')!;
    const found = modeSwitch(header);
    expect(found).not.toBeNull();
    // The two words are separate elements with the track between them, so check them one by one, in order.
    const words = [...found.querySelectorAll('.mode-switch-text')].map((el) => el.textContent);
    expect(words).toEqual(['Bright', 'Dark']);
  });

  it('is there on the Naughty List view too', () => {
    app({ initialView: 'naughty' });
    expect(modeSwitch(mounted!.container.querySelector('header')!)).not.toBeNull();
  });

  it('is a real button: Tab, Enter and Space work by themselves, and it is not skipped by Tab', () => {
    app();
    const found = modeSwitch();
    expect(found.tagName).toBe('BUTTON');
    expect(found.type).toBe('button');
    expect(found.disabled).toBe(false);
    expect(found.getAttribute('tabindex')).toBeNull(); // not removed from the tab order
  });

  it('says what it is to a screen reader: a switch called "Dark mode" that is on or off', () => {
    app();
    expect(modeSwitch().getAttribute('role')).toBe('switch');
    expect(modeSwitch().getAttribute('aria-label')).toBe('Dark mode');
    expect(modeSwitch().getAttribute('aria-checked')).toBe('false');
  });

  it('shows which mode is on in WORDS (bold and underlined), not by colour alone', () => {
    app();
    const marked = () => [...modeSwitch().querySelectorAll('.mode-switch-text')].map((el) => `${el.textContent}:${el.getAttribute('data-on')}`);
    expect(marked()).toEqual(['Bright:true', 'Dark:false']);
    click(modeSwitch());
    expect(marked()).toEqual(['Bright:false', 'Dark:true']);
  });

  it('keeps the track and thumb out of the screen reader\'s way', () => {
    app();
    expect(modeSwitch().querySelector('.mode-switch-track')?.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('toggling (R12.1, R12.5)', () => {
  it('a click turns dark mode on and off, on the <html> element', () => {
    app();
    expect(htmlMode()).toBe('bright');
    click(modeSwitch());
    expect(htmlMode()).toBe('dark');
    expect(modeSwitch().getAttribute('aria-checked')).toBe('true');
    click(modeSwitch());
    expect(htmlMode()).toBe('bright');
    expect(modeSwitch().getAttribute('aria-checked')).toBe('false');
  });

  it('puts the mode on <html>, which is above every view and dialog, not on a wrapper that dialogs might sit outside', () => {
    app();
    click(modeSwitch());
    const html = document.documentElement;
    expect(html.getAttribute('data-mode')).toBe('dark');
    expect(mounted!.container.querySelector('[data-mode]')).toBeNull(); // not set on anything inside the app
    // An open dialog is inside <html>, so it gets the mode too.
    click([...mounted!.container.querySelectorAll('button')].find((b) => b.textContent === 'Rates')!);
    const dialog = document.querySelector('dialog[open]')!;
    expect(dialog.closest('html')).toBe(html);
    expect(html.getAttribute('data-mode')).toBe('dark');
  });

  it('keeps keyboard focus on the switch after it is pressed', () => {
    app();
    const found = modeSwitch();
    found.focus();
    click(found);
    expect(document.activeElement).toBe(found);
    click(found);
    expect(document.activeElement).toBe(found);
  });

  it('the mode survives switching between the Active view and the Naughty List', () => {
    app();
    click(modeSwitch());
    const tabs = [...mounted!.container.querySelectorAll('nav button')];
    click(tabs.find((b) => (b.textContent ?? '').includes('Naughty List'))!);
    expect(htmlMode()).toBe('dark');
    expect(modeSwitch().getAttribute('aria-checked')).toBe('true');
    click([...mounted!.container.querySelectorAll('nav button')].find((b) => (b.textContent ?? '').includes('Active'))!);
    expect(htmlMode()).toBe('dark');
  });

  it('does not touch the app\'s data: toggling saves nothing to the subscription storage', () => {
    const { store } = app();
    const before = store.getState();
    click(modeSwitch());
    click(modeSwitch());
    expect(store.getState()).toBe(before);
  });
});

describe('the default follows the system (R12.2)', () => {
  it('a bright system gives bright mode, and writes nothing to storage', () => {
    system.matches = false;
    app();
    expect(htmlMode()).toBe('bright');
    expect(modeSwitch().getAttribute('aria-checked')).toBe('false');
    expect(localStorage.getItem(COLOR_MODE_KEY)).toBeNull();
  });

  it('a dark system gives dark mode, and writes nothing to storage', () => {
    system.matches = true;
    app();
    expect(htmlMode()).toBe('dark');
    expect(modeSwitch().getAttribute('aria-checked')).toBe('true');
    expect(localStorage.getItem(COLOR_MODE_KEY)).toBeNull();
  });

  it('follows the system while open, until the user chooses', () => {
    app();
    system.flip(true);
    expect(htmlMode()).toBe('dark');
    expect(modeSwitch().getAttribute('aria-checked')).toBe('true');
    system.flip(false);
    expect(htmlMode()).toBe('bright');
    expect(localStorage.getItem(COLOR_MODE_KEY)).toBeNull();
  });

  it('stops following the system after a manual choice', () => {
    app();
    click(modeSwitch()); // user chooses dark
    system.flip(true);
    system.flip(false);
    expect(htmlMode()).toBe('dark');
  });
});

describe('remembering the choice (R12.3)', () => {
  it('a manual toggle is saved in localStorage as just the word', () => {
    app();
    click(modeSwitch());
    expect(localStorage.getItem(COLOR_MODE_KEY)).toBe('dark');
    click(modeSwitch());
    expect(localStorage.getItem(COLOR_MODE_KEY)).toBe('bright');
    expect(localStorage.length).toBe(1); // nothing else was written
  });

  it('after a reload the saved choice is used: dark stays dark with a BRIGHT system', () => {
    app();
    click(modeSwitch()); // chooses dark, system is bright
    mounted!.unmount();
    mounted = null;
    document.documentElement.removeAttribute('data-mode'); // a fresh page

    system.matches = false;
    app();
    expect(htmlMode()).toBe('dark');
    expect(modeSwitch().getAttribute('aria-checked')).toBe('true');
  });

  it('after a reload the saved choice is used: bright stays bright with a DARK system', () => {
    system.matches = true;
    app(); // starts dark by the system
    click(modeSwitch()); // chooses bright
    expect(htmlMode()).toBe('bright');
    mounted!.unmount();
    mounted = null;
    document.documentElement.removeAttribute('data-mode');

    app();
    expect(htmlMode()).toBe('bright');
    expect(modeSwitch().getAttribute('aria-checked')).toBe('false');
  });

  it('a damaged saved value is ignored and the system is followed', () => {
    localStorage.setItem(COLOR_MODE_KEY, 'purple');
    system.matches = true;
    app();
    expect(htmlMode()).toBe('dark');
  });

  it('blocked storage: the switch still works for the visit and says the choice was not saved', () => {
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      app();
      click(modeSwitch());
      expect(htmlMode()).toBe('dark');
      expect(mounted!.container.textContent).toContain('Not saved: this browser blocks storage');
      expect(localStorage.getItem(COLOR_MODE_KEY)).toBeNull();
    } finally {
      vi.restoreAllMocks();
      Storage.prototype.setItem = real;
    }
  });

  it('shows no "not saved" note when saving works', () => {
    app();
    click(modeSwitch());
    expect(mounted!.container.textContent).not.toContain('Not saved');
  });
});

describe('everything else is unchanged (R12.7)', () => {
  /** A music player that only records what the screen asked of it. It makes no sound. */
  class SpyPlayer implements MusicPlayer {
    events: string[] = [];
    start(): StartResult {
      this.events.push('start');
      return { ok: true };
    }
    stop(): void {
      this.events.push('stop');
    }
    isPlaying(): boolean {
      return false;
    }
  }

  it('toggling the mode never starts or stops the music, and the music button stays off', () => {
    const music = new SpyPlayer();
    app({ initialView: 'naughty', music });
    click(modeSwitch());
    click(modeSwitch());
    expect(music.events).toEqual([]);
    expect(mounted!.container.textContent).toContain('Christmas music: Off');
  });

  it('the music button still works in dark mode', () => {
    const music = new SpyPlayer();
    app({ initialView: 'naughty', music });
    click(modeSwitch());
    click([...mounted!.container.querySelectorAll('button')].find((b) => (b.textContent ?? '').includes('Christmas music'))!);
    expect(music.events).toEqual(['start']);
  });

  it('keyboard focus handling still works in dark mode: Mark cancelled lands on the Subscriptions heading', () => {
    app();
    click(modeSwitch());
    const opener = [...mounted!.container.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Mark X Premium as cancelled')!;
    opener.focus();
    click(opener);
    const confirm = [...document.querySelectorAll('dialog[open] button')].find((b) => (b.textContent ?? '').trim() === 'Mark cancelled')!;
    click(confirm);
    expect(document.activeElement?.id).toBe(FOCUS_TARGETS.activeList);
  });

  it('the error screen gets the mode too, because it is on <html>', () => {
    const modeStore = newModeStore();
    const { store } = makeStore('2026-12-05', { storage: new FakeStore({ [STORAGE_KEY]: '{broken' }) });
    system.matches = true;
    const dark = createColorModeStore(browserColorModeDeps());
    stores.push(dark);
    mounted = mount(<App store={store} colorModeStore={modeStore} />);
    expect(mounted.container.textContent).toContain('Your saved data could not be loaded');
    expect(htmlMode()).toBe('dark');
  });
});
