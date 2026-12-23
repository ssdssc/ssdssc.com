import assert from "node:assert/strict";
import { test } from "node:test";
import { openPage, saveAddress, wakeServer } from "../../src/lib/mpsu-engine/wake.mjs";

function memory() {
  const rows = new Map();
  return { rows, get: async (k) => rows.get(k) ?? null, put: async (k, v) => { rows.set(k, v); } };
}

test("the page answers", async (t) => {
  const http = await openPage(0);
  t.after(() => http.close());
  const res = await fetch(`http://127.0.0.1:${http.address().port}/anything`);
  assert.deepEqual([res.status, await res.text()], [200, "ok"]);
});

test("visits wake the server at most every 4 minutes, and only at a Render address", async () => {
  const store = memory(), calls = [];
  const fetchImpl = async (url) => { calls.push(url); throw new Error("still waking up"); };
  const at = 10 ** 12, min = 60_000;
  await saveAddress(store, "https://example.com");
  await saveAddress(store, undefined);
  assert.equal(store.rows.size, 0);
  assert.equal(await wakeServer(store, { fetchImpl, now: at }), false);
  await saveAddress(store, "https://esper.onrender.com");
  assert.equal(await wakeServer(store, { fetchImpl, now: at + 5 * min }), true);
  assert.equal(await wakeServer(store, { fetchImpl, now: at + 6 * min }), false);
  assert.equal(await wakeServer(store, { fetchImpl, now: at + 10 * min }), true);
  store.rows.set("server", { url: "https://onrender.com.example.com" });
  assert.equal(await wakeServer(store, { fetchImpl, now: at + 15 * min }), false);
  assert.deepEqual(calls, ["https://esper.onrender.com", "https://esper.onrender.com"]);
});
