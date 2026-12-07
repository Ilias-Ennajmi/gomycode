// What a sideways swipe on a card does, chosen in Settings → Personalise.

export type SwipeAction = "save" | "read" | "archive" | "off";

export const SWIPE_CHOICES: { id: SwipeAction; label: string }[] = [
  { id: "save", label: "Read later" },
  { id: "read", label: "Mark read" },
  { id: "archive", label: "Archive" },
  { id: "off", label: "Nothing" },
];

export interface SwipeTarget {
  isSaved: boolean;
  isRead: boolean;
  archivedAt?: string | null;
}

export interface SwipePlan {
  /** What runs when the swipe is let go. */
  kind: "save" | "read" | "archive";
  /** The English text shown under the finger (translated where it is drawn). */
  label: string;
}

/**
 * The plan for one side of a card, or null when that side does nothing. Archiving only
 * exists for items in Later; anywhere else it marks the article read, so a swipe is never
 * a dead gesture. A side the card has no handler for (`has`) is left alone too.
 */
export function swipePlan(
  action: SwipeAction,
  article: SwipeTarget,
  has: { save: boolean; read: boolean; archive: boolean }
): SwipePlan | null {
  if (action === "off") return null;
  if (action === "archive") {
    if (has.archive && article.isSaved) {
      return {
        kind: "archive",
        label: article.archivedAt ? "Move back to Later" : "Archive",
      };
    }
    action = "read";
  }
  if (action === "save" && has.save) {
    return { kind: "save", label: article.isSaved ? "Remove from Later" : "Read later" };
  }
  if (action === "read" && has.read) {
    return { kind: "read", label: article.isRead ? "Mark unread" : "Mark read" };
  }
  return null;
}
