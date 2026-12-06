// Where keyboard focus goes when the element the user was on has been removed [R8.9].
//
// Without this, removing a card (Mark cancelled, Delete, Restore, Delete forever) or a banner leaves focus on the
// page body: the focus ring vanishes and a keyboard or screen-reader user has to start again from the top.

/** The ids of the elements that can receive focus after something is removed. Each has tabindex="-1". */
export const FOCUS_TARGETS = {
  /** The app title. Used when the whole screen is replaced, for example after Reset on the error screen. */
  appTitle: 'app-title',
  /** The "Subscriptions" heading of the Active view. */
  activeList: 'list-title',
  /** The "The Naughty List" heading of the Naughty List view. */
  naughtyList: 'naughty-list-title',
} as const;

/** Move focus to the element with this id. Returns true when it worked. Safe when the element does not exist. */
export function focusById(id: string): boolean {
  const element = document.getElementById(id);
  if (!element) return false;
  element.focus();
  return document.activeElement === element;
}
