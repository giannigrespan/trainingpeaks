import { createHash, timingSafeEqual } from "crypto";

const MAX_TOKEN_LENGTH = 4096;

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

export type AgentTokenStatus = "ok" | "unconfigured" | "unauthorized";

/**
 * Empty or missing expected token is unconfigured (never allow).
 * A missing or non-matching bearer token is unauthorized.
 */
export function agentTokenStatus(
  expected: string | undefined,
  provided: string | null
): AgentTokenStatus {
  if (!expected) return "unconfigured";
  if (!provided || !bearerTokenMatches(provided, expected)) return "unauthorized";
  return "ok";
}
