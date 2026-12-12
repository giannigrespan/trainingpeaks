export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getPowerCurve } from "@/lib/analytics-access";

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ success: false, error: "Non autorizzato" }, { status: 401 });
  }

  const userId = (session.user as { id: string }).id;
  const scope = req.nextUrl.searchParams.get("scope");
  const points = await getPowerCurve(userId, scope);

  return NextResponse.json({ success: true, data: points });
}
