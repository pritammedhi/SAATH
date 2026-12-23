import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { WebSocket } from "ws";
import { realtime } from "./cloud.mjs";
import { backend } from "./server.mjs";
test(
  "two devices receive invalidations without GPS payloads and removed device loses access",
  { timeout: 5000 },
  async (t) => {
    const server = createServer();
    const send = realtime(server, backend(":memory:"));
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => server.close());
    const a = await send({ action: "create", name: "Owner" });
    const circle = a.circle;
    const { invite } = await send({ action: "invite", circle }, a.token);
    const b = await send({
      action: "join",
      circle,
      code: invite.split(".")[1],
      name: "Guest",
    });
    async function connect(token) {
      const ws = new WebSocket(
        "ws://127.0.0.1:" + server.address().port + "/live",
      );
      t.after(() => ws.terminate());
      await once(ws, "open");
      ws.send(JSON.stringify({ circle, token }));
      return ws;
    }
    const bad = await connect("invalid");
    await once(bad, "close");
    const guest = await connect(b.token);
    assert.equal(String((await once(guest, "message"))[0]), "sync");
    const owner = await connect(a.token);
    await once(owner, "message");
    const both = Promise.all([owner, guest].map((ws) => once(ws, "message")));
    await send({ action: "sos", circle }, a.token);
    for (const [msg] of await both) assert.equal(String(msg), "sync");
    const closed = once(guest, "close");
    await send({ action: "remove", target: b.me, circle }, a.token);
    await closed;
    await assert.rejects(send({ action: "state", circle }, b.token));
  },
);
