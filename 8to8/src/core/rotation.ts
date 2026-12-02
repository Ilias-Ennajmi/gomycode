import type { ScreenState, WidgetKey } from './types';

/** Encart suivant dans la rotation : le prochain activé après le courant, en boucle. `media` est sauté s'il n'y a rien à montrer. */
export function nextWidget(screen: ScreenState, current: WidgetKey | null, hasMedia: boolean): WidgetKey | null {
  const list = screen.widgets;
  const usable = (i: number) => list[i].on && (list[i].key !== 'media' || hasMedia);
  const start = current === null ? -1 : list.findIndex((w) => w.key === current);
  for (let step = 1; step <= list.length; step++) {
    const i = (start + step + list.length) % list.length;
    if (usable(i)) return list[i].key;
  }
  return null;
}
