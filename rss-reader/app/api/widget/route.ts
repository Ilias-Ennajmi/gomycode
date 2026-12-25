import { NextRequest, NextResponse } from "next/server";
import { reportProblem } from "@/lib/errlog";
import { isWidgetKey, widgetData } from "@/lib/widget";

export const dynamic = "force-dynamic";

/** What the Android widget shows. Outside the password gate: the widget's own key opens it. */
export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "no-store" };
  try {
    const key = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
    if (!(await isWidgetKey(key))) {
      return NextResponse.json({ error: "Not connected" }, { status: 401, headers });
    }
    return NextResponse.json(await widgetData(), { headers });
  } catch (error) {
    await reportProblem("GET /api/widget", error);
    return NextResponse.json({ error: "Unavailable" }, { status: 500, headers });
  }
}
