// Tiny helpers for building the menus.

/** Somebody asked their phone or computer for less movement: then nothing shakes. */
export const CALM = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

type Child = Node | string | number | null | undefined | false;

interface Props {
  class?: string;
  text?: string | number;
  /** Runs on a tap or click. */
  tap?: (event: MouseEvent) => void;
  /** Values for CSS variables, without the dashes. */
  vars?: Record<string, string | number>;
  attrs?: Record<string, string | number | boolean | undefined>;
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props.class) node.className = props.class;
  if (props.text !== undefined) node.textContent = String(props.text);
  if (props.tap) node.addEventListener('click', props.tap as EventListener);
  for (const [name, value] of Object.entries(props.vars ?? {})) node.style.setProperty(`--${name}`, String(value));
  for (const [name, value] of Object.entries(props.attrs ?? {})) {
    if (value === undefined || value === false) continue;
    node.setAttribute(name, value === true ? '' : String(value));
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    node.append(typeof child === 'object' ? child : String(child));
  }
  return node;
}

/** A name somebody typed. Hebrew and English both read the right way round. */
export const nameOf = (name: string, className = 'name'): HTMLElement =>
  el('bdi', { class: className, text: name, attrs: { dir: 'auto' } });

// All icons are drawn on a 24 × 24 grid.
const ICONS = {
  bolt: '<path d="M13.5 1.5 4 13.6h6.2L8.9 22.5 20 9.3h-6.8z"/>',
  target:
    '<path fill-rule="evenodd" d="M12 2.2a9.8 9.8 0 1 0 0 19.6 9.8 9.8 0 0 0 0-19.6Zm0 3.4a6.4 6.4 0 1 1 0 12.8 6.4 6.4 0 0 1 0-12.8Z"/><circle cx="12" cy="12" r="3.2"/>',
  back: '<path d="M14.8 3.2 6 12l8.8 8.8 3-3L12 12l5.8-5.8z"/>',
  next: '<path d="M9.2 3.2 18 12l-8.8 8.8-3-3L12 12 6.2 6.2z"/>',
  close: '<path d="m6 3.2 6 6 6-6 2.8 2.8-6 6 6 6-2.8 2.8-6-6-6 6L3.2 18l6-6-6-6z"/>',
  gear: '<path fill-rule="evenodd" d="m10.2 1.8-.5 2.7-1.9.8-2.3-1.5-2.5 2.5 1.5 2.3-.8 1.9-2.7.5v3.6l2.7.5.8 1.9-1.5 2.3 2.5 2.5 2.3-1.5 1.9.8.5 2.7h3.6l.5-2.7 1.9-.8 2.3 1.5 2.5-2.5-1.5-2.3.8-1.9 2.7-.5v-3.6l-2.7-.5-.8-1.9 1.5-2.3-2.5-2.5-2.3 1.5-1.9-.8-.5-2.7zM12 8.3a3.7 3.7 0 1 1 0 7.4 3.7 3.7 0 0 1 0-7.4Z"/>',
  people:
    '<circle cx="8.2" cy="7.6" r="4.1"/><path d="M.9 20.6c0-4.6 3-7.2 7.3-7.2s7.3 2.6 7.3 7.2z"/><circle cx="17.3" cy="9" r="3.2"/><path d="M17.2 20.6h6c0-4-2.3-6.6-5.9-6.6-.9 0-1.7.2-2.4.5 1.5 1.5 2.3 3.6 2.3 6.1z"/>',
  pair: '<circle cx="6.600" cy="7.200" r="3.900"/><path d="M0 20.600c0-4.700 2.600-7.600 6.600-7.600 2 0 3.600.7 4.700 1.900v5.700z"/><circle cx="17.400" cy="7.200" r="3.900"/><path d="M24 20.600c0-4.700-2.600-7.600-6.600-7.600-2 0-3.600.7-4.700 1.900v5.700z"/>',
  trio: '<circle cx="12" cy="6" r="3.800"/><path d="M6.900 20.600v-3.900c0-3.500 2-5.500 5.100-5.500s5.100 2 5.100 5.500v3.900z"/><circle cx="3.900" cy="9.800" r="2.900"/><path d="M0 20.600v-2.300c0-3 1.500-4.700 4-4.700.6 0 1.100.1 1.600.3-.3.900-.5 1.900-.5 3v3.700z"/><circle cx="20.100" cy="9.800" r="2.900"/><path d="M24 20.600v-2.300c0-3-1.500-4.700-4-4.700-.6 0-1.100.1-1.600.3.3.9.5 1.900.5 3v3.700z"/>',
  robot:
    '<path fill-rule="evenodd" d="M10.8 4.3V2.5h2.4v1.8H18A3 3 0 0 1 21 7.3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-10a3 3 0 0 1 3-3zM8.3 9.5a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8Zm7.4 0a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8ZM8 15.6v1.8h8v-1.8z"/><path d="M.5 10h1.7v5H.5zM21.8 10h1.7v5h-1.7z"/>',
  star: '<path d="m12 1.6 3.1 6.7 7.3.9-5.4 5 1.4 7.2L12 17.8l-6.4 3.6L7 14.2l-5.4-5 7.3-.9z"/>',
  power: '<path d="M12 1.8 21 7v10l-9 5.2L3 17V7z"/>',
  ball: '<path fill-rule="evenodd" d="M12 1.8a10.2 10.2 0 1 0 0 20.4 10.2 10.2 0 0 0 0-20.4Zm0 5.3 3.9 2.8-1.5 4.6H9.6l-1.5-4.6z"/>',
  fist: '<path d="M5 9.2C5 7.7 6 6.7 7.3 6.7c.2-1.5 1.2-2.4 2.5-2.4.7 0 1.3.2 1.7.7.4-.8 1.2-1.2 2.1-1.2 1.2 0 2.1.7 2.4 1.8.4-.2.8-.3 1.2-.3 1.5 0 2.5 1.1 2.5 2.7v5.4c0 4.3-2.9 7.2-7.2 7.2C7.8 20.6 5 17.9 5 13.7z"/>',
  burst: '<path d="M12.0 0.4L14.0 5.9L18.5 3.1L17.2 8.2L23.0 8.4L18.4 12.0L22.5 15.4L17.2 15.8L18.8 21.4L14.0 18.1L12.0 23.0L10.0 18.1L5.2 21.4L6.8 15.8L1.5 15.4L5.6 12.0L1.0 8.4L6.8 8.2L5.5 3.1L10.0 5.9z"/>',
  crown: '<path d="m2 6.2 5.3 4.3L12 3.2l4.7 7.3L22 6.2 20 18H4zM4 19.6h16V22H4z"/>',
  cup: '<path d="M6.2 2h11.6v2.4h4.4c0 4.7-1.8 7.6-5.2 8.3-.8 1.6-2 2.7-3.5 3.1v2.6h3.7V22H6.800v-3.600h3.700v-2.600c-1.500-.4-2.700-1.500-3.500-3.100C3.600 12 1.800 9.100 1.800 4.400h4.400zM4.600 6.900c.2 1.300.7 2.200 1.500 2.800V6.900zm14.800 0h-1.500v2.800c.8-.6 1.300-1.500 1.500-2.800z"/>',
  house: '<path d="M12 2 1.500 11.200l2.200 2.500L5 12.600V21h5.200v-5.600h3.600V21H19v-8.400l1.300 1.100 2.200-2.500z"/>',
  play: '<path d="M6 2.8v18.4L21 12z"/>',
  sound: '<path d="M2 8.5v7h4.3L13 21V3L6.3 8.5zM15.3 8c1.3 1 2 2.4 2 4s-.7 3-2 4l1.5 2c2-1.4 3.2-3.5 3.2-6s-1.2-4.6-3.2-6z"/>',
  mute: '<path d="M2 8.5v7h4.3L13 21V3L6.3 8.5zM22.8 9.8l-1.7-1.7-2.3 2.3-2.3-2.3-1.7 1.7 2.3 2.3-2.3 2.3 1.7 1.7 2.3-2.3 2.3 2.3 1.7-1.7-2.3-2.3z"/>',
  door: '<path fill-rule="evenodd" d="M3 2h11v4.5h-3V5H6v14h5v-1.5h3V22H3zm12.5 5.5 2-2L24 12l-6.5 6.5-2-2 2.9-3H9v-3h9.4z"/>',
  smile:
    '<path fill-rule="evenodd" d="M12 1.8a10.2 10.2 0 1 0 0 20.4 10.2 10.2 0 0 0 0-20.4ZM8.3 7.7a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6Zm7.4 0a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6ZM6.3 13.5h11.4c-.6 3-2.9 4.9-5.7 4.9s-5.1-1.9-5.7-4.9Z"/>',
  /** A puzzle piece: everybody has their own. */
  gadget: '<path d="M9.200 4.600a2.800 2.800 0 1 1 5.600 0c0 .6-.2 1.100-.5 1.600H19V11c-.5-.3-1-.5-1.600-.5a2.800 2.800 0 1 0 0 5.600c.6 0 1.100-.2 1.600-.5v5.200h-4.900c.3-.5.5-1 .5-1.600a2.700 2.700 0 1 0-5.300 0c0 .6.2 1.100.5 1.600H3.800v-5.100c.5.300 1 .5 1.600.5a2.800 2.800 0 1 0 0-5.600c-.6 0-1.100.2-1.600.5V6.200h5.900c-.3-.5-.5-1-.5-1.600z"/>',
  copy: '<path fill-rule="evenodd" d="M8 2h12v14h-4v6H4V8h4zm3 6h5v5h1V5h-6z"/>',
  share: '<path d="M12 1.5 18 7.5l-2.1 2.1-2.4-2.4V15h-3V7.2L8.1 9.6 6 7.5zM4 12h4v3H7v4h10v-4h-1v-3h4v10H4z"/>',
  plus: '<path d="M9.6 3h4.8v6.6H21v4.8h-6.6V21H9.6v-6.6H3V9.6h6.6z"/>',
  minus: '<path d="M3 9.6h18v4.8H3z"/>',
  download: '<path d="M9.5 1.8h5v8.4h5L12 17.7l-7.5-7.5h5zM3 19h18v3.2H3z"/>',
  chart: '<path d="M2.500 12.500h4.800V21H2.500zM9.600 3h4.800v18H9.600zM16.700 8h4.800v13h-4.800z"/>',
  check: '<path d="M9.5 20.2 2 12.7l3-3 4.5 4.5L19 4.7l3 3z"/>',
  swap: '<path d="M7.5 3 2 8.5 7.5 14v-3.8H20V6.8H7.5zM16.5 10v3.8H4v3.4h12.5V21l5.5-5.5z"/>',
  expand: '<path d="M3 3h7v3H6v4H3zM14 3h7v7h-3V6h-4zM3 14h3v4h4v3H3zM18 14h3v7h-7v-3h4z"/>',
  shrink: '<path d="M7 3h3v7H3V7h4zM14 3h3v4h4v3h-7zM3 14h7v7H7v-4H3zM14 14h7v3h-4v4h-3z"/>',
  heart: '<path d="M12 21.5 3.3 12.7a5.7 5.7 0 0 1 8.1-8l.6.6.6-.6a5.7 5.7 0 0 1 8.1 8z"/>',
  shoe: '<path d="M2 7.5c1.6 1.5 3.9 1.8 6 .5l5 5.3c1.2 1.2 3 1.9 5.3 2.1 2.4.2 3.7 1.5 3.7 3.6H2zM2 20.3h20V22H2z"/>',
  range: '<path d="M1.500 12 8 5.500v4.300h8V5.500L22.500 12 16 18.500v-4.300H8v4.300z"/>',
  shots: '<path d="M2.500 9C2.500 6 3.700 3.600 5 2.200 6.300 3.600 7.500 6 7.500 9v9h-5zM9.500 9c0-3 1.200-5.400 2.500-6.800 1.300 1.400 2.500 3.800 2.500 6.800v9h-5zM16.500 9c0-3 1.200-5.400 2.500-6.800 1.300 1.400 2.500 3.800 2.500 6.800v9h-5zM2.500 19.500h5v2.300h-5zM9.500 19.500h5v2.300h-5zM16.500 19.500h5v2.300h-5z"/>',
  clock: '<path fill-rule="evenodd" d="M12 1.8a10.2 10.2 0 1 0 0 20.4 10.2 10.2 0 0 0 0-20.4ZM10.5 6h3v5.4l3.7 2.1-1.5 2.6-5.2-3z"/>',
  shield: '<path d="M12 1.500 21 4.800v6.400c0 5.500-3.600 9.500-9 11.300-5.400-1.800-9-5.800-9-11.300V4.800z"/>',
  eye: '<path fill-rule="evenodd" d="M12 4.400C6.500 4.400 2.300 8.200.500 12c1.800 3.800 6 7.600 11.500 7.600s9.700-3.800 11.500-7.600C21.700 8.200 17.500 4.400 12 4.400Zm0 2.900a4.700 4.700 0 1 1 0 9.400 4.700 4.700 0 0 1 0-9.400Z"/><circle cx="12" cy="12" r="2.300"/>',
  grass: '<path d="M10.300 22C10.800 13.500 8.600 6.800 2 2.500c1.300 7 2.300 13 3.300 19.500zM12.200 22C12 14 13 6.500 18 1.500c.6 7-.3 14-2 20.500zM17.700 22c.5-5 1.800-9 5.300-12.500.3 4.500-.3 8.500-1.500 12.500z"/>',
  boot: '<path d="M5 1.800h8.500v9.700l6 2.700c1.600.7 2.500 2 2.500 3.600V18H5zM5 19.700h17v2.700H5z"/>',
  safe: '<path fill-rule="evenodd" d="M4 2h16a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-1v2h-4v-2H9v2H5v-2H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm8 3.200a5.800 5.800 0 1 0 0 11.600 5.800 5.800 0 0 0 0-11.600Z"/><path d="M10.900 6.700h2.200v3.200h3.200v2.200h-3.200v3.200h-2.200v-3.200H7.700V9.900h3.200z"/>',
  flag: '<path d="M6.500 1.500h2.700v1.300l11.300 4.700-11.300 4.700v4.900c5.600.200 10.300 1.900 12.800 4.900H2c1-1.800 2.500-3.100 4.500-3.900z"/>',
  shirt: '<path d="M8.300 2.600 2 5.800l1.800 5.700 2.700-.8v10.700h11V10.700l2.700.8L22 5.800l-6.300-3.200c-.5 1.700-1.900 2.700-3.700 2.700s-3.200-1-3.700-2.700Z"/>',
  lock: '<path fill-rule="evenodd" d="M12 1.800a5 5 0 0 0-5 5v2.700H5.600A1.600 1.600 0 0 0 4 11.100v9.300A1.600 1.600 0 0 0 5.600 22h12.800a1.600 1.600 0 0 0 1.600-1.600v-9.300a1.600 1.600 0 0 0-1.600-1.600H17V6.800a5 5 0 0 0-5-5Zm-2.300 5a2.300 2.300 0 0 1 4.600 0v2.700H9.700ZM12 13.200a1.700 1.700 0 0 0-1 3.100v2.500h2v-2.500a1.700 1.700 0 0 0-1-3.100Z"/>',
  pencil: '<path d="M16.300 2.200a2.200 2.200 0 0 1 3.100 0l2.400 2.400a2.200 2.200 0 0 1 0 3.100l-2 2-5.500-5.500zM12.700 5.800l5.500 5.500L8.200 21.300 1.800 22.200l.900-6.400z"/>',
  trash: '<path fill-rule="evenodd" d="M9 1.800h6l1 1.900h5v3H3v-3h5zM4.500 8.200h15l-1.200 12.200a2 2 0 0 1-2 1.800H7.700a2 2 0 0 1-2-1.800zm3.700 2.600.5 8.600h1.800l-.300-8.600zm5.600 0-.300 8.600h1.800l.5-8.600z"/>',
  undo: '<path d="M9 2.600v4.200h4.800a7.300 7.300 0 0 1 0 14.600H5.500v-3.600h8.300a3.700 3.700 0 0 0 0-7.400H9v4.200L1.500 8.600z"/>',
  turn: '<path d="M12 3a9 9 0 0 1 7.700 4.300L22 5v7.500h-7.500l2.600-2.600A5.500 5.500 0 1 0 17 15l3.300 1.300A9 9 0 1 1 12 3z"/>',
  eraser: '<path fill-rule="evenodd" d="M13.600 2.700a2.200 2.200 0 0 1 3.100 0l4.800 4.800a2.200 2.200 0 0 1 0 3.100L12.900 19.200H22v2.800H7.300L2.500 17.200a2.200 2.200 0 0 1 0-3.100zM8.700 11.800l-4.100 4.100 3.300 3.300h1.500l3.700-3z"/>',
  train: '<path fill-rule="evenodd" d="M6 2.500h12a2.500 2.500 0 0 1 2.500 2.500v11a3 3 0 0 1-2.300 2.900l2.300 2.600h-3.200l-1.700-2.500H8.400l-1.700 2.500H3.500l2.300-2.600A3 3 0 0 1 3.500 16V5A2.500 2.500 0 0 1 6 2.500Zm.300 3v5h11.400v-5Zm1.900 7.700a1.700 1.700 0 1 0 0 3.400 1.700 1.700 0 0 0 0-3.400Zm7.600 0a1.700 1.700 0 1 0 0 3.400 1.700 1.700 0 0 0 0-3.400Z"/>',
  wifi: '<path d="M12 20.5 8.3 16a5 5 0 0 1 7.4 0zM5.8 13l-2.5-3a13 13 0 0 1 17.4 0l-2.5 3a9 9 0 0 0-12.4 0z"/>',
} as const;

export type IconName = keyof typeof ICONS;

/** The outline of an icon, for painting it on a canvas. */
export const pathOf = (name: IconName): Path2D => new Path2D([...ICONS[name].matchAll(/ d="([^"]+)"/g)].map((found) => found[1]).join(' '));

export function icon(name: IconName, className = 'icon'): HTMLElement {
  const holder = el('span', { class: className, attrs: { 'aria-hidden': 'true' } });
  holder.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor">${ICONS[name]}</svg>`;
  return holder;
}
