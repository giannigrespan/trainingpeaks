export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { getPowerCurve } from "@/lib/analytics-access";
import { withAgentRead } from "@/lib/agent-auth";

/** GET /api/agent/analytics/power-curve?scope=ytd — read-only, same series as the session route. */
export async function GET(req: NextRequest) {
  return withAgentRead(req, async (userId) => {
    const scope = req.nextUrl.searchParams.get("scope");
    const data = await getPowerCurve(userId, scope);
    return NextResponse.json({ success: true, data });
  });
}
