export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { estimateCriticalPower } from "@/lib/analytics-access";
import { withAgentRead } from "@/lib/agent-auth";

/** GET /api/agent/analytics/cp-estimate — read-only fit. Does not change FTP or the profile. */
export async function GET(req: NextRequest) {
  return withAgentRead(req, async (userId) => {
    try {
      const data = await estimateCriticalPower(userId);
      return NextResponse.json({ success: true, data });
    } catch {
      console.error("Agent CP estimate error");
      return NextResponse.json(
        { success: false, error: "Failed to estimate CP and W'" },
        { status: 500 }
      );
    }
  });
}
