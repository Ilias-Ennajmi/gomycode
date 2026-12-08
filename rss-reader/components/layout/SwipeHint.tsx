"use client";

import * as React from "react";
import { toast } from "sonner";
import { useIsPhone } from "@/components/ui/sheet";
import { usePersonal } from "@/lib/hooks/usePersonal";
import { useReaderState } from "@/lib/hooks/useReaderState";
import { usePref } from "@/lib/prefs";
import { useT } from "@/lib/i18n";

// Swiping a card to act on it is off by default (a sideways swipe moves between tabs), so
// nobody finds it by accident. Once, on a phone, a little while after opening, a tip says
// the choice exists and where it is. It never shows again, whatever the answer, and it
// stays away from automated browsers so it can't land on top of a test.
const DELAY_MS = 30_000;

export function SwipeHint() {
  const { t } = useT();
  const phone = useIsPhone();
  const { personal } = usePersonal();
  const { setMobilePane } = useReaderState();
  const [seen, setSeen] = usePref<boolean>("swipe-hint-seen", false);

  React.useEffect(() => {
    if (!phone || seen || personal.listSwipe === "actions") return;
    if (typeof navigator !== "undefined" && navigator.webdriver) return;
    const timer = window.setTimeout(() => {
      setSeen(true);
      toast(t("Tip: hold a card for quick actions"), {
        description: t("Prefer swiping cards? Choose what a swipe does in Settings → Personalise."),
        duration: 12_000,
        action: { label: t("Open settings"), onClick: () => setMobilePane("settings") },
      });
    }, DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [phone, seen, personal.listSwipe, setSeen, setMobilePane, t]);

  return null;
}
