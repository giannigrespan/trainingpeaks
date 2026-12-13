export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { withAgentWrite } from "@/lib/agent-auth";
import { parseCoachAnalysisBody } from "@/lib/coach-analysis";
import { getDb } from "@/lib/mongodb";
import type { CoachAnalysis } from "@/types";

const OBJECT_ID = /^[a-fA-F0-9]{24}$/;
const COACH_ANALYSIS_SOURCE = "agent";

function rideNotFound() {
  return NextResponse.json({ success: false, error: "Ride not found" }, { status: 404 });
}

/**
 * PUT /api/agent/rides/[id]/analysis
 * Body: { "text": "<markdown>" } — non-empty, at most 20000 characters.
 * Stores coachAnalysis on the owner's activity and returns it.
 */
export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  return withAgentWrite(req, async (userId) => {
    if (!OBJECT_ID.test(params.id)) return rideNotFound();

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ success: false, error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = parseCoachAnalysisBody(body);
    if (!parsed.ok) {
      return NextResponse.json({ success: false, error: parsed.error }, { status: 400 });
    }

    const coachAnalysis: CoachAnalysis = {
      text: parsed.text,
      updatedAt: new Date(),
      source: COACH_ANALYSIS_SOURCE,
    };

    const db = await getDb();
    const result = await db.collection("activities").updateOne(
      { _id: new ObjectId(params.id), userId },
      { $set: { coachAnalysis } }
    );

    if (result.matchedCount === 0) return rideNotFound();

    return NextResponse.json({ success: true, data: { coachAnalysis } });
  });
}

/**
 * DELETE /api/agent/rides/[id]/analysis
 * Removes coachAnalysis from the owner's activity. Other fields are left as they are.
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  return withAgentWrite(req, async (userId) => {
    if (!OBJECT_ID.test(params.id)) return rideNotFound();

    const db = await getDb();
    const result = await db.collection("activities").updateOne(
      { _id: new ObjectId(params.id), userId },
      { $unset: { coachAnalysis: "" } }
    );

    if (result.matchedCount === 0) return rideNotFound();

    return NextResponse.json({
      success: true,
      data: { coachAnalysis: null },
    });
  });
}
