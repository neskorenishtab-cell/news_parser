const paths = {
  A: 'M3 4h18v16H3z M7 8h10M7 12h10M7 16h5',
  B: 'M3 3h18v18H3z M3 17l6-6 4 4 3-3 5 5M16 7v1',
  C: 'M4 6h6v7q0 5-6 6l3-6H4zM14 6h6v7q0 5-6 6l3-6h-3z',
  D: 'M3 5h18v16H3zM7 3v4m10-4v4M3 10h18M7 14h3m4 0h3',
  E: 'M3 9h18v4H3zM5 13v8h14v-8M12 9v12M12 9Q1 7 7 3q4-1 5 6Q23 7 17 3q-4-1-5 6',
  F: 'M6 3h15v15H6zM3 7v14h14M6 14l5-5 4 4 2-2 4 4',
  G: 'M3 9h18M3 15h18M10 3 6 21M18 3l-4 18',
  home: 'M3 11l9-8 9 8v10H3zM9 21v-7h6v7',
  search: 'M17 17l5 5M19 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
  plus: 'M12 4v16M4 12h16',
  edit: 'M4 20h16M5 16 17 4l3 3L8 19H5z',
  stats: 'M4 20v-8m8 8V4m8 16V8',
  settings: 'M3 6h4m4 0h10M3 17h10m4 0h4M7 4h4v4H7zM13 15h4v4h-4z',
  system: 'M2 12h5l3-9 4 18 3-9h5',
  team: 'M2 20q0-10 14 0M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M16 5q6 3 0 7m1 3q5 1 5 5',
  info: 'M12 11v5m0-9v.2M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
};

export default function Icon({name}:{name:keyof typeof paths}) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}
