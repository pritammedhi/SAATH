import { postgres, realtime } from "./cloud.mjs";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, createHash } from "node:crypto";
import { createServer } from "node:http";
const id = () => randomBytes(16).toString("hex");
const hash = (x) => createHash("sha256").update(x).digest("hex");
const check = (ok, message = "Invalid request") => {
  if (!ok) throw Error(message);
};
const label = (x) =>
  typeof x === "string" && /^[\p{L}\p{M}\p{N} ._-]{1,30}$/u.test(x) && x.trim();
const coords = (p) =>
  Number.isFinite(p.lat) &&
  Math.abs(p.lat) <= 90 &&
  Number.isFinite(p.lon) &&
  Math.abs(p.lon) <= 180;
const rad = (x) => (x * Math.PI) / 180;
function meters(a, b) {
  return (
    12742000 *
    Math.asin(
      Math.min(
        1,
        Math.hypot(
          Math.sin(rad(a.lat - b.lat) / 2),
          Math.sqrt(Math.cos(rad(a.lat)) * Math.cos(rad(b.lat))) *
            Math.sin(rad(a.lon - b.lon) / 2),
        ),
      ),
    )
  );
}
export function backend(
  file = "circle.db",
  now = Date.now,
  notify = push,
  memory,
) {
  const db = memory ? null : new DatabaseSync(file);
  db?.exec(
    "CREATE TABLE IF NOT EXISTS circles (id TEXT PRIMARY KEY, data TEXT)",
  );
  const save = db?.prepare("INSERT OR REPLACE INTO circles VALUES (?,?)");
  const circles =
    memory ||
    new Map(
      db
        .prepare("SELECT * FROM circles")
        .all()
        .map((r) => [r.id, JSON.parse(r.data)]),
    );
  const persist = (c) => {
    save?.run(c.id, JSON.stringify(c));
    circles.set(c.id, c);
  };
  function reset(m) {
    delete m.session;
    delete m.point;
    m.route = [];
    m.until = 0;
    m.history = false;
  }
  function clean(c, t) {
    for (const m of c.people) {
      if (m.until <= t) reset(m);
      m.route = m.route.filter((p) => p.time > t - 86400000);
    }
    c.events = c.events.filter((e) => e.time > t - 86400000);
    if (c.invite?.until <= t) delete c.invite;
  }
  function request(b, key = "") {
    const t = now(),
      a = b.action;
    let c = structuredClone(circles.get(b.circle)),
      token;
    if (a === "create") c = { id: id(), people: [], events: [] };
    check(c, "Circle unavailable");
    clean(c, t);
    let me = c.people.find((m) => m.auth === hash(key));
    if (a === "create" || a === "join") {
      check(label(b.name), "Enter a name (1–30 letters or digits)");
      if (a === "join") {
        check(
          typeof b.code === "string" && c.invite?.hash === hash(b.code),
          "Invite invalid or expired",
        );
        check(c.people.length < 12, "Circle full");
        check(
          !c.people.some(
            (m) => m.name.toLowerCase() === b.name.trim().toLowerCase(),
          ),
          "Choose a unique name",
        );
        delete c.invite;
        c.people.forEach(reset);
        c.events = [];
      }
      token = id() + id();
      me = { name: b.name.trim(), id: id(), auth: hash(token) };
      reset(me);
      c.people.push(me);
    }
    if (a === "recover") {
      check(
        typeof b.code === "string" && b.code.length === 64,
        "Invalid recovery key",
      );
      me = c.people.find((m) => m.recovery === hash(b.code));
      check(me, "Invalid recovery key");
      delete me.recovery;
      delete me.push;
      delete c.invite;
      token = id() + id();
      me.auth = hash(token);
      c.people.forEach(reset);
      c.events = [];
    }
    check(me, "Access revoked");
    let invite, alert;
    const owner = c.people[0] === me;
    let recovery;
    if (a === "backup") {
      const secret = id() + id();
      me.recovery = hash(secret);
      recovery = c.id + "." + secret;
    } else if (a === "recover") {
    } else if (a === "invite") {
      check(owner, "Owner only");
      const code = id();
      c.invite = { hash: hash(code), until: t + 600000 };
      invite = c.id + "." + code;
    } else if (a === "remove" || a === "leave") {
      const target =
        a === "leave" ? me : c.people.find((m) => m.id === b.target);
      check(target && (a === "leave" || (owner && target !== me)));
      c.people = c.people.filter((m) => m !== target);
      delete c.invite;
      c.people.forEach(reset);
      c.events = [];
      if (!c.people.length) {
        db?.prepare("DELETE FROM circles WHERE id=?").run(c.id);
        circles.delete(c.id);
      } else persist(c);
      return {};
    } else if (a === "start") {
      check(
        b.roster === c.people.map((m) => m.id).join(","),
        "Family changed. Refresh first.",
      );
      check([15, 60, 480].includes(b.minutes));
      reset(me);
      me.session = id();
      me.until = t + b.minutes * 60000;
      me.history = b.history === true;
    } else if (a === "stop") reset(me);
    else if (a === "zone") {
      check(coords(b) && label(b.name));
      me.zone = { lat: b.lat, lon: b.lon, name: b.name };
    } else if (a === "clearZone") delete me.zone;
    else if (a === "point") {
      check(me.session && me.session === b.session, "Sharing ended");
      check(
        coords(b) &&
          Number.isFinite(b.time) &&
          Math.abs(t - b.time) < 120000 &&
          Number.isFinite(b.accuracy) &&
          b.accuracy >= 0,
      );
      if (!me.point || b.time > me.point.time) {
        const p = {
          lat: b.lat,
          lon: b.lon,
          time: b.time,
          accuracy: b.accuracy,
          battery:
            Number.isInteger(b.battery) && b.battery >= 0 && b.battery <= 100
              ? b.battery
              : null,
        };
        me.point = p;
        if (me.history) {
          me.route.push({ lat: p.lat, lon: p.lon, time: p.time });
          me.route = me.route.slice(-500);
        }
        if (me.zone && p.accuracy < 80) {
          const d = meters(me.zone, p);
          if (d > 250) me.zone.away = true;
          if (d < 150 && me.zone.away) {
            alert = "arrived at " + me.zone.name;
            me.zone.away = false;
          }
        }
      }
    } else if (a === "push") {
      check(
        typeof b.push === "string" &&
          /^Expo(nent)?PushToken\[[\w-]{8,200}\]$/.test(b.push),
      );
      me.push = b.push;
    } else if (a === "ack") {
      const event = c.events.find((e) => e.kind === "sos" && e.id === b.event);
      check(
        event && event.sender !== me.id && !event.seen.includes(me.name),
        "Alert unavailable",
      );
      event.seen.push(me.name);
      const sender = c.people.find((m) => m.id === event.sender);
      if (sender?.push)
        notify(sender.push, "A family member acknowledged your SOS");
    } else if (a === "sos" || a === "safe") {
      check(!me[a] || t - me[a] >= 30000, "Wait 30 seconds before repeating");
      me[a] = t;
      alert = a === "sos" ? "needs help • SOS" : "checked in safe";
    } else check(["state", "create", "join"].includes(a));
    if (alert) {
      c.events.unshift({
        id: id(),
        kind: a,
        sender: me.id,
        seen: [],
        time: t,
        text: me.name + " " + alert,
      });
      c.events = c.events.slice(0, 40);
    }
    if (a !== "state") persist(c);
    if (alert)
      for (const m of c.people)
        if (m !== me && m.push)
          notify(
            m.push,
            a === "sos" ? "Family SOS • Open Saath now" : "New family update",
          );
    if (a === "point") return { ok: true };
    return {
      circle: c.id,
      token,
      invite,
      recovery,
      me: me.id,
      session: me.session,
      zone: me.zone?.name,
      events: c.events,
      people: c.people.map(({ id, name, point, route, until, history }) => ({
        id,
        name,
        point,
        route,
        until,
        history,
      })),
    };
  }
  return {
    request,
    sweep() {
      for (const c of circles.values()) {
        clean(c, now());
        persist(c);
      }
    },
  };
}
async function push(to, body) {
  try {
    const res = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to,
        title: "Saath",
        body,
        priority: "high",
        ttl: 300,
        sound: "default",
        channelId: "family",
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok || (await res.json()).data?.status === "error")
      console.warn("Push rejected");
  } catch {
    console.warn("Push unavailable");
  }
}
if (import.meta.main) {
  const api = process.env.DATABASE_URL
      ? await postgres(
          new (await import("pg")).Pool({
            connectionString: process.env.DATABASE_URL,
            ssl: { rejectUnauthorized: true },
          }),
          backend,
          push,
        )
      : backend(),
    limits = new Map();
  setInterval(() => {
    limits.clear();
    Promise.resolve(api.sweep()).catch(() => console.warn("Cleanup failed"));
  }, 60000);
  const server = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    try {
      if (req.method === "GET" && req.url === "/health") {
        res.end(JSON.stringify({service:"saath", ok:true}));
        return;
      }
      const ip = req.socket.remoteAddress;
      limits.set(ip, (limits.get(ip) || 0) + 1);
      check(limits.get(ip) <= 900, "Too many requests");
      check(req.method === "POST" && req.url === "/api");
      let raw = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        raw += chunk;
        check(raw.length < 4096);
      }
      res.end(
        JSON.stringify(
          await dispatch(
            JSON.parse(raw),
            req.headers.authorization?.replace(/^Bearer /, "") || "",
          ),
        ),
      );
    } catch (e) {
      res.statusCode = 400;
      res.end(
        JSON.stringify({
          error:
            e.constructor === Error && !e.code ? e.message : "Invalid request",
        }),
      );
    }
  });
  const dispatch = realtime(server, api);
  server.listen(Number(process.env.PORT || 8787), process.env.PORT ? "0.0.0.0" : "127.0.0.1");
}
