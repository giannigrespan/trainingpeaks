export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getPerformanceManagerChart } from "@/lib/analytics-access";

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json(
        { success: false, error: "Non autorizzato" },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(req.url);
    const days = parseInt(searchParams.get("days") || "90");
    const userId = (session.user as { id: string }).id;
    const pmc = await getPerformanceManagerChart(userId, days);

    return NextResponse.json({
      success: true,
      data: pmc,
    });
  } catch (error) {
    console.error("PMC error:", error);
    return NextResponse.json(
      { success: false, error: "Errore nel calcolo PMC" },
      { status: 500 }
    );
  }
}
