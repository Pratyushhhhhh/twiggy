const PATHS = {
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3",
  stop: "M7 7h10v10H7z",
  send: "M12 20V5M5 12l7-7 7 7",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  close: "M6 6l12 12M18 6 6 18",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21c0-4 3.6-6 8-6s8 2 8 6",
  plug: "M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0V8ZM12 17v4",
  receipt: "M5 3v18l2.5-2 2.5 2 2-2 2 2 2.500-2 2.500 2V3l-2.500 2L14 3l-2 2-2-2-2.500 2L5 3ZM9 10h6M9 14h6",
  chat: "M4 5h16v11H9l-5 4V5ZM12 8v5M9.500 10.500h5",
  check: "M5 12.500 10 17.500 19 7",
  alert: "M12 4 2.500 20h19L12 4ZM12 10v5M12 17.500v.1",
  pin: "M12 21s7-6.200 7-11.500A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21ZM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2",
  users: "M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7ZM2.500 20c0-3.500 3-5.500 6.500-5.500s6.500 2 6.500 5.500M16 4.300a3.500 3.500 0 0 1 0 6.400M18 15c2.200.8 3.500 2.500 3.500 5",
  bag: "M5 8h14l1 13H4L5 8ZM8.500 10V7a3.500 3.500 0 0 1 7 0v3",
} as const;
export type IconName = keyof typeof PATHS;

/** Decorative by default: the button or text next to it carries the meaning. */
export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
