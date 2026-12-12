export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { estimateCriticalPower } from "@/lib/analytics-access";

/**
 * GET /api/analytics/cp-estimate
 *
 * Mean-maximal powers from the caller's own rides over the last 90 days,
 * restricted to durations of about 2–20 minutes, fitted to work = CP·t + W′.
 * Does not write the profile. FTP is never changed.
 */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ success: false, error: "Non autorizzato" }, { status: 401 });
  }

  try {
    const userId = (session.user as { id: string }).id;
    const data = await estimateCriticalPower(userId);
    return NextResponse.json({ success: true, data });
  } catch {
    console.error("CP estimate error");
    return NextResponse.json(
      { success: false, error: "Errore nel calcolo di CP e W'" },
      { status: 500 }
    );
  }
}
