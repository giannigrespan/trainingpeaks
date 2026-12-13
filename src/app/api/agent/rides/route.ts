export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { listActivities } from "@/lib/activity-access";
import { withAgentRead } from "@/lib/agent-auth";
import { toAgentRideSummary } from "@/lib/coach-analysis";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

function parseLimit(raw: string | null): number {
  if (raw == null || raw === "") return DEFAULT_LIMIT;
  if (!/^\d+$/.test(raw)) return DEFAULT_LIMIT;
  const n = Number.parseInt(raw, 10);
  if (!Number.isInteger(n) || n < 1) return DEFAULT_LIMIT;
  return Math.min(n, MAX_LIMIT);
}

function parseBound(raw: string | null): Date | null {
  if (!raw) return null;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

/**
 * GET /api/agent/rides?from=&to=&limit=
 * Read-only summary list for the configured owner, newest first.
 * Includes hasCoachAnalysis and omits the coachAnalysis markdown body.
 */
export async function GET(req: NextRequest) {
  return withAgentRead(req, async (userId) => {
    const { searchParams } = new URL(req.url);
    const fromRaw = searchParams.get("from");
    const toRaw = searchParams.get("to");
    const from = parseBound(fromRaw);
    const to = parseBound(toRaw);

    if ((fromRaw && !from) || (toRaw && !to)) {
      return NextResponse.json(
        { success: false, error: "Invalid from or to date. Use an ISO-8601 timestamp." },
        { status: 400 }
      );
    }

    const limit = parseLimit(searchParams.get("limit"));
    const { activities, total } = await listActivities({
      userId,
      page: 1,
      limit,
      sort: { activityDate: -1, _id: -1 },
      from: from ? from.toISOString() : null,
      to: to ? to.toISOString() : null,
      summary: true,
    });

    const data = activities.map((activity) => toAgentRideSummary(activity));

    return NextResponse.json({
      success: true,
      data,
      meta: { limit, count: data.length, total },
    });
  });
}
