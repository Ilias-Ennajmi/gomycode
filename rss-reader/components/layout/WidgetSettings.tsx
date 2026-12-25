"use client";

import * as React from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { LayoutGrid } from "lucide-react";
import { androidAppVersion, atLeastVersion } from "@/lib/native";
import { useT } from "@/lib/i18n";

/** The first Android version that has the widget. */
const SINCE = "1.3.0";
const PACKAGE = "io.github.iliasennajmi.reader";

/**
 * Inside the Android app: gives the home-screen widget its key. The link names the app's
 * package, so no other app can answer it.
 */
export function WidgetSettings() {
  const { t } = useT();
  const [here, setHere] = React.useState(false);
  React.useEffect(() => setHere(atLeastVersion(androidAppVersion(), SINCE)), []);
  const { data, mutate } = useSWR<{ connectedAt: string | null }>(here ? "/api/widget/key" : null);
  if (!here) return null;
  const connected = Boolean(data?.connectedAt);

  async function connect() {
    try {
      const res = await fetch("/api/widget/key", { method: "POST" });
      if (!res.ok) throw new Error();
      const { key } = (await res.json()) as { key: string };
      window.location.href = `intent://connect?key=${key}#Intent;scheme=reader-widget;package=${PACKAGE};end`;
      mutate({ connectedAt: new Date().toISOString() }, { revalidate: false });
    } catch {
      toast.error(t("Couldn't connect the widget"));
    }
  }
  async function disconnect() {
    const res = await fetch("/api/widget/key", { method: "DELETE" }).catch(() => null);
    if (!res?.ok) return void toast.error(t("Couldn't disconnect the widget"));
    mutate({ connectedAt: null }, { revalidate: false });
    toast(t("Widget disconnected"));
  }

  return (
    <div data-setting="" className="flex items-center gap-3 px-4 py-3.5">
      <LayoutGrid className="h-5 w-5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{t("Home-screen widget")}</span>
        <span className="block text-xs text-muted-foreground">
          {connected
            ? t("Connected: top stories and your Later count")
            : t("Top stories and your Later count, on your home screen")}
        </span>
      </span>
      {connected && (
        <button
          type="button"
          onClick={disconnect}
          className="h-9 rounded-full px-3 text-sm font-medium text-muted-foreground hover:bg-accent"
        >
          {t("Disconnect")}
        </button>
      )}
      <button
        type="button"
        onClick={connect}
        className="h-9 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground"
      >
        {connected ? t("Reconnect") : t("Connect")}
      </button>
    </div>
  );
}
