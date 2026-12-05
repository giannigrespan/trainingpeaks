export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getDb } from "@/lib/mongodb";
import {
  CP_DURATION_MAX_SEC,
  CP_DURATION_MIN_SEC,
  CP_WINDOW_DAYS,
  fitCriticalPower,
  type CpEstimate,
  type CpInputPoint,
} from "@/lib/calculations/critical-power";

function toIso(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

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
    const db = await getDb();
    const since = new Date(Date.now() - CP_WINDOW_DAYS * 24 * 60 * 60 * 1000);

    const activities = await db
      .collection("activities")
      .find({
        userId,
        activityDate: { $gte: since },
        "powerCurve.0": { $exists: true },
      })
      .project({ name: 1, activityDate: 1, powerCurve: 1 })
      .toArray();

    const best = new Map<number, CpInputPoint>();

    for (const activity of activities) {
      if (!Array.isArray(activity.powerCurve)) continue;
      const activityDate = toIso(activity.activityDate);
      const activityId = activity._id.toString();
      const activityName = typeof activity.name === "string" ? activity.name : "";

      for (const point of activity.powerCurve as { duration?: unknown; power?: unknown }[]) {
        const duration = Number(point.duration);
        const power = Number(point.power);
        if (!Number.isFinite(duration) || !Number.isFinite(power)) continue;
        if (duration < CP_DURATION_MIN_SEC || duration > CP_DURATION_MAX_SEC) continue;
        if (power <= 0) continue;

        const previous = best.get(duration);
        const previousTime = previous?.activityDate ? Date.parse(previous.activityDate) : NaN;
        const thisTime = activityDate ? Date.parse(activityDate) : NaN;
        const isBetterPower = !previous || power > previous.power;
        const isSamePowerNewer =
          !!previous &&
          power === previous.power &&
          !Number.isNaN(thisTime) &&
          (Number.isNaN(previousTime) || thisTime > previousTime);

        if (isBetterPower || isSamePowerNewer) {
          best.set(duration, {
            duration,
            power,
            activityId,
            activityName,
            activityDate,
          });
        }
      }
    }

    const fit = fitCriticalPower(Array.from(best.values()));
    const data: CpEstimate = {
      ...fit,
      windowDays: CP_WINDOW_DAYS,
      activityCount: activities.length,
    };

    return NextResponse.json({ success: true, data });
  } catch {
    console.error("CP estimate error");
    return NextResponse.json(
      { success: false, error: "Errore nel calcolo di CP e W'" },
      { status: 500 }
    );
  }
}
