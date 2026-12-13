import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_COACH_ANALYSIS_CHARS,
  hasCoachAnalysis,
  parseCoachAnalysisBody,
  parseCoachMarkdown,
  parseInlineMarkdown,
  toAgentRideSummary,
} from "./coach-analysis.ts";

describe("parseCoachAnalysisBody", () => {
  it("requires a JSON object with non-empty text", () => {
    assert.deepEqual(parseCoachAnalysisBody(null), {
      ok: false,
      error: "JSON body must be an object with a text field",
    });
    assert.deepEqual(parseCoachAnalysisBody(["note"]), {
      ok: false,
      error: "JSON body must be an object with a text field",
    });
    assert.deepEqual(parseCoachAnalysisBody({ text: 12 }), {
      ok: false,
      error: "text must be a non-empty string",
    });
    assert.deepEqual(parseCoachAnalysisBody({ text: "   \n" }), {
      ok: false,
      error: "text must be a non-empty string",
    });
  });

  it("trims text and keeps internal newlines", () => {
    assert.deepEqual(parseCoachAnalysisBody({ text: "  **Soglia**\n- tenuta\n" }), {
      ok: true,
      text: "**Soglia**\n- tenuta",
    });
  });

  it("rejects text longer than 20000 characters", () => {
    const limit = "a".repeat(MAX_COACH_ANALYSIS_CHARS);
    assert.equal(parseCoachAnalysisBody({ text: limit }).ok, true);
    const tooLong = parseCoachAnalysisBody({ text: `${limit}a` });
    assert.equal(tooLong.ok, false);
    if (!tooLong.ok) {
      assert.match(tooLong.error, /20000/);
    }
  });
});

describe("coach analysis summary", () => {
  it("flags a stored note and omits the markdown body", () => {
    const summary = toAgentRideSummary({
      _id: { toString: () => "abc123" },
      name: "Uscita",
      coachAnalysis: { text: "Nota lunga", updatedAt: new Date() },
    });
    assert.equal(summary.id, "abc123");
    assert.equal(summary.name, "Uscita");
    assert.equal(summary.hasCoachAnalysis, true);
    assert.equal("coachAnalysis" in summary, false);
  });

  it("is false when the note is missing or blank", () => {
    assert.equal(hasCoachAnalysis(undefined), false);
    assert.equal(hasCoachAnalysis({ text: "  " }), false);
    assert.equal(
      toAgentRideSummary({ _id: { toString: () => "1" }, name: "Vuota" }).hasCoachAnalysis,
      false
    );
  });
});

describe("parseCoachMarkdown", () => {
  it("parses headings, bold, and bullet lists", () => {
    const blocks = parseCoachMarkdown(
      "## Fondo\n\nTenuta **buona** e __regolare__.\n\n- primo\n- **secondo** punto\n* terzo"
    );
    assert.deepEqual(blocks, [
      { type: "heading", level: 2, text: "Fondo" },
      { type: "paragraph", lines: ["Tenuta **buona** e __regolare__."] },
      { type: "list", items: ["primo", "**secondo** punto", "terzo"] },
    ]);
    assert.deepEqual(parseInlineMarkdown("Tenuta **buona** e __regolare__."), [
      { bold: false, text: "Tenuta " },
      { bold: true, text: "buona" },
      { bold: false, text: " e " },
      { bold: true, text: "regolare" },
      { bold: false, text: "." },
    ]);
  });

  it("leaves HTML as text instead of structure", () => {
    const blocks = parseCoachMarkdown("<script>alert(1)</script>\n\n- <b>ciao</b>");
    assert.deepEqual(blocks, [
      { type: "paragraph", lines: ["<script>alert(1)</script>"] },
      { type: "list", items: ["<b>ciao</b>"] },
    ]);
    assert.deepEqual(parseInlineMarkdown("<img src=x onerror=alert(1)>"), [
      { bold: false, text: "<img src=x onerror=alert(1)>" },
    ]);
  });
});
