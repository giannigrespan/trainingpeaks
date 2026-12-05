/**
 * Critical power (CP) and W′ (anaerobic work capacity).
 *
 * The 2-parameter model is the linear work–time relationship
 *   work (J) = CP (W) · t (s) + W′ (J)
 * fitted by ordinary least squares to mean-maximal powers.
 * Durations are limited to roughly 2–20 minutes: shorter efforts are
 * mostly anaerobic and the 60-minute point often sits below CP.
 *
 * W′ balance uses the Skiba (2012) differential model. Stream samples are
 * not assumed to be 1 Hz: each sample stands for `samplingRate` seconds.
 */

export const CP_WINDOW_DAYS = 90;

/** Shortest mean-max duration included in the fit (2 min). */
export const CP_DURATION_MIN_SEC = 120;
/** Longest mean-max duration included in the fit (20 min). */
export const CP_DURATION_MAX_SEC = 1200;
export const CP_MIN_POINTS = 3;
/** Shortest and longest effort must be at least this far apart. */
export const CP_MIN_SPAN_SEC = 180;

export const CP_WATTS_MIN = 40;
export const CP_WATTS_MAX = 800;
export const W_PRIME_JOULES_MIN = 1000;
export const W_PRIME_JOULES_MAX = 80000;

export interface CpInputPoint {
  duration: number;
  power: number;
  activityId?: string;
  activityName?: string;
  activityDate?: string | null;
}

export interface CpFitPoint {
  duration: number;
  power: number;
  /** work = power · duration, joules */
  work: number;
  predictedPower: number | null;
  activityId?: string;
  activityName?: string;
  activityDate?: string | null;
}

export interface CpFitResult {
  sufficient: boolean;
  /** Watts. Null when the fit is not usable. */
  cp: number | null;
  /** Joules. Null when the fit is not usable. */
  wPrime: number | null;
  /** R² of work = CP·t + W′. Often high; read it together with powerRmse. */
  rSquared: number | null;
  /** Root-mean-square error of predicted vs observed power, in watts. */
  powerRmse: number | null;
  cpStdError: number | null;
  wPrimeStdError: number | null;
  pointCount: number;
  minDuration: number | null;
  maxDuration: number | null;
  earliestDate: string | null;
  latestDate: string | null;
  points: CpFitPoint[];
  message: string | null;
}

export interface CpEstimate extends CpFitResult {
  windowDays: number;
  activityCount: number;
}

export type CpSource = "profile" | "estimate";

export interface ResolvedCp {
  cp: number;
  wPrime: number;
  source: CpSource;
}

export interface WPrimeBalance {
  /** Joules remaining after each sample. Same length as the power array. */
  balance: number[];
  minJoules: number;
  minIndex: number;
  /** Elapsed seconds at the minimum (index × samplingRate). */
  minTimeSec: number;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function dateRange(points: CpFitPoint[]): { earliest: string | null; latest: string | null } {
  const times = points
    .map((point) => (point.activityDate ? Date.parse(point.activityDate) : NaN))
    .filter((time) => !Number.isNaN(time));
  if (times.length === 0) return { earliest: null, latest: null };
  return {
    earliest: new Date(Math.min(...times)).toISOString(),
    latest: new Date(Math.max(...times)).toISOString(),
  };
}

function resultFrom(
  points: CpFitPoint[],
  message: string | null,
  fit?: {
    cp: number;
    wPrime: number;
    rSquared: number | null;
    powerRmse: number;
    cpStdError: number | null;
    wPrimeStdError: number | null;
  }
): CpFitResult {
  const range = dateRange(points);
  return {
    sufficient: fit != null,
    cp: fit?.cp ?? null,
    wPrime: fit?.wPrime ?? null,
    rSquared: fit?.rSquared ?? null,
    powerRmse: fit?.powerRmse ?? null,
    cpStdError: fit?.cpStdError ?? null,
    wPrimeStdError: fit?.wPrimeStdError ?? null,
    pointCount: points.length,
    minDuration: points.length > 0 ? points[0].duration : null,
    maxDuration: points.length > 0 ? points[points.length - 1].duration : null,
    earliestDate: range.earliest,
    latestDate: range.latest,
    points,
    message,
  };
}

/**
 * Fit CP and W′ to mean-maximal powers.
 * One point per duration; if duplicates are passed, the highest power wins.
 */
export function fitCriticalPower(rawPoints: CpInputPoint[]): CpFitResult {
  const byDuration = new Map<number, CpInputPoint>();

  for (const point of rawPoints) {
    if (!Number.isFinite(point.duration) || !Number.isFinite(point.power)) continue;
    if (point.duration < CP_DURATION_MIN_SEC || point.duration > CP_DURATION_MAX_SEC) continue;
    if (point.power <= 0) continue;
    const previous = byDuration.get(point.duration);
    if (!previous || point.power > previous.power) byDuration.set(point.duration, point);
  }

  const selected = Array.from(byDuration.values()).sort((a, b) => a.duration - b.duration);
  const preview: CpFitPoint[] = selected.map((point) => ({
    duration: point.duration,
    power: Math.round(point.power),
    work: Math.round(point.power * point.duration),
    predictedPower: null,
    activityId: point.activityId,
    activityName: point.activityName,
    activityDate: point.activityDate ?? null,
  }));

  if (selected.length < CP_MIN_POINTS) {
    return resultFrom(
      preview,
      `Servono almeno ${CP_MIN_POINTS} durate tra 2 e 20 minuti. Trovate: ${selected.length}.`
    );
  }

  const span = selected[selected.length - 1].duration - selected[0].duration;
  if (span < CP_MIN_SPAN_SEC) {
    return resultFrom(
      preview,
      "Le durate trovate sono troppo vicine tra loro per separare CP e W'. Servono sforzi più corti e più lunghi."
    );
  }

  const n = selected.length;
  let sumT = 0;
  let sumW = 0;
  let sumTT = 0;
  let sumTW = 0;
  for (const point of selected) {
    const work = point.power * point.duration;
    sumT += point.duration;
    sumW += work;
    sumTT += point.duration * point.duration;
    sumTW += point.duration * work;
  }

  const meanT = sumT / n;
  const sxx = sumTT - (sumT * sumT) / n;
  const syy = selected.reduce((sum, point) => {
    const work = point.power * point.duration;
    const meanW = sumW / n;
    return sum + (work - meanW) ** 2;
  }, 0);
  const sxy = sumTW - (sumT * sumW) / n;

  if (!(sxx > 1)) {
    return resultFrom(preview, "Le durate non bastano per distinguere CP e W'.");
  }

  const slope = sxy / sxx;
  const intercept = sumW / n - slope * meanT;
  const ssRes = selected.reduce((sum, point) => {
    const work = point.power * point.duration;
    const predicted = slope * point.duration + intercept;
    return sum + (work - predicted) ** 2;
  }, 0);

  if (!Number.isFinite(slope) || !Number.isFinite(intercept)) {
    return resultFrom(preview, "Impossibile calcolare la regressione su questi punti.");
  }

  const cp = Math.round(slope);
  const wPrime = Math.round(intercept);
  if (
    cp < CP_WATTS_MIN ||
    cp > CP_WATTS_MAX ||
    wPrime < W_PRIME_JOULES_MIN ||
    wPrime > W_PRIME_JOULES_MAX
  ) {
    return resultFrom(
      preview,
      "La stima di CP o W' è fuori dall'intervallo atteso. Servono sforzi massimali, senza picchi del misuratore."
    );
  }

  const dof = n - 2;
  const mse = dof > 0 ? ssRes / dof : null;
  const cpStdError = mse != null ? round1(Math.sqrt(mse / sxx)) : null;
  const wPrimeStdError =
    mse != null ? Math.round(Math.sqrt(mse * (1 / n + (meanT * meanT) / sxx))) : null;
  const rSquared = syy > 0 ? round4(1 - ssRes / syy) : null;

  let residualSq = 0;
  const fitted: CpFitPoint[] = selected.map((point) => {
    const predicted = slope + intercept / point.duration;
    residualSq += (point.power - predicted) ** 2;
    return {
      duration: point.duration,
      power: Math.round(point.power),
      work: Math.round(point.power * point.duration),
      predictedPower: Math.round(predicted),
      activityId: point.activityId,
      activityName: point.activityName,
      activityDate: point.activityDate ?? null,
    };
  });
  const powerRmse = round1(Math.sqrt(residualSq / n));

  return resultFrom(fitted, null, {
    cp,
    wPrime,
    rSquared,
    powerRmse,
    cpStdError,
    wPrimeStdError,
  });
}

/**
 * Saved profile values win only when both CP and W′ are set.
 * Otherwise the automatic estimate is used, and only as a pair.
 */
export function resolveCpWPrime(
  saved: { cp?: number | null; wPrime?: number | null } | null | undefined,
  estimate: { sufficient?: boolean; cp?: number | null; wPrime?: number | null } | null | undefined
): ResolvedCp | null {
  const savedCp = saved?.cp;
  const savedWPrime = saved?.wPrime;
  if (
    typeof savedCp === "number" &&
    savedCp > 0 &&
    typeof savedWPrime === "number" &&
    savedWPrime > 0
  ) {
    return { cp: savedCp, wPrime: savedWPrime, source: "profile" };
  }

  if (
    estimate?.sufficient &&
    typeof estimate.cp === "number" &&
    estimate.cp > 0 &&
    typeof estimate.wPrime === "number" &&
    estimate.wPrime > 0
  ) {
    return { cp: estimate.cp, wPrime: estimate.wPrime, source: "estimate" };
  }

  return null;
}

/**
 * Skiba W′ balance.
 *
 * `power[i]` is one sample every `samplingRate` seconds (stored streams use 5).
 * The sample is treated as constant power for that interval — it is not expanded
 * as if the array were 1 Hz.
 *
 * Above CP the balance falls by (P − CP) · dt joules.
 * At or below CP it reconstitutes with
 *   τ = 546 · e^(−0.01 · (CP − P)) + 316
 *   W′bal ← W′ − (W′ − W′bal) · e^(−dt / τ)
 */
export function calculateWPrimeBalance(
  power: number[],
  samplingRate: number,
  cp: number,
  wPrime: number
): WPrimeBalance | null {
  if (!power.length || !(samplingRate > 0) || !(cp > 0) || !(wPrime > 0)) return null;
  if (!Number.isFinite(samplingRate) || !Number.isFinite(cp) || !Number.isFinite(wPrime)) {
    return null;
  }

  const dt = samplingRate;
  const balance = new Array<number>(power.length);
  let wBal = wPrime;
  let minJoules = wPrime;
  let minIndex = 0;

  for (let i = 0; i < power.length; i++) {
    const p = Number.isFinite(power[i]) ? power[i] : 0;
    if (p > cp) {
      wBal -= (p - cp) * dt;
      if (wBal < 0) wBal = 0;
    } else {
      const dcp = cp - p;
      const tau = 546 * Math.exp(-0.01 * dcp) + 316;
      wBal = wPrime - (wPrime - wBal) * Math.exp(-dt / tau);
      if (wBal > wPrime) wBal = wPrime;
      if (wBal < 0) wBal = 0;
    }
    balance[i] = wBal;
    if (wBal < minJoules) {
      minJoules = wBal;
      minIndex = i;
    }
  }

  return {
    balance,
    minJoules,
    minIndex,
    minTimeSec: minIndex * dt,
  };
}

export function formatCpDuration(seconds: number): string {
  if (seconds % 60 === 0 && seconds >= 60) {
    const minutes = seconds / 60;
    return minutes === 1 ? "1 min" : `${minutes} min`;
  }
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes} min ${rest} s`;
}

export function formatKj(joules: number, digits = 1): string {
  return (joules / 1000).toFixed(digits);
}

/** RMSE of the power residuals, used only as a label next to the numbers. */
export function cpFitQuality(powerRmse: number | null): "buono" | "discreto" | "da verificare" | null {
  if (powerRmse == null || !Number.isFinite(powerRmse)) return null;
  if (powerRmse <= 8) return "buono";
  if (powerRmse <= 15) return "discreto";
  return "da verificare";
}
