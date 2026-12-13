import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { agentTokenStatus, bearerTokenMatches } from "./agent-token.ts";

describe("bearerTokenMatches", () => {
  it("accepts an exact match", () => {
    assert.equal(bearerTokenMatches("write-secret", "write-secret"), true);
  });

  it("rejects a different token of the same length", () => {
    assert.equal(bearerTokenMatches("write-secret", "write-secreT"), false);
  });

  it("rejects a different length without throwing", () => {
    assert.equal(bearerTokenMatches("short", "write-secret"), false);
  });

  it("rejects empty and oversized tokens", () => {
    assert.equal(bearerTokenMatches("", "write-secret"), false);
    assert.equal(bearerTokenMatches("a".repeat(4097), "a".repeat(4097)), false);
  });
});

describe("agentTokenStatus", () => {
  it("is unconfigured when the expected token is missing or empty", () => {
    assert.equal(agentTokenStatus(undefined, "token"), "unconfigured");
    assert.equal(agentTokenStatus("", "token"), "unconfigured");
  });

  it("is unauthorized when the bearer token is missing or wrong", () => {
    assert.equal(agentTokenStatus("expected", null), "unauthorized");
    assert.equal(agentTokenStatus("expected", "other"), "unauthorized");
  });

  it("is ok only when the bearer token matches", () => {
    assert.equal(agentTokenStatus("expected", "expected"), "ok");
  });
});
