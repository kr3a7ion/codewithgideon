import {test} from "node:test";
import assert from "node:assert/strict";

const {isSafeMessageId} = await import("../lib/index.js");

test("app and website message ids are accepted", () => {
  assert.ok(isSafeMessageId("client-1732860000000000-general"));
  assert.ok(isSafeMessageId("web_u1AbC_1732860000000"));
});

test("ids that could reach another document are refused", () => {
  assert.equal(isSafeMessageId(""), false);
  assert.equal(isSafeMessageId("short"), false);
  assert.equal(isSafeMessageId("a/b/c/defgh"), false);
  assert.equal(isSafeMessageId("abc..defgh"), false);
  assert.equal(isSafeMessageId("x".repeat(161)), false);
});
