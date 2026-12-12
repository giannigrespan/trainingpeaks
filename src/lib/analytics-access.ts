import { format, subDays, eachDayOfInterval } from "date-fns";
import { getDb } from "@/lib/mongodb";
import { calculatePMC } from "@/lib/cycling-metrics";
import {
  CP_DURATION_MAX_SEC,
  CP_DURATION_MIN_SEC,
  CP_WINDOW_DAYS,
  fitCriticalPower,
  type CpEstimate,
  type CpInputPoint,
} from "@/lib/calculations/critical-power";

const POWER_CURVE_DURATIONS = [1, 5, 10, 30, 60, 120, 300, 600, 1200, 1800, 3600];
const BEST_POWER_DURATIONS = [60, 180, 300, 600, 900, 1200, 3600];

function bestPowerAt(
  activities: { powerCurve: { duration: number; power: number }[] }[],
  target: number
): number {
  let best = 0;
  for (const act of activities) {
    if (!Array.isArray(act.powerCurve) || act.powerCurve.length === 0) continue;
    const point = act.powerCurve.find((p) => p.duration === target);
    if (point && point.power > best) best = point.power;
  }
  return Math.round(best);
}

/** Same series as GET /api/analytics/power-curve. `scope=ytd` uses the year-to-date bests. */
export async function getPowerCurve(userId: string, scope: string | null) {
  const db = await getDb();
  const isYtd = scope === "ytd";

  const since = isYtd
    ? new Date(new Date().getFullYear(), 0, 1)
    : new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);

  const activities = await db
    .collection("activities")
    .find({ userId, activityDate: { $gte: since }, "powerCurve.0": { $exists: true } })
    .project({ powerCurve: 1 })
    .toArray();

  type ActivityWithCurve = { powerCurve: { duration: number; power: number }[] };
  const typed: ActivityWithCurve[] = activities.map((a) => ({
    powerCurve: a.powerCurve ?? [],
  }));

  const durations = isYtd ? BEST_POWER_DURATIONS : POWER_CURVE_DURATIONS;

  return durations
    .map((d) => ({
      duration: d,
      recent: bestPowerAt(typed, d),
    }))
    .filter((p) => p.recent > 0);
}

function toIso(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

/** Same estimate as GET /api/analytics/cp-estimate. Does not write the profile or FTP. */
export async function estimateCriticalPower(userId: string): Promise<CpEstimate> {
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
  return {
    ...fit,
    windowDays: CP_WINDOW_DAYS,
    activityCount: activities.length,
  };
}

/** Same series as GET /api/analytics/pmc, including the CTL warm-up window. */
export async function getPerformanceManagerChart(userId: string, days: number) {
  const db = await getDb();

  const WARMUP_DAYS = 126;
  const fetchStart = subDays(new Date(), days + WARMUP_DAYS);
  const displayStart = subDays(new Date(), days);

  const activities = await db
    .collection("activities")
    .find({
      userId,
      activityDate: { $gte: fetchStart },
    })
    .sort({ activityDate: 1 })
    .toArray();

  const tssMap = new Map<string, number>();
  for (const a of activities) {
    const tss = typeof a.tss === "number" && a.tss > 0 && a.tss <= 500 ? a.tss : 0;
    const dateKey = format(new Date(a.activityDate), "yyyy-MM-dd");
    tssMap.set(dateKey, (tssMap.get(dateKey) || 0) + tss);
  }

  const allDays = eachDayOfInterval({ start: fetchStart, end: new Date() });
  const dailyTSS = allDays.map((d) => ({
    date: format(d, "yyyy-MM-dd"),
    tss: tssMap.get(format(d, "yyyy-MM-dd")) || 0,
  }));

  const fullPmc = calculatePMC(dailyTSS);
  const displayStartStr = format(displayStart, "yyyy-MM-dd");
  return fullPmc
    .filter((p) => p.date >= displayStartStr)
    .map((p) => ({ ...p, hasTSS: p.tss > 0 }));
}
