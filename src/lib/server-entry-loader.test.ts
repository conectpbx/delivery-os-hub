import assert from "node:assert/strict";
import test from "node:test";
import { createServerEntryLoader } from "./server-entry-loader";
import { renderErrorPage } from "./error-page";

test("failed initialization is shared by concurrent requests, then a new request can recover", async () => {
  let attempts = 0;
  const handler = { fetch: () => new Response("ok") };
  const load = createServerEntryLoader(async () => {
    attempts++;
    if (attempts === 1) throw new Error("temporary startup failure");
    return handler;
  });
  const first = load();
  assert.equal(load(), first);
  await assert.rejects(first, /temporary startup failure/);
  assert.equal(await load(), handler);
  assert.equal(await load(), handler);
  assert.equal(attempts, 2);
});

test("server fallback is Portuguese, includes a safe diagnostic reference and never clears drafts", () => {
  const html = renderErrorPage("SSR-123<script>alert(1)</script>");
  assert.match(html, /lang="pt-BR"/);
  assert.match(html, /Não foi possível abrir o aplicativo/);
  assert.match(html, /Tentar novamente/);
  assert.match(html, /Referência:/);
  assert.doesNotMatch(html, /<script>alert|localStorage|indexedDB|caches.delete/);
  assert.doesNotMatch(html, /This page didn't load/);
});
