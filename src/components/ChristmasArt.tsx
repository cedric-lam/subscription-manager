// A small Christmas scene: a tree and a reindeer. Simple inline SVG, no emoji, no images to download.
// Purely decorative, so screen readers skip it (aria-hidden). Colours come from CSS classes in christmas.css,
// so they follow the theme variables.

interface ChristmasArtProps {
  /** "header" is small and sits beside the title. "empty" is larger, for the empty state. */
  size?: 'header' | 'empty';
}

export function ChristmasArt({ size = 'header' }: ChristmasArtProps) {
  return (
    <svg
      className={`christmas-art christmas-art-${size}`}
      viewBox="0 0 220 110"
      role="presentation"
      aria-hidden="true"
      focusable="false"
    >
      {/* The tree */}
      <g transform="translate(50 0)">
        <polygon className="art-tree" points="60,12 28,50 44,50 20,80 40,80 14,106 106,106 80,80 100,80 76,50 92,50" />
        <rect className="art-trunk" x="52" y="100" width="16" height="10" />
        <polygon className="art-star" points="60,0 63,8 72,8 65,13 68,22 60,17 52,22 55,13 48,8 57,8" />
        <circle className="art-ornament-red" cx="50" cy="60" r="4" />
        <circle className="art-ornament-gold" cx="72" cy="72" r="4" />
        <circle className="art-ornament-red" cx="44" cy="88" r="4" />
        <circle className="art-ornament-gold" cx="66" cy="46" r="3.5" />
        <circle className="art-ornament-red" cx="82" cy="92" r="4" />
      </g>

      {/* The reindeer, facing right */}
      <g transform="translate(-6 8)">
        <ellipse className="art-reindeer" cx="48" cy="78" rx="26" ry="14" />
        <rect className="art-reindeer" x="28" y="86" width="5" height="18" rx="2" />
        <rect className="art-reindeer" x="38" y="88" width="5" height="16" rx="2" />
        <rect className="art-reindeer" x="56" y="88" width="5" height="16" rx="2" />
        <rect className="art-reindeer" x="66" y="86" width="5" height="18" rx="2" />
        <polygon className="art-reindeer" points="66,70 78,46 88,50 78,76" />
        <ellipse className="art-reindeer" cx="88" cy="46" rx="11" ry="8" />
        <circle className="art-nose" cx="98" cy="48" r="3.4" />
        <circle className="art-eye" cx="88" cy="43" r="1.6" />
        <path className="art-antler" d="M84 39 L80 22 M80 22 L74 24 M80 22 L82 14 M90 38 L94 22 M94 22 L100 24 M94 22 L92 14" />
        <path className="art-tail" d="M23 74 q-8 -4 -6 -12" />
      </g>
    </svg>
  );
}
