/** Hairline 16px icon set, 1.5px stroke, square caps. No sparkles. */
import type { SVGProps } from "react";

const PATHS = {
  plus: "M8 3v10M3 8h10",
  close: "M4 4l8 8M12 4l-8 8",
  key: "M10.5 2.5a3 3 0 1 1-2.1 5.1L3 13H2v-2l1-1h1V9h1l1.4-1.4A3 3 0 0 1 10.5 2.5zM11 5h.01",
  download: "M8 2v8M5 7l3 3 3-3M3 13h10",
  upload: "M8 11V3M5 6l3-3 3 3M3 13h10",
  copy: "M5.5 5.5h7v7h-7zM3.5 10.5v-7h7",
  check: "M3 8.5l3 3 7-7",
  external: "M9 3h4v4M13 3L7.5 8.5M11 9.5V13H3V5h3.5",
  play: "M5 3.5v9l7-4.5z",
  search: "M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zM10.5 10.5L14 14",
  fit: "M2 5.5V2h3.5M10.5 2H14v3.5M14 10.5V14h-3.5M5.5 14H2v-3.5",
  zoomIn: "M8 3v10M3 8h10",
  zoomOut: "M3 8h10",
  film: "M2.5 3.5h11v9h-11zM5 3.5v9M11 3.5v9M2.5 6.5H5M2.5 9.5H5M11 6.5h2.5M11 9.5h2.5",
  doc: "M4 2h5.5L12 4.5V14H4zM9.5 2v2.5H12M6 8h4M6 10.5h4",
  globe: "M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM2 8h12M8 2c1.7 1.8 2.5 3.8 2.5 6S9.7 12.2 8 14C6.3 12.2 5.5 10.2 5.5 8S6.3 3.8 8 2z",
  terminal: "M2.5 3h11v10h-11zM5 6.5l2 1.5-2 1.5M8.5 10H11",
  link: "M6.5 9.5l3-3M7 4.5l1-1a2.5 2.5 0 0 1 3.5 3.5l-1 1M9 11.5l-1 1a2.5 2.5 0 0 1-3.5-3.5l1-1",
  repo: "M4 2.5h8v11H5a1 1 0 0 1-1-1zM4 11.5h8M6.5 13.5v2l1-.7 1 .7v-2",
  refresh: "M13 3v3.5H9.5M3 13V9.5h3.5M12.6 6.3A5 5 0 0 0 3.6 5.5M3.4 9.7a5 5 0 0 0 9 .8",
  arrowRight: "M3 8h10M9 4l4 4-4 4",
  chevronDown: "M4 6l4 4 4-4",
  gauge: "M2.5 11a5.5 5.5 0 1 1 11 0M8 11l2.5-3.5",
  neuron: "M8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 6V2.5M6.3 9l-3 2M9.7 9l3 2M8 1.5v.01M2.5 11.6v.01M13.5 11.6v.01",
  warn: "M8 2.5l6 11H2zM8 6.5v3.5M8 11.8v.01",
  trash: "M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 9h6l.5-9",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 16, ...rest }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="square" strokeLinejoin="miter" aria-hidden {...rest}>
      <path d={PATHS[name]} />
    </svg>
  );
}
