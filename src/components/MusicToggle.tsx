// The music button on the Naughty List view [R11]. It is OFF every time the view opens and never plays by itself:
// nothing starts until the user presses the button. The music stops when the button is pressed again, and when the
// user leaves the view, because this component is removed from the page and its cleanup stops the player [R11.3].

import { useEffect, useState } from 'react';
import { createMusicPlayer } from '../audio/musicPlayer.ts';
import type { MusicPlayer } from '../audio/musicPlayer.ts';

interface MusicToggleProps {
  /** Tests pass a fake player. The real app creates its own. Creating a player does not make any sound. */
  player?: MusicPlayer;
}

export function MusicToggle({ player }: MusicToggleProps) {
  const [instance] = useState<MusicPlayer>(() => player ?? createMusicPlayer());
  const [on, setOn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Leaving the view removes this component. Whatever is playing must stop with it.
  useEffect(() => () => instance.stop(), [instance]);

  const toggle = () => {
    if (on) {
      instance.stop();
      setOn(false);
      setError(null);
      return;
    }
    const result = instance.start();
    if (result.ok) {
      setOn(true);
      setError(null);
    } else {
      setError(result.error);
    }
  };

  return (
    <div className="music-toggle">
      <button type="button" className="btn btn-small" aria-pressed={on} onClick={toggle}>
        Christmas music: {on ? 'On' : 'Off'}
      </button>
      {error ? (
        <span className="field-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
