// Short confirmations shown after an action, so a card that disappears never leaves the user guessing.
// Pure text, so the wording is tested.

export const movedToGraveyard = (name: string): string =>
  `${name} moved to the Graveyard. It no longer counts in the totals.`;

export const resurrected = (name: string): string => `${name} is back in the Active list.`;

export const deleted = (name: string): string => `${name} was deleted.`;
