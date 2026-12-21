// All rendering goes through textContent / text nodes: user data is never parsed as HTML.
export type Child = Node | string | number | null | undefined | false | Child[];
type PropValue = string | number | boolean | null | undefined | ((e: Event) => void);
export type Props = Record<string, PropValue>;

function append(el: Node, children: Child[]): void {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Props | null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  let value: string | undefined;
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false) continue;
      if (typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'class') el.className = String(v);
      else if (k === 'value') value = String(v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  append(el, children);
  if (value !== undefined) (el as unknown as HTMLInputElement).value = value; // after children so <select> works
  return el;
}

export function mount(root: HTMLElement, ...children: Child[]): void {
  root.replaceChildren();
  append(root, children);
}

export function byId(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el;
}

let snackTimer: number | undefined;

export function snack(message: string, actionLabel?: string, onAction?: () => void, ms = 6000): void {
  const el = byId('snack');
  clearTimeout(snackTimer);
  const hide = (): void => {
    el.hidden = true;
  };
  mount(
    el,
    h('span', null, message),
    actionLabel && onAction
      ? h('button', { type: 'button', onclick: () => { hide(); onAction(); } }, actionLabel)
      : null,
  );
  el.hidden = false;
  snackTimer = window.setTimeout(hide, ms);
}
