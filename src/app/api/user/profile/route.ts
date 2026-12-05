export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getDb } from "@/lib/mongodb";
import { generatePowerZones } from "@/lib/cycling-metrics";
import {
  CP_WATTS_MAX,
  CP_WATTS_MIN,
  W_PRIME_JOULES_MAX,
  W_PRIME_JOULES_MIN,
} from "@/lib/calculations/critical-power";

function readBoundedNumber(
  value: unknown,
  min: number,
  max: number
): { ok: true; value: number | null } | { ok: false } {
  if (value === null) return { ok: true, value: null };
  if (typeof value === "string" && value.trim() === "") return { ok: true, value: null };
  const numeric = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(numeric)) return { ok: false };
  if (numeric <= 0) return { ok: true, value: null };
  const rounded = Math.round(numeric);
  if (rounded < min || rounded > max) return { ok: false };
  return { ok: true, value: rounded };
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json(
        { success: false, error: "Non autorizzato" },
        { status: 401 }
      );
    }

    const db = await getDb();
    const user = await db
      .collection("users")
      .findOne(
        { email: session.user.email },
        { projection: { password: 0 } }
      );

    if (!user) {
      return NextResponse.json(
        { success: false, error: "Utente non trovato" },
        { status: 404 }
      );
    }

    // Backfill z6 for profiles that were saved before the 6-zone update
    if (user.powerZones && !user.powerZones.z6 && user.ftp) {
      const zones = generatePowerZones(user.ftp);
      user.powerZones.z6 = zones.z6;
    }

    return NextResponse.json({ success: true, data: user });
  } catch (error) {
    console.error("Get profile error:", error);
    return NextResponse.json(
      { success: false, error: "Errore nel caricamento profilo" },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json(
        { success: false, error: "Non autorizzato" },
        { status: 401 }
      );
    }

    const updates = await req.json();
    const db = await getDb();

    const allowedFields = ["name", "ftp", "weight", "powerZones", "hrZones", "cp", "wPrime"];
    const sanitized: Record<string, unknown> = {};

    for (const key of allowedFields) {
      if (key === "cp" || key === "wPrime") continue;
      if (updates[key] !== undefined) {
        sanitized[key] = updates[key];
      }
    }

    if ("cp" in updates) {
      const parsed = readBoundedNumber(updates.cp, CP_WATTS_MIN, CP_WATTS_MAX);
      if (!parsed.ok) {
        return NextResponse.json(
          { success: false, error: `CP deve essere tra ${CP_WATTS_MIN} e ${CP_WATTS_MAX} W` },
          { status: 400 }
        );
      }
      sanitized.cp = parsed.value;
    }

    if ("wPrime" in updates) {
      const parsed = readBoundedNumber(updates.wPrime, W_PRIME_JOULES_MIN, W_PRIME_JOULES_MAX);
      if (!parsed.ok) {
        return NextResponse.json(
          {
            success: false,
            error: `W' deve essere tra ${W_PRIME_JOULES_MIN / 1000} e ${W_PRIME_JOULES_MAX / 1000} kJ`,
          },
          { status: 400 }
        );
      }
      sanitized.wPrime = parsed.value;
    }

    // Auto-generate power zones if FTP changed and zones not provided
    if (sanitized.ftp && !sanitized.powerZones) {
      sanitized.powerZones = generatePowerZones(sanitized.ftp as number);
    }

    sanitized.updatedAt = new Date();

    await db
      .collection("users")
      .updateOne({ email: session.user.email }, { $set: sanitized });

    return NextResponse.json({ success: true, data: sanitized });
  } catch (error) {
    console.error("Update profile error:", error);
    return NextResponse.json(
      { success: false, error: "Errore nell'aggiornamento profilo" },
      { status: 500 }
    );
  }
}
