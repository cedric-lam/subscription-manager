// The Bright / Dark switch in the header [R12.1].
//
// One real <button role="switch">, so Tab, Enter and Space all work with no extra code. The two labels are visible
// words, and the active one is bold and underlined, so the state never relies on colour alone. Screen readers hear
// "Dark mode, switch, on" or "off".

import { useColorMode } from '../state/useColorMode.ts';
import type { ColorModeStore } from '../state/colorMode.ts';

interface ModeSwitchProps {
  /** Tests pass their own store. The real app uses the shared one. */
  store?: ColorModeStore;
}

export function ModeSwitch({ store }: ModeSwitchProps) {
  const { state, store: active } = useColorMode(store);
  const dark = state.mode === 'dark';
  return (
    <div className="mode-switch-wrap">
      <button
        type="button"
        role="switch"
        aria-checked={dark}
        aria-label="Dark mode"
        className="mode-switch"
        onClick={() => active.toggle()}
      >
        <span className="mode-switch-text" data-on={!dark}>
          Bright
        </span>
        <span className="mode-switch-track" aria-hidden="true">
          <span className="mode-switch-thumb" />
        </span>
        <span className="mode-switch-text" data-on={dark}>
          Dark
        </span>
      </button>
      {state.source === 'user' && !state.saved ? (
        <span className="field-hint" role="status">
          Not saved: this browser blocks storage, so the choice lasts only until you close the page.
        </span>
      ) : null}
    </div>
  );
}
