import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { backend } from "./server.mjs";
import { postgres } from "./cloud.mjs";
test("PostgreSQL persistence, rollback, expiry sweep and deletion", async () => {
  const db = new PGlite();
  const pool = {
    query: db.query.bind(db),
    connect: async () => ({ query: db.query.bind(db), release() {} }),
  };
  try {
    const api = await postgres(pool, backend, () => {});
    const { circle, token } = await api.request({
      action: "create",
      name: "A",
    });
    const call = (action, key = token) => api.request({ action, circle }, key);
    await assert.rejects(call("state", "wrong"));
    await api.sweep();
    assert.equal((await call("state")).people.length, 1);
    await call("leave");
    await assert.rejects(call("state"));
  } finally {
    await db.close();
  }
});
