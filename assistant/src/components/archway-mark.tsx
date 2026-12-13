// Archway's own mark (the two nested arches from the canvas app's header), drawn inline so its
// strokes can follow the theme: see .archway-mark__outer and __inner in src/app/theme.css.
export function ArchwayMark({ size = 48 }: { size?: number }) {
  return (
    <svg
      className="archway-mark"
      width={size}
      height={size}
      viewBox="0 0 26 26"
      fill="none"
      role="img"
      aria-label="Archway"
    >
      <path
        className="archway-mark__outer"
        d="M3 22 V14 A10 10 0 0 1 23 14 V22"
        stroke="#34D3B7"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        className="archway-mark__inner"
        d="M8.5 22 V15 A4.5 4.5 0 0 1 17.5 15 V22"
        stroke="#56C1F5"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
