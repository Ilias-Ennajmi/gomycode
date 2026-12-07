// "Mark read as you scroll": which articles have gone past the top of the list.

export interface Passed {
  id: string;
  /** The card's bottom edge, in the same coordinates as `top`. */
  bottom: number;
  isRead: boolean;
}

/**
 * Unread articles whose bottom edge is above the list's top by more than `margin`
 * pixels, and that weren't already handled. A card that is only partly out of sight
 * stays unread, so a glance back up never finds something marked that wasn't seen.
 */
export function scrolledPast(
  cards: Passed[],
  top: number,
  margin: number,
  handled: ReadonlySet<string>
): string[] {
  const ids: string[] = [];
  for (const card of cards) {
    if (card.isRead || handled.has(card.id)) continue;
    if (card.bottom < top - margin) ids.push(card.id);
  }
  return ids;
}

/** The unread articles above the one at `index` (not counting it). */
export function unreadAbove(articles: { id: string; isRead: boolean }[], index: number): string[] {
  return articles
    .slice(0, Math.max(0, index))
    .filter((a) => !a.isRead)
    .map((a) => a.id);
}
