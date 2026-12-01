import test from "node:test";
import { execFileSync } from "node:child_process";

test("SSR query caches create no long-lived timers while browser caches still expire", () => {
  execFileSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "--input-type=module",
      "-e",
      `
    import assert from 'node:assert/strict';
    import { timeoutManager } from '@tanstack/query-core';
    import { createAppQueryClient } from './src/lib/app-query-client.ts';
    let timers = 0, cleared = 0;
    timeoutManager.setTimeoutProvider({
      setTimeout: () => ++timers,
      clearTimeout: () => cleared++,
      setInterval: () => { throw Error('unexpected interval'); },
      clearInterval: () => {},
    });
    for (let request = 0; request < 20; request++) {
      const client = createAppQueryClient(false);
      client.getQueryCache().build(client, { queryKey: ['profile'] });
      client.getQueryCache().build(client, { queryKey: ['deliveries'] });
    }
    assert.equal(timers, 0, 'SSR requests must not be retained by seven-day timers');
    const browser = createAppQueryClient(true);
    browser.getQueryCache().build(browser, { queryKey: ['profile'] });
    assert.equal(timers, 1, 'browser offline cache keeps the configured lifetime');
    browser.clear();
    assert.equal(cleared, 1);
  `,
    ],
    { cwd: process.cwd(), stdio: "pipe" },
  );
});
