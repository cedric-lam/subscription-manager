// @vitest-environment jsdom
// The music button, mounted in the REAL app in a simulated browser [R11.1 to R11.4]. This is the test that clicks.

import { afterEach, describe, expect, it } from 'vitest';
import App from '../src/App.tsx';
import type { MusicPlayer, StartResult } from '../src/audio/musicPlayer.ts';
import { MusicToggle } from '../src/components/MusicToggle.tsx';
import { buttonNamed, click, installDialogPolyfill, mount } from './domHelpers.tsx';
import type { Mounted } from './domHelpers.tsx';
import { makeStore } from './screenHelpers.tsx';

installDialogPolyfill();

/** A music player that only records what the screen asked of it. It makes no sound. */
class SpyPlayer implements MusicPlayer {
  events: string[] = [];
  playing = false;
  nextStart: StartResult = { ok: true };
  start(): StartResult {
    this.events.push('start');
    if (this.nextStart.ok) this.playing = true;
    return this.nextStart;
  }
  stop(): void {
    this.events.push('stop');
    this.playing = false;
  }
  isPlaying(): boolean {
    return this.playing;
  }
}

const musicButton = (root: ParentNode) => buttonNamed(root, 'Christmas music');
const starts = (p: SpyPlayer) => p.events.filter((e) => e === 'start').length;

let mounted: Mounted | null = null;
afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

describe('the music button on its own', () => {
  it('starts OFF and does nothing until it is clicked (never autoplay)', () => {
    const player = new SpyPlayer();
    mounted = mount(<MusicToggle player={player} />);
    expect(musicButton(mounted.container).textContent).toBe('Christmas music: Off');
    expect(musicButton(mounted.container).getAttribute('aria-pressed')).toBe('false');
    expect(player.events).toEqual([]); // nothing started, nothing even stopped
  });

  it('clicking turns it on and starts the music', () => {
    const player = new SpyPlayer();
    mounted = mount(<MusicToggle player={player} />);
    click(musicButton(mounted.container));
    expect(player.events).toEqual(['start']);
    expect(musicButton(mounted.container).textContent).toBe('Christmas music: On');
    expect(musicButton(mounted.container).getAttribute('aria-pressed')).toBe('true');
  });

  it('clicking again turns it off and stops the music', () => {
    const player = new SpyPlayer();
    mounted = mount(<MusicToggle player={player} />);
    click(musicButton(mounted.container));
    click(musicButton(mounted.container));
    expect(player.events).toEqual(['start', 'stop']);
    expect(musicButton(mounted.container).textContent).toBe('Christmas music: Off');
    expect(musicButton(mounted.container).getAttribute('aria-pressed')).toBe('false');
    expect(player.playing).toBe(false);
  });

  it('can be switched on and off repeatedly', () => {
    const player = new SpyPlayer();
    mounted = mount(<MusicToggle player={player} />);
    for (let i = 0; i < 3; i += 1) {
      click(musicButton(mounted.container));
      click(musicButton(mounted.container));
    }
    expect(player.events).toEqual(['start', 'stop', 'start', 'stop', 'start', 'stop']);
  });

  it('removing the button while music plays stops the music', () => {
    const player = new SpyPlayer();
    mounted = mount(<MusicToggle player={player} />);
    click(musicButton(mounted.container));
    expect(player.playing).toBe(true);
    mounted.unmount();
    mounted = null;
    expect(player.playing).toBe(false);
    expect(player.events.at(-1)).toBe('stop');
  });

  it('shows a message and stays off when the browser cannot play sound', () => {
    const player = new SpyPlayer();
    player.nextStart = { ok: false, error: 'This browser cannot play sound here, so the music stays off.' };
    mounted = mount(<MusicToggle player={player} />);
    click(musicButton(mounted.container));
    expect(musicButton(mounted.container).textContent).toBe('Christmas music: Off');
    expect(musicButton(mounted.container).getAttribute('aria-pressed')).toBe('false');
    expect(mounted.container.querySelector('[role="alert"]')?.textContent).toContain('cannot play sound');
  });

  it('clears that message the next time it works', () => {
    const player = new SpyPlayer();
    player.nextStart = { ok: false, error: 'No sound.' };
    mounted = mount(<MusicToggle player={player} />);
    click(musicButton(mounted.container));
    expect(mounted.container.querySelector('[role="alert"]')).not.toBeNull();
    player.nextStart = { ok: true };
    click(musicButton(mounted.container));
    expect(mounted.container.querySelector('[role="alert"]')).toBeNull();
    expect(musicButton(mounted.container).getAttribute('aria-pressed')).toBe('true');
  });
});

describe('the music button in the real app (R11.3)', () => {
  it('is not on the Active view, and playing never starts just by opening the Naughty List', () => {
    const player = new SpyPlayer();
    const { store } = makeStore();
    mounted = mount(<App store={store} musicPlayer={player} />);
    expect(mounted.container.textContent).not.toContain('Christmas music');

    click(buttonNamed(mounted.container, 'Naughty List'));
    expect(mounted.container.textContent).toContain('Christmas music: Off');
    expect(player.events).toEqual([]);
    expect(starts(player)).toBe(0);
  });

  it('LEAVING the Naughty List view stops the music', () => {
    const player = new SpyPlayer();
    const { store } = makeStore();
    mounted = mount(<App store={store} initialView="naughty" musicPlayer={player} />);
    click(musicButton(mounted.container));
    expect(player.playing).toBe(true);

    click(buttonNamed(mounted.container, 'Active ('));
    expect(player.playing).toBe(false);
    expect(player.events).toEqual(['start', 'stop']);
    expect(mounted.container.textContent).not.toContain('Christmas music');
  });

  it('coming back to the Naughty List finds the music OFF: it never resumes by itself', () => {
    const player = new SpyPlayer();
    const { store } = makeStore();
    mounted = mount(<App store={store} initialView="naughty" musicPlayer={player} />);
    click(musicButton(mounted.container));
    click(buttonNamed(mounted.container, 'Active ('));
    click(buttonNamed(mounted.container, 'Naughty List'));

    expect(musicButton(mounted.container).textContent).toBe('Christmas music: Off');
    expect(musicButton(mounted.container).getAttribute('aria-pressed')).toBe('false');
    expect(starts(player)).toBe(1); // only the one click started it
    expect(player.playing).toBe(false);
  });

  it('turning it off with the button stops it, and then leaving does not stop a second time needlessly', () => {
    const player = new SpyPlayer();
    const { store } = makeStore();
    mounted = mount(<App store={store} initialView="naughty" musicPlayer={player} />);
    click(musicButton(mounted.container));
    click(musicButton(mounted.container));
    expect(player.playing).toBe(false);
    click(buttonNamed(mounted.container, 'Active ('));
    expect(player.playing).toBe(false);
    expect(starts(player)).toBe(1);
  });

  it('works with gift tags on the list too', () => {
    const player = new SpyPlayer();
    const { store } = makeStore();
    store.cancelSubscription('seed-x-premium');
    mounted = mount(<App store={store} initialView="naughty" musicPlayer={player} />);
    expect(mounted.container.textContent).toContain('X Premium');
    click(musicButton(mounted.container));
    expect(player.playing).toBe(true);
    click(buttonNamed(mounted.container, 'Active ('));
    expect(player.playing).toBe(false);
  });

  it('with the real player and no WebAudio (as here), the button shows the message and stays off', () => {
    const { store } = makeStore();
    mounted = mount(<App store={store} initialView="naughty" />);
    click(musicButton(mounted.container));
    expect(musicButton(mounted.container).textContent).toBe('Christmas music: Off');
    expect(mounted.container.textContent).toContain('cannot play sound');
  });
});
