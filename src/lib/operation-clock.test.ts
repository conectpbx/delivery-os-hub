import test from "node:test";
import { execFileSync } from "node:child_process";

test("operation indicators share a timer per account, ignore hidden tabs, and dispose subscriptions", () => {
  execFileSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "--input-type=module",
      "-e",
      `
    import assert from 'node:assert/strict';
    import { sharedOperationClock } from './src/lib/operation-clock.ts';
    let timers = 0, clears = 0, reads = 0;
    globalThis.window = new EventTarget();
    globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    globalThis.localStorage = { getItem(key) { reads++; return key.endsWith(':a') ? JSON.stringify({ active: true, startedAt: '2026-12-06T10:00:00Z', distanceKm: 12, last: { lat: 1, lng: 2 } }) : null; } };
    globalThis.setInterval = () => ++timers;
    globalThis.clearInterval = () => clears++;
    const a = sharedOperationClock('a');
    assert.equal(sharedOperationClock('a'), a);
    const stop1 = a.subscribe(() => {});
    const stop2 = a.subscribe(() => {});
    assert.equal(timers, 1);
    assert.equal(reads, 1);
    assert.equal(a.getSnapshot().active.distanceKm, 12);
    assert.equal(a.getSnapshot().active.last, null);
    document.visibilityState = 'hidden';
    window.dispatchEvent(new Event('focus'));
    assert.equal(reads, 1);
    document.visibilityState = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    assert.equal(reads, 2);
    window.dispatchEvent(Object.assign(new Event('storage'), { key: 'unrelated' }));
    assert.equal(reads, 2);
    const b = sharedOperationClock('b');
    const stopB = b.subscribe(() => {});
    assert.equal(b.getSnapshot().active, null);
    stop1();
    assert.equal(clears, 0);
    stop2();
    assert.equal(clears, 1);
    assert.equal(a.getSnapshot().active, null);
    const before = reads;
    window.dispatchEvent(new Event('deliveryos:trip-changed'));
    assert.equal(reads, before + 1); // only B is still subscribed
    stopB();
    assert.equal(clears, 2);
    const after = reads;
    window.dispatchEvent(new Event('focus'));
    assert.equal(reads, after);
  `,
    ],
    { cwd: process.cwd(), stdio: "pipe" },
  );
});
