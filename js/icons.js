// Line icons, drawn on a 24 x 24 grid.

const PATHS = {
  home: '<path d="m4 11 8-7 8 7v8a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19zM9.5 20.5V14h5v6.5"/>',
  list: '<path d="m4 6 1.5 1.5L8 5M4 12.5 5.5 14 8 11.5M4 19l1.5 1.5L8 18M12 6.5h8M12 13h8M12 19.5h8"/>',
  send: '<path d="M20.5 3.5 10 14M20.5 3.5 14 20.5l-4-6.5-6.5-4z"/>',
  chart: '<path d="M5 20v-7M12 20V4M19 20v-11"/>',
  bulb: '<path d="M9 17.5h6M10 21h4M12 3a6.5 6.5 0 0 0-3.8 11.8c.5.4.8 1 .8 1.7v1h6v-1c0-.7.3-1.3.8-1.7A6.5 6.5 0 0 0 12 3z"/>',
  link: '<path d="M10 14a4.2 4.2 0 0 0 6 .3l3-3a4.2 4.2 0 0 0-6-6l-1 1M14 10a4.2 4.2 0 0 0-6-.3l-3 3a4.2 4.2 0 0 0 6 6l1-1"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
  pause: '<circle cx="12" cy="12" r="8.5"/><path d="M10 9v6M14 9v6"/>',
  play: '<circle cx="12" cy="12" r="8.5"/><path d="m10.5 9 4.5 3-4.5 3z"/>',
  ask: '<path d="M4 5.5h16v11h-9l-4 3.5v-3.5H4zM10 9.2a2 2 0 1 1 2.7 1.9c-.5.2-.7.5-.7.9M12 14.2v.1"/>',
  mute: '<path d="M6 16.5h12L16.5 14v-3.5a4.5 4.5 0 0 0-7.5-3.3M7.5 11v3L6 16.5M10.5 19.5h3M4 4l16 16"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  cross: '<path d="m7 7 10 10M17 7 7 17"/>',
  back: '<path d="M19 12H5m6-6-6 6 6 6"/>',
  next: '<path d="m9.5 6 6 6-6 6"/>',
  lock: '<rect x="5.5" y="11" width="13" height="9" rx="2"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>',
  flag: '<path d="M6 21V4h11l-2.5 4L17 12H6"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  hidden: '<path d="M4 4l16 16M9.5 5.9A9 9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3 3.7M6 7.7A16 16 0 0 0 2.5 12S6 18.5 12 18.5c1.5 0 2.8-.4 4-1"/>',
  spark: '<path d="M12 3.5 14 10l6.5 2-6.5 2-2 6.5-2-6.5-6.5-2L10 10z"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.1"/>',
  rule: '<path d="M6 3.5v4M6 11.5v9M6 7.5h9.5L19 11.5l-3.5 4H6"/>',
  undecided: '<circle cx="12" cy="12" r="8.5" stroke-dasharray="3 3.2"/>',
  warning: '<path d="M12 4 21 19.5H3zM12 10v4.5M12 17v.1"/>',
};

export const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name]}</svg>`;

export const STEP_ICONS = {
  send_link: 'link', wait_until: 'clock', offer_pause: 'pause', ask_question: 'ask', leave_alone: 'mute',
};
