import { createHash, timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";

const MAX_TOKEN_LENGTH = 4096;

export class AgentOwnerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AgentOwnerError";
  }
}

/**
 * Constant-time bearer check. Digests are hashed first so unequal lengths
 * still compare with timingSafeEqual (it throws when buffer lengths differ).
 */
export function bearerTokenMatches(provided: string, expected: string): boolean {
  if (
    provided.length === 0 ||
    expected.length === 0 ||
    provided.length > MAX_TOKEN_LENGTH ||
    expected.length > MAX_TOKEN_LENGTH
  ) {
    return false;
  }

  const providedDigest = createHash("sha256").update(provided).digest();
  const expectedDigest = createHash("sha256").update(expected).digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

function readBearerToken(req: NextRequest): string | null {
  const header = req.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  return match ? match[1] : null;
}

export function unauthorizedAgentResponse(): NextResponse {
  return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
}

/** 401 when AGENT_READ_TOKEN is unset or the bearer token does not match. */
export function authorizeAgentRequest(req: NextRequest): NextResponse | null {
  const expected = process.env.AGENT_READ_TOKEN;
  if (!expected) return unauthorizedAgentResponse();

  const provided = readBearerToken(req);
  if (!provided || !bearerTokenMatches(provided, expected)) {
    return unauthorizedAgentResponse();
  }
  return null;
}

/**
 * The single athlete these read routes may expose.
 * AGENT_USER_ID wins, then AGENT_USER_EMAIL, then the sole user document.
 */
export async function resolveAgentUserId(): Promise<string> {
  const configuredId = process.env.AGENT_USER_ID?.trim();
  if (configuredId) return configuredId;

  const db = await getDb();
  const email = process.env.AGENT_USER_EMAIL?.trim();
  if (email) {
    const user = await db
      .collection("users")
      .findOne({ email }, { projection: { _id: 1 } });
    if (!user) {
      throw new AgentOwnerError(
        "AGENT_USER_EMAIL is set but no user with that email exists"
      );
    }
    return user._id.toString();
  }

  const users = await db
    .collection("users")
    .find({}, { projection: { _id: 1 } })
    .limit(2)
    .toArray();

  if (users.length === 1) return users[0]._id.toString();

  if (users.length === 0) {
    throw new AgentOwnerError(
      "Cannot resolve the agent owner: the users collection is empty. Set AGENT_USER_ID or AGENT_USER_EMAIL."
    );
  }

  throw new AgentOwnerError(
    "Cannot resolve the agent owner: more than one user exists. Set AGENT_USER_ID or AGENT_USER_EMAIL."
  );
}

export async function withAgentRead(
  req: NextRequest,
  handler: (userId: string) => Promise<NextResponse>
): Promise<NextResponse> {
  const denied = authorizeAgentRequest(req);
  if (denied) return denied;

  try {
    const userId = await resolveAgentUserId();
    return await handler(userId);
  } catch (error) {
    if (error instanceof AgentOwnerError) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
    console.error("Agent read API error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to read training data" },
      { status: 500 }
    );
  }
}
