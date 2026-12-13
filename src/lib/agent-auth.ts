import { NextRequest, NextResponse } from "next/server";
import { agentTokenStatus } from "@/lib/agent-token";
import { getDb } from "@/lib/mongodb";

export { bearerTokenMatches } from "@/lib/agent-token";

export class AgentOwnerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AgentOwnerError";
  }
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
  const status = agentTokenStatus(process.env.AGENT_READ_TOKEN, readBearerToken(req));
  if (status !== "ok") return unauthorizedAgentResponse();
  return null;
}

/**
 * 503 when AGENT_WRITE_TOKEN is unset. 401 when the bearer token does not match.
 * The read token is not accepted here.
 */
export function authorizeAgentWriteRequest(req: NextRequest): NextResponse | null {
  const status = agentTokenStatus(process.env.AGENT_WRITE_TOKEN, readBearerToken(req));
  if (status === "unconfigured") {
    return NextResponse.json(
      { success: false, error: "Agent write is not configured" },
      { status: 503 }
    );
  }
  if (status === "unauthorized") return unauthorizedAgentResponse();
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

export async function withAgentWrite(
  req: NextRequest,
  handler: (userId: string) => Promise<NextResponse>
): Promise<NextResponse> {
  const denied = authorizeAgentWriteRequest(req);
  if (denied) return denied;

  try {
    const userId = await resolveAgentUserId();
    return await handler(userId);
  } catch (error) {
    if (error instanceof AgentOwnerError) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
    console.error("Agent write API error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to update coach analysis" },
      { status: 500 }
    );
  }
}
