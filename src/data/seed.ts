// Chooses which seed the app starts with [R7.8]:
//   - src/data/seed.local.ts, if the file exists (your real accounts, git-ignored), otherwise
//   - the committed example seed with fake accounts.
//
// import.meta.glob is a Vite feature. When the file does not exist it simply finds nothing,
// so a fresh clone builds and runs without any error.

import type { SeedData } from '../domain/types.ts';
import { exampleSeed } from './seed.example.ts';

const localModules = import.meta.glob<{ localSeed?: SeedData }>('./seed.local.ts', { eager: true });

const localSeed = Object.values(localModules)[0]?.localSeed;

/** The seed the app loads on first run and on "Reset to seed data". */
export const activeSeed: SeedData = localSeed ?? exampleSeed;

/** True when the app is using your local seed instead of the example. */
export const usingLocalSeed: boolean = localSeed !== undefined;

export { exampleSeed };
