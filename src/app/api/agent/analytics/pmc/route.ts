export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { getPerformanceManagerChart } from "@/lib/analytics-access";
import { withAgentRead } from "@/lib/agent-auth";

const DEFAULT_DAYS = 90;
const MAX_DAYS = 3650;

function parseDays(raw: string | null): number {
  if (raw == null || raw === "") return DEFAULT_DAYS;
  if (!/^\d+$/.test(raw)) return DEFAULT_DAYS;
  const n = Number.parseInt(raw, 10);
  if (!Number.isInteger(n) || n < 1) return DEFAULT_DAYS;
  return Math.min(n, MAX_DAYS);
}

/** GET /api/agent/analytics/pmc?days=90 — read-only CTL/ATL/TSB series. */
export async function GET(req: NextRequest) {
  return withAgentRead(req, async (userId) => {
    const days = parseDays(req.nextUrl.searchParams.get("days"));
    const data = await getPerformanceManagerChart(userId, days);
    return NextResponse.json({ success: true, data });
  });
}
