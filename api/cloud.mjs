import { WebSocketServer } from "ws";
export async function postgres(pool, backend, notify) {
  await pool.query(
    "CREATE TABLE IF NOT EXISTS saath_circles (id text PRIMARY KEY, data jsonb NOT NULL)",
  );
  async function request(body, key, cleanup = false) {
    const client = await pool.connect();
    const alerts = [];
    try {
      await client.query("BEGIN");
      const circles = new Map();
      if (body.action !== "create") {
        const { rows } = await client.query(
          "SELECT data FROM saath_circles WHERE id=$1 FOR UPDATE",
          [body.circle],
        );
        if (rows.length) circles.set(body.circle, rows[0].data);
      }
      const api = backend(
        null,
        Date.now,
        (...args) => alerts.push(args),
        circles,
      );
      let result;
      if (cleanup) api.sweep();
      else result = api.request(body, key);
      if (body.action !== "state") {
        if (!circles.size)
          await client.query("DELETE FROM saath_circles WHERE id=$1", [
            body.circle,
          ]);
        for (const [id, data] of circles)
          await client.query(
            "INSERT INTO saath_circles VALUES ($1,$2) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
            [id, JSON.stringify(data)],
          );
      }
      await client.query("COMMIT");
      for (const args of alerts) notify(...args);
      return result;
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }
  return {
    request,
    async sweep() {
      for (const { id } of (await pool.query("SELECT id FROM saath_circles"))
        .rows) {
        await request({ circle: id }, undefined, true);
      }
    },
  };
}
export function realtime(server, api) {
  const sockets = new WebSocketServer({
    server,
    path: "/live",
    maxPayload: 1024,
    perMessageDeflate: false,
  });
  sockets.on("connection", (socket) => {
    const deadline = setTimeout(() => socket.terminate(), 5000);
    socket.once("close", () => clearTimeout(deadline));
    socket.on("error", () => socket.terminate());
    socket.once("message", async (raw) => {
      try {
        const { circle, token } = JSON.parse(raw);
        await api.request({ action: "state", circle }, token);
        clearTimeout(deadline);
        socket.circle = circle;
        socket.send("sync");
      } catch {
        socket.terminate();
      }
    });
  });
  return async (body, key) => {
    const data = await api.request(body, key);
    if (body.action !== "state")
      for (const socket of sockets.clients) {
        if (socket.circle !== body.circle || !socket.circle) continue;
        if (["remove", "leave", "recover"].includes(body.action))
          socket.close();
        else if (socket.readyState === 1) socket.send("sync");
      }
    return data;
  };
}
