import assert from "node:assert/strict";
import test from "node:test";
import { adminLoadState, financeDataMatchesDate } from "../src/lib/admin-load-state";

test("empty, error, successful zero and stale states remain distinct", () => {
  assert.equal(adminLoadState(false, false, true), "loading");
  assert.equal(adminLoadState(false, true, false), "error");
  assert.equal(adminLoadState(true, false, false), "ready");
  assert.equal(adminLoadState(true, true, false), "stale");
  assert.equal(adminLoadState(false, false, false), "unavailable");
});

test("finance data is used only for its own date", () => {
  assert.equal(financeDataMatchesDate("2026-12-25", "2026-12-24"), false);
  assert.equal(financeDataMatchesDate("2026-12-25", undefined), false);
  assert.equal(financeDataMatchesDate("2026-12-25", "2026-12-25"), true);
});
