// @vitest-environment jsdom
// The Backup dialog in the REAL app, in a simulated browser [R10]: clicks, a chosen file, the summary, and the replace.

import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Replace the function that saves a file to the user's device with a spy. The tests read what WOULD have been saved.
const downloads: Array<{ filename: string; text: string }> = [];
vi.mock('../src/ui/download.ts', () => ({
  downloadTextFile: (filename: string, text: string) => {
    downloads.push({ filename, text });
  },
}));

import App from '../src/App.tsx';
import { exampleSeed } from '../src/data/seed.example.ts';
import { buildInitialData } from '../src/data/storage.ts';
import { buildBackup, parseBackup } from '../src/domain/backup.ts';
import type { AppData } from '../src/domain/types.ts';
import { describeSummary } from '../src/ui/format.ts';
import { buttonNamed, click, installDialogPolyfill, mount } from './domHelpers.tsx';
import type { Mounted } from './domHelpers.tsx';
import { makeStore } from './screenHelpers.tsx';

installDialogPolyfill();

const TODAY = '2026-12-05';
let mounted: Mounted | null = null;

beforeEach(() => {
  downloads.length = 0;
});
afterEach(() => {
  mounted?.unmount();
  mounted = null;
  document.body.innerHTML = '';
});

const textOf = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const dialog = () => document.querySelector('dialog');

/** Choose a file in the dialog's file input, and wait for the app to read and check it. */
async function chooseFile(contents: string, name = 'my-backup.json') {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error('no file input');
  const file = new File([contents], name, { type: 'application/json' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
    // file.text() and the checking finish on later ticks.
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** A backup file made from a different state of the app. */
function backupText(mutate?: (data: AppData) => void): string {
  const data = buildInitialData(exampleSeed);
  mutate?.(data);
  return buildBackup(data, '2026-11-30').json;
}

const openBackup = (container: HTMLElement) => click(buttonNamed(container, 'Backup'));

describe('the Backup dialog opens (R10)', () => {
  it('from the toolbar, labelled, with export and import parts', () => {
    const { store } = makeStore();
    mounted = mount(<App store={store} />);
    expect(dialog()).toBeNull();
    openBackup(mounted.container);
    expect(dialog()).not.toBeNull();
    expect(textOf(dialog())).toContain('Save a backup');
    expect(textOf(dialog())).toContain('Restore from a backup');
  });

  it('warns that the file contains personal details (R10.8)', () => {
    const { store } = makeStore();
    mounted = mount(<App store={store} />);
    openBackup(mounted.container);
    expect(textOf(dialog())).toContain('This file contains personal details');
    expect(textOf(dialog())).toContain('account names and email addresses');
    expect(dialog()?.querySelector('[role="note"]')).not.toBeNull();
  });

  it('says that restoring replaces everything and does not add to it (R10.5)', () => {
    const { store } = makeStore();
    mounted = mount(<App store={store} />);
    openBackup(mounted.container);
    expect(textOf(dialog())).toContain('Restoring replaces everything');
  });

  it('has a labelled file chooser that accepts JSON', () => {
    const { store } = makeStore();
    mounted = mount(<App store={store} />);
    openBackup(mounted.container);
    const input = dialog()!.querySelector<HTMLInputElement>('input[type="file"]')!;
    expect(input.accept).toContain('.json');
    const label = dialog()!.querySelector(`label[for="${input.id}"]`);
    expect(textOf(label)).toBe('Backup file');
  });

  it('closes with the Close button, and does nothing to the data', () => {
    const { store } = makeStore();
    const before = store.getState();
    mounted = mount(<App store={store} />);
    openBackup(mounted.container);
    click(buttonNamed(dialog()!, 'Close'));
    expect(dialog()).toBeNull();
    expect(store.getState()).toBe(before);
  });
});

describe('export (R10.1)', () => {
  it('downloads one file named with today\'s date, and shows a confirmation', () => {
    const { store } = makeStore(TODAY);
    mounted = mount(<App store={store} />);
    openBackup(mounted.container);
    click(buttonNamed(dialog()!, 'Download backup'));

    expect(downloads).toHaveLength(1);
    expect(downloads[0]!.filename).toBe('subscription-manager-backup-2026-12-05.json');
    expect(dialog()).toBeNull();
    expect(textOf(mounted.container)).toContain('Backup saved as subscription-manager-backup-2026-12-05.json');
    expect(textOf(mounted.container)).toContain('contains your account details');
  });

  it('contains the real current data, including cancelled subscriptions, categories and rates', () => {
    const { store } = makeStore(TODAY);
    store.cancelSubscription('seed-x-premium');
    store.addCategory('Hobbies');
    mounted = mount(<App store={store} />);
    openBackup(mounted.container);
    click(buttonNamed(dialog()!, 'Download backup'));

    const file = JSON.parse(downloads[0]!.text) as { subscriptions: Array<{ id: string; status: string }>; categories: Array<{ name: string }>; format: string };
    expect(file.format).toBe('subscription-manager-backup');
    expect(file.subscriptions).toHaveLength(4);
    expect(file.subscriptions.find((s) => s.id === 'seed-x-premium')?.status).toBe('cancelled');
    expect(file.categories.map((c) => c.name)).toContain('Hobbies');
  });

  it('does not change the data', () => {
    const { store } = makeStore(TODAY);
    const before = store.getState();
    mounted = mount(<App store={store} />);
    openBackup(mounted.container);
    click(buttonNamed(dialog()!, 'Download backup'));
    expect(store.getState()).toBe(before);
  });

  it('exports what it can re-import: the downloaded file is a valid backup that gives back the same data', () => {
    const { store } = makeStore(TODAY);
    store.cancelSubscription('seed-x-premium');
    mounted = mount(<App store={store} />);
    openBackup(mounted.container);
    click(buttonNamed(dialog()!, 'Download backup'));
    const parsed = parseBackup(downloads[0]!.text);
    expect(parsed.ok).toBe(true);
    if (parsed.ok && store.getState().phase === 'ready') {
      expect(parsed.data).toEqual((store.getState() as { data: AppData }).data);
    }
  });
});

describe('import: a valid file (R10.5)', () => {
  it('shows a summary and asks before replacing anything, and changes nothing yet', async () => {
    const { store } = makeStore(TODAY);
    const before = store.getState();
    mounted = mount(<App store={store} />);
    openBackup(mounted.container);
    await chooseFile(backupText((d) => d.subscriptions.pop()));

    const text = textOf(dialog());
    expect(text).toContain('my-backup.json is a valid backup');
    expect(text).toContain('Backup made on 2026-11-30');
    expect(text).toContain('3 subscriptions (3 active, 0 cancelled) and 5 categories');
    expect(text).toContain('This replaces ALL your current data');
    expect(buttonNamed(dialog()!, 'Replace my data')).toBeTruthy();
    expect(store.getState()).toBe(before); // nothing has changed yet
  });

  it('REPLACES everything when confirmed: the app now shows exactly the backup, nothing from before', async () => {
    const { store } = makeStore(TODAY);
    store.addSubscription({
      name: 'Only in the app', account: '', price: '10', currency: 'HKD', cycle: 'monthly',
      renewalDate: '2026-12-20', status: 'active', cancelledOn: '', categoryId: '', notes: '',
    });
    mounted = mount(<App store={store} />);
    openBackup(mounted.container);
    await chooseFile(
      backupText((d) => {
        d.subscriptions = d.subscriptions.slice(0, 2);
        d.categories = d.categories.slice(0, 2);
        d.rates = { perUnitHKD: { USD: 7.8 }, updatedOn: '2026-11-01' };
      }),
    );
    click(buttonNamed(dialog()!, 'Replace my data'));

    const state = store.getState();
    expect(state.phase).toBe('ready');
    if (state.phase === 'ready') {
      expect(state.data.subscriptions.map((s) => s.name)).toEqual(['Google AI Pro (Turkey)', 'Google AI Pro (Hong Kong)']);
      expect(state.data.categories.map((c) => c.name)).toEqual(['AI', 'Trading Service']);
      expect(state.data.rates).toEqual({ perUnitHKD: { USD: 7.8 }, updatedOn: '2026-11-01' });
      expect(state.data.subscriptions.map((s) => s.name)).not.toContain('Only in the app');
    }
    expect(dialog()).toBeNull();
    expect(textOf(mounted.container)).toContain('Backup from 2026-11-30 restored: 2 subscriptions and 2 categories');
    expect(textOf(mounted.container)).toContain('Everything you had before was replaced');
  });

  it('the screen then shows the restored data', async () => {
    const { store } = makeStore(TODAY);
    mounted = mount(<App store={store} />);
    openBackup(mounted.container);
    await chooseFile(backupText((d) => (d.subscriptions = d.subscriptions.filter((s) => s.id === 'seed-x-legacy-premium'))));
    click(buttonNamed(dialog()!, 'Replace my data'));
    const page = textOf(mounted.container);
    expect(page).toContain('X Legacy Premium');
    expect(page).toContain('Active (1)');
    expect(page).not.toContain('Google AI Pro (Turkey)');
  });

  it('Cancel on the summary leaves everything as it was', async () => {
    const { store } = makeStore(TODAY);
    const before = store.getState();
    mounted = mount(<App store={store} />);
    openBackup(mounted.container);
    await chooseFile(backupText((d) => (d.subscriptions = [])));
    click(buttonNamed(dialog()!, 'Cancel'));
    expect(store.getState()).toBe(before);
    expect(textOf(dialog())).not.toContain('Replace my data');
    expect(textOf(dialog())).toContain('Save a backup'); // still on the main dialog
  });

  it('counts active and cancelled separately, and says how many become Uncategorized (R10.6)', async () => {
    const { store } = makeStore(TODAY);
    mounted = mount(<App store={store} />);
    openBackup(mounted.container);
    await chooseFile(
      backupText((d) => {
        d.subscriptions = d.subscriptions.map((s, i) => (i === 0 ? { ...s, status: 'cancelled' as const, cancelledOn: '2026-11-01' } : s));
        d.subscriptions[1]!.categoryId = 'not-in-the-file';
      }),
    );
    const text = textOf(dialog());
    expect(text).toContain('4 subscriptions (3 active, 1 cancelled)');
    expect(text).toContain('1 subscription used a category that is not in the file, so it will become Uncategorized.');
  });

  it('restores a backup into an app that is on the Naughty List view and keeps working', async () => {
    const { store } = makeStore(TODAY);
    mounted = mount(<App store={store} initialView="naughty" />);
    openBackup(mounted.container);
    await chooseFile(backupText((d) => (d.subscriptions = d.subscriptions.map((s, i) => (i === 3 ? { ...s, status: 'cancelled' as const, cancelledOn: '2026-11-01' } : s)))));
    click(buttonNamed(dialog()!, 'Replace my data'));
    expect(textOf(mounted.container)).toContain('X Premium');
    expect(textOf(mounted.container)).toContain('Cancelled on 2026-11-01');
  });
});

describe('import: a file that cannot be used (R10.3, R10.4)', () => {
  const badFiles: Array<[string, string, string]> = [
    ['not JSON', '{oops', 'not valid JSON'],
    ['not a backup of this app', '{"hello": "world"}', 'not a backup made by this app'],
    ['an array', '[1,2,3]', 'not an object'],
    ['a different version', backupText().replace('"schemaVersion": 1', '"schemaVersion": 9'), 'different version'],
    ['a bad price', backupText().replace('"priceMinor": 21999', '"priceMinor": -5'), 'price'],
    ['an impossible date', backupText().replace('"renewalDate": "2026-12-16"', '"renewalDate": "2026-02-30"'), 'renewal date'],
    ['an empty file', '', 'not valid JSON'],
  ];

  for (const [label, contents, expected] of badFiles) {
    it(`${label}: names the problem, says nothing was changed, and leaves the data alone`, async () => {
      const { store, storage } = makeStore(TODAY);
      const before = store.getState();
      const writes = storage.writes.length;
      mounted = mount(<App store={store} />);
      openBackup(mounted.container);
      await chooseFile(contents, 'broken.json');

      const alert = textOf(dialog()!.querySelector('.import-problems'));
      expect(alert).toContain('broken.json cannot be used. Nothing was changed.');
      expect(alert).toContain(expected);
      expect(textOf(dialog())).not.toContain('Replace my data');
      expect(store.getState()).toBe(before);
      expect(storage.writes).toHaveLength(writes);
    });
  }

  it('lists every problem in a file with several', async () => {
    const { store } = makeStore(TODAY);
    mounted = mount(<App store={store} />);
    openBackup(mounted.container);
    await chooseFile(backupText().replace('"priceMinor": 21999', '"priceMinor": -5').replace('"cycle": "yearly"', '"cycle": "weekly"'));
    expect(dialog()!.querySelectorAll('.import-problems li').length).toBeGreaterThanOrEqual(2);
  });

  it('after a bad file, choosing a good one replaces the problem message with the summary', async () => {
    const { store } = makeStore(TODAY);
    mounted = mount(<App store={store} />);
    openBackup(mounted.container);
    await chooseFile('{nope', 'bad.json');
    expect(dialog()!.querySelector('.import-problems')).not.toBeNull();
    await chooseFile(backupText(), 'good.json');
    expect(dialog()!.querySelector('.import-problems')).toBeNull();
    expect(textOf(dialog())).toContain('good.json is a valid backup');
  });

  it('after a good file, choosing a bad one removes the Replace button', async () => {
    const { store } = makeStore(TODAY);
    mounted = mount(<App store={store} />);
    openBackup(mounted.container);
    await chooseFile(backupText(), 'good.json');
    expect(textOf(dialog())).toContain('Replace my data');
    await chooseFile('{nope', 'bad.json');
    expect(textOf(dialog())).not.toContain('Replace my data');
    expect(dialog()!.querySelector('.import-problems')).not.toBeNull();
  });

  it('a file that is far too large is refused', async () => {
    const { store } = makeStore(TODAY);
    mounted = mount(<App store={store} />);
    openBackup(mounted.container);
    await chooseFile(' '.repeat(5_000_001), 'huge.json');
    expect(textOf(dialog()!.querySelector('.import-problems'))).toContain('far too large');
  });
});

describe('describeSummary', () => {
  it('has the date, the counts, and a note only when something becomes Uncategorized', () => {
    expect(describeSummary({ exportedOn: '2026-11-30', subscriptions: 1, active: 1, cancelled: 0, categories: 1, uncategorizedFixed: 0 })).toEqual([
      'Backup made on 2026-11-30.',
      '1 subscription (1 active, 0 cancelled) and 1 category.',
    ]);
    expect(describeSummary({ exportedOn: '2026-11-30', subscriptions: 5, active: 3, cancelled: 2, categories: 0, uncategorizedFixed: 2 })).toEqual([
      'Backup made on 2026-11-30.',
      '5 subscriptions (3 active, 2 cancelled) and 0 categories.',
      '2 subscriptions used a category that is not in the file, so they will become Uncategorized.',
    ]);
  });
});
