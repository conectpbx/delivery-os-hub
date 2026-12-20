import assert from "node:assert/strict";
import test from "node:test";
import { createSharedJourneyReader } from "./shared-journey-read";

test("concurrent journey readers share one request, isolate accounts and cancellation", async () => {
  const pending: Record<string, (value: string) => void> = {};
  let calls = 0;
  const reader = createSharedJourneyReader<string>((userId) => {
    calls++;
    return new Promise((resolve) => {
      pending[userId] = resolve;
    });
  });
  const controller = new AbortController();
  const aborted = reader.read("a", controller.signal);
  const survivor = reader.read("a");
  const other = reader.read("b");
  await Promise.resolve();
  assert.equal(calls, 2);
  controller.abort();
  await assert.rejects(aborted);
  pending["a"]!("account-a");
  pending["b"]!("account-b");
  assert.equal(await survivor, "account-a");
  assert.equal(await other, "account-b");
});

test("failed reads can retry and writes invalidate an in-flight snapshot", async () => {
  let calls = 0;
  const reader = createSharedJourneyReader(async () => {
    calls++;
    if (calls === 1) throw new Error("offline");
    return calls;
  });
  await assert.rejects(reader.read("a"), /offline/);
  assert.equal(await reader.read("a"), 2);
  const old = reader.read("a");
  reader.invalidate("a");
  const fresh = reader.read("a");
  assert.notEqual(old, fresh);
  assert.equal(await old, 3);
  assert.equal(await fresh, 4);
});
