import assert from "node:assert/strict";
import test from "node:test";
import { MutationObserver, QueryClient } from "@tanstack/react-query";
import { insertCacheLifecycle, listScope } from "./delivery-scope";

test("a single delivery saves without mapping an object and replaces its draft in paginated history", async () => {
  const client = new QueryClient();
  const key = ["deliveries", "history", listScope({})];
  client.setQueryData(key, { pages: [{ rows: [], total: 0, next: null }], pageParams: [0] });
  const values = {
    app_name: "Teste",
    earnings: 25,
    distance_km: 4.2,
    occurred_at: "2026-12-21T14:00:00Z",
  };
  const created = { ...values, id: "saved-delivery", user_id: "owner" };
  const mutation = new MutationObserver(client, {
    ...insertCacheLifecycle(client, "deliveries", () => "owner"),
    mutationFn: async (row: Record<string, unknown>) => {
      assert.deepEqual(row, values);
      const pending = client.getQueryData<{ pages: { rows: Record<string, unknown>[] }[] }>(key);
      assert.equal(pending?.pages[0]?.rows[0]?.["occurred_at"], values.occurred_at);
      assert.equal(pending?.pages[0]?.rows[0]?.["distance_km"], 4.2);
      assert.match(String(pending?.pages[0]?.rows[0]?.["id"]), /^pending-/);
      return created;
    },
  });
  assert.deepEqual(await mutation.mutate(values), created);
  const history = client.getQueryData<{
    pages: { rows: Record<string, unknown>[]; total: number }[];
    pageParams: number[];
  }>(key);
  assert.deepEqual(history?.pages[0]?.rows, [created]);
  assert.equal(history?.pages[0]?.total, 1);
  assert.deepEqual(history?.pageParams, [0]);
  assert.equal(client.getQueryData(["deliveries"]), undefined);
  client.clear();
});

test("a failed insert removes only its draft and preserves another simultaneous insert", async () => {
  const client = new QueryClient();
  client.setQueryData(["apps"], [{ id: "existing", name: "Existing" }]);
  const lifecycle = insertCacheLifecycle(client, "apps", () => "owner");
  const failed = { name: "Failed", fee_percent: 10 };
  const successful = { name: "Saved", fee_percent: 5 };
  const first = await lifecycle.onMutate(failed);
  const second = await lifecycle.onMutate(successful);
  const saved = { ...successful, id: "saved-app", user_id: "owner" };
  await lifecycle.onSuccess(saved, successful, second);
  lifecycle.onError(new Error("network error"), failed, first);
  assert.deepEqual(client.getQueryData(["apps"]), [saved, { id: "existing", name: "Existing" }]);
  client.clear();
});

test("an insert completed after account switching cannot write into the new account cache", async () => {
  const client = new QueryClient();
  let userId = "first";
  const lifecycle = insertCacheLifecycle(client, "deliveries", () => userId);
  client.setQueryData(["deliveries"], []);
  const values = { earnings: 25 };
  const context = await lifecycle.onMutate(values);
  userId = "second";
  const secondAccountRows = [{ id: "second-account-record", user_id: "second" }];
  client.setQueryData(["deliveries"], secondAccountRows);
  await lifecycle.onSuccess({ ...values, id: "saved", user_id: "first" }, values, context);
  lifecycle.onError(new Error("late error"), values, context);
  assert.deepEqual(client.getQueryData(["deliveries"]), secondAccountRows);
  client.clear();
});
