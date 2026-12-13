export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { getActivityWithStreams } from "@/lib/activity-access";
import { withAgentRead } from "@/lib/agent-auth";

const OBJECT_ID = /^[a-fA-F0-9]{24}$/;

/**
 * GET /api/agent/rides/[id]
 * Same payload as GET /api/activities/[id]: { activity, streams }.
 * activity.coachAnalysis is present only after a note has been stored.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  return withAgentRead(req, async (userId) => {
    if (!OBJECT_ID.test(params.id)) {
      return NextResponse.json({ success: false, error: "Ride not found" }, { status: 404 });
    }

    const detail = await getActivityWithStreams(userId, params.id);
    if (!detail) {
      return NextResponse.json({ success: false, error: "Ride not found" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      data: detail,
    });
  });
}
