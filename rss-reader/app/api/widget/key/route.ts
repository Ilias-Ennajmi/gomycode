import { NextResponse } from "next/server";
import { createWidgetKey, removeWidgetKey, widgetConnectedAt } from "@/lib/widget";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

// Settings → App → Home-screen widget. Behind the password, like the rest of Settings.
export async function GET() {
  return NextResponse.json({ connectedAt: await widgetConnectedAt() }, { headers });
}

export async function POST() {
  return NextResponse.json({ key: await createWidgetKey() }, { headers });
}

export async function DELETE() {
  await removeWidgetKey();
  return NextResponse.json({ connectedAt: null }, { headers });
}
