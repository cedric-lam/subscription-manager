// Short confirmations shown after an action, so a card that disappears never leaves the user guessing.
// Pure text, so the wording is tested.

export const movedToNaughty = (name: string): string =>
  `${name} moved to the Naughty List. It no longer counts in the totals.`;

export const restored = (name: string): string => `${name} is back in the Active list.`;

export const deleted = (name: string): string => `${name} was deleted.`;

export const exported = (filename: string): string => `Backup saved as ${filename}. Keep it somewhere private: it contains your account details.`;

export const imported = (subscriptions: number, categories: number, exportedOn: string): string =>
  `Backup from ${exportedOn} restored: ${subscriptions} ${subscriptions === 1 ? 'subscription' : 'subscriptions'} and ${categories} ${categories === 1 ? 'category' : 'categories'}. Everything you had before was replaced.`;
