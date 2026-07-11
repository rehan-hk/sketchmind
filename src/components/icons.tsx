// Hand-rolled 18px stroke icons — one visual voice, no icon-font dependency.

interface IconProps {
  size?: number;
}

function Svg({ size = 18, children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

/** Pencil striking a spark — the SketchMind mark. */
export function LogoMark({ size = 22 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 20l1.2-4.2L15.5 5.5a2.1 2.1 0 013 3L8.2 18.8 4 20z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M20.5 10.5l1.5 1.5M21 15l2 .5M17.5 13.5l1 2" stroke="var(--accent, #FFC53D)" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function IconNewSketch(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 5v14M5 12h14" />
    </Svg>
  );
}

export function IconHistory(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M3.5 12a8.5 8.5 0 108.5-8.5A8.6 8.6 0 004.8 7" />
      <path d="M3.5 3v4.2h4.2" />
      <path d="M12 7.5V12l3 2" />
    </Svg>
  );
}

export function IconGear(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M19.4 12a7.4 7.4 0 00-.1-1.2l2-1.5-2-3.5-2.3 1a7.5 7.5 0 00-2.1-1.2L14.5 3h-5l-.4 2.6a7.5 7.5 0 00-2.1 1.2l-2.3-1-2 3.5 2 1.5a7.4 7.4 0 000 2.4l-2 1.5 2 3.5 2.3-1a7.5 7.5 0 002.1 1.2l.4 2.6h5l.4-2.6a7.5 7.5 0 002.1-1.2l2.3 1 2-3.5-2-1.5c.06-.4.1-.8.1-1.2z" />
    </Svg>
  );
}

export function IconSun(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5 5l1.4 1.4M17.6 17.6L19 19M19 5l-1.4 1.4M6.4 17.6L5 19" />
    </Svg>
  );
}

export function IconMoon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z" />
    </Svg>
  );
}

export function IconSend(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4.5 12L20 4.5 14.5 20l-2.8-5.7L4.5 12z" />
      <path d="M11.7 14.3L20 4.5" />
    </Svg>
  );
}

export function IconTrash(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4.5 6.5h15M9.5 6V4.5A1.5 1.5 0 0111 3h2a1.5 1.5 0 011.5 1.5V6M6.5 6.5l.8 12A1.8 1.8 0 009.1 20h5.8a1.8 1.8 0 001.8-1.5l.8-12" />
      <path d="M10 10.5v6M14 10.5v6" />
    </Svg>
  );
}

export function IconBack(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M14.5 5.5L8 12l6.5 6.5" />
    </Svg>
  );
}

export function IconClose(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M6 6l12 12M18 6L6 18" />
    </Svg>
  );
}

/** Scribble underline used beneath the wordmark — the hand-drawn tie to the canvas. */
export function Scribble() {
  return (
    <svg className="scribble" viewBox="0 0 120 8" preserveAspectRatio="none" aria-hidden="true">
      <path
        d="M2 5.5C20 2.5 38 6.5 56 4.5S92 2 118 4.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}
