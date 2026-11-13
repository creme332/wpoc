import { byId, h, mount } from './dom.ts';

export type Route = 'train' | 'routines' | 'history' | 'body' | 'settings';
const LABELS: Record<Route, string> = {
  train: 'Train',
  routines: 'Routines',
  history: 'History',
  body: 'Body',
  settings: 'Data',
};
const ALL: Route[] = ['train', 'routines', 'history', 'body', 'settings'];

const handlers: Partial<Record<Route, () => Promise<void> | void>> = {};
let items: Route[] = ALL;
let current: Route = 'train';

export const register = (route: Route, fn: () => Promise<void> | void): void => {
  handlers[route] = fn;
};

function paint(visible = true): void {
  const nav = byId('nav');
  nav.hidden = !visible;
  document.body.classList.toggle('has-nav', visible);
  mount(
    nav,
    items.map((r) =>
      h('button', { type: 'button', class: r === current ? 'tab on' : 'tab', 'aria-current': r === current ? 'page' : null, onclick: () => go(r) }, LABELS[r]),
    ),
  );
}

export function go(route: Route): void {
  current = route;
  paint();
  void handlers[route]?.();
}

export function setNavItems(next: Route[] | 'all'): void {
  items = next === 'all' ? ALL : next;
}

/** Hidden during an active workout so nothing steals taps. */
export function setNavVisible(visible: boolean): void {
  paint(visible);
}
