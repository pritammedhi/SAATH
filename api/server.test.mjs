import test from "node:test";
import assert from "node:assert/strict";
import { backend } from "./server.mjs";
function setup() {
  let t = Date.now(),
    sent = [];
  const { request } = backend(
    ":memory:",
    () => t,
    (...a) => sent.push(a),
  );
  const a = request({ action: "create", name: "A" });
  const call = (action, b = {}, key = a.token) =>
    request({ ...b, action, circle: a.circle }, key);
  const invite = () => call("invite").invite.split(".")[1];
  const join = (code = invite()) => call("join", { name: "B", code }, "");
  const start = (history = false) =>
    call("start", {
      roster: call("state")
        .people.map((m) => m.id)
        .join(","),
      minutes: 15,
      history,
    }).session;
  const point = (session, lat = 20) =>
    call("point", { session, lat, lon: 10, time: ++t, accuracy: 12 });
  return { call, invite, join, start, point, sent, tick: (x) => (t += x) };
}
test("access and invite expiry", () => {
  const { call, invite, join, tick } = setup();
  assert.throws(() => call("state", {}, "bad"));
  const code = invite();
  tick(600001);
  assert.throws(() => join(code));
  const valid = invite(),
    b = join(valid);
  assert.throws(() => join(valid));
  assert.throws(() => call("invite", {}, b.token));
  call("remove", { target: b.me });
  assert.throws(() => call("state", {}, b.token));
});
test("new audience revokes consent and clears data", () => {
  const { start, point, join } = setup();
  const s = start(true);
  point(s);
  assert.equal(join().people[0].route.length, 0);
  assert.throws(() => point(s));
});
test("history off by default, opt in, stop and expiry", () => {
  const { start, point, call, tick } = setup();
  point(start());
  assert.equal(call("state").people[0].route.length, 0);
  const s = start(true);
  point(s);
  assert.equal(call("state").people[0].route.length, 1);
  call("stop");
  assert.throws(() => point(s));
  const next = start();
  point(next);
  tick(900001);
  assert.equal(call("state").people[0].point, undefined);
  assert.throws(() => point(next));
});
test("arrival, SOS and private push tokens", () => {
  const { join, call, point, start, sent } = setup();
  const b = join();
  call("push", { push: "ExpoPushToken[abc123456]" }, b.token);
  call("zone", { name: "Home", lat: 20, lon: 10 });
  const s = start();
  assert.throws(() => point(s, 120));
  point(s, 21);
  point(s);
  point(s);
  assert.equal(sent.length, 1);
  const result = call("sos");
  assert.equal(sent.length, 2);
  assert.throws(() => call("sos"));
  assert(!JSON.stringify(result).includes("abc123456"));
  assert.equal(call("state", {}, b.token).people[0].point.lat, 20);
});
test("recovery revokes prior device and cannot be replayed", () => {
  const { call } = setup();
  const code = call("backup").recovery.split(".")[1];
  const restored = call("recover", { code }, "");
  assert.throws(() => call("state"));
  assert.throws(() => call("recover", { code }, ""));
  assert.equal(call("state", {}, restored.token).me, restored.me);
});
test("SOS acknowledgement requires another member and cannot repeat", () => {
  const { call, join } = setup();
  const b = join();
  const event = call("sos").events[0].id;
  assert.throws(() => call("ack", { event }));
  call("ack", { event }, b.token);
  assert.deepEqual(call("state").events[0].seen, ["B"]);
  assert.throws(() => call("ack", { event }, b.token));
});
