import Lock from "./Lock";
import { Nav, Reveal } from "./Nav";
import { registerRootComponent } from "expo";
import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  TextInput,
  Alert,
  Share,
  AppState,
  StyleSheet,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import MapView, { Marker, Polyline, Circle } from "react-native-maps";
import * as G from "./gps";
const circleQA = process.env.EXPO_PUBLIC_CIRCLE_QA === "true";
const ink = "#122e34",
  green = "#007666",
  red = "#bd3341",
  white = "#ffffff";
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f2f6f4" },
  wrap: { padding: 18, gap: 14, paddingBottom: 60 },
  title: { fontWeight: "900", color: ink, fontSize: 34, letterSpacing: -1.3 },
  h: { fontWeight: "800", color: ink, fontSize: 19 },
  body: { color: "#486463", fontSize: 15, lineHeight: 22 },
  card: { backgroundColor: white, padding: 17, borderRadius: 22, gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  input: {
    fontSize: 16,
    backgroundColor: "#f2f6f4",
    padding: 15,
    borderRadius: 14,
    color: ink,
  },
  btn: {
    padding: 14,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
    flexGrow: 1,
  },
  pill: { fontSize: 12, fontWeight: "800", letterSpacing: 1.5, color: green },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#d3f4e6",
    alignItems: "center",
    justifyContent: "center",
  },
});
function Btn({ children, onPress, color = green }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        s.btn,
        { backgroundColor: color, opacity: pressed ? 0.72 : 1 },
      ]}
    >
      <Text style={{ fontWeight: "800", color: white, fontSize: 15 }}>
        {children}
      </Text>
    </Pressable>
  );
}
const time = (t) =>
  new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const xy = (p) => ({ latitude: p.lat, longitude: p.lon });
function App() {
  const [auth, A] = useState(),
    [state, S] = useState(),
    [name, N] = useState(""),
    [code, C] = useState(""),
    [zone, Z] = useState("");
  const [mins, M] = useState(60),
    [history, H] = useState(false),
    [bg, B] = useState(false),
    [selected, select] = useState(),
    [error, E] = useState(""),
    [busy, D] = useState(false);
  const map = useRef(),
    lock = useRef(false),
    seq = useRef(0),
    gpsBusy = useRef(false);
  const me = state?.people.find((m) => m.id === state.me),
    active = !!state?.session && me.until > Date.now();
  const points =
    state?.people.filter((m) => m.point && m.until > Date.now()) || [];
  const focus = points.find((m) => m.id === selected);
  const owner = state && state.me === state.people[0].id;
  const call = (a, b) => G.api(a, b, auth);
  async function run(fn) {
    if (lock.current) return;
    lock.current = true;
    D(true);
    seq.current++;
    try {
      await fn();
      E("");
    } catch (e) {
      Alert.alert("Saath", e.message);
    } finally {
      lock.current = false;
      D(false);
    }
  }
  async function forget() {
    seq.current++;
    await G.halt().catch(() => {});
    await G.clearPending();
    await G.save(null);
    A(null);
    S(null);
    E("");
    C("");
    select(null);
  }
  async function sync() {
    if (lock.current || AppState.currentState !== "active") return;
    const n = ++seq.current;
    try {
      const data = (await G.pending())
        ? await G.stop(auth)
        : await call("state");
      if (n !== seq.current) return;
      S(data);
      E("");
      if (!data.session) await G.halt().catch(() => {});
    } catch (e) {
      if (n !== seq.current) return;
      if (["Access revoked", "Circle unavailable"].includes(e.message))
        return forget();
      E(
        (await G.pending())
          ? "Stop pending • Last position may remain visible until reconnect or expiry"
          : "Could not sync • Showing last known data",
      );
    }
  }
  useEffect(() => {
    G.read()
      .then(A)
      .catch((e) => E(e.message));
  }, []);
  useEffect(() => {
    if (!auth) return;
    sync();
    const disconnect = G.subscribe(auth, sync);
    const t = setInterval(sync, 20000);
    const sub = AppState.addEventListener("change", (a) => {
      if (a === "active") sync();
    });
    return () => {
      clearInterval(t);
      sub.remove();
      disconnect();
    };
  }, [auth]);
  const [gpsError, F] = useState("");
  useEffect(() => {
    if (!active) return;
    let live = true;
    const t = setInterval(async () => {
      if (
        AppState.currentState !== "active" ||
        gpsBusy.current ||
        lock.current ||
        Date.now() >= me.until
      )
        return;
      gpsBusy.current = true;
      try {
        await G.refresh(state.session);
        if (live) F("");
      } catch {
        if (live) F("GPS update failed • Check signal and permissions");
      } finally {
        gpsBusy.current = false;
      }
    }, 25000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [state?.session, active]);
  function enter(join) {
    run(async () => {
      const [circle, secret] = code.trim().split(".");
      const data = await G.api(join ? "join" : "create", {
        name,
        circle,
        code: secret,
      });
      const account = { circle: data.circle, token: data.token };
      await G.save(account);
      A(account);
      S(data);
      C("");
    });
  }
  function confirm(title, detail, fn) {
    Alert.alert(title, detail, [
      { text: "Cancel", style: "cancel" },
      { text: "Confirm", onPress: () => run(fn) },
    ]);
  }
  function start() {
    if (circleQA) return Alert.alert("Circle test", "GPS is disabled for this build.");
    confirm(
      "Share for " + mins + " minutes?",
      "Visible to " +
        state.people.map((m) => m.name).join(", ") +
        ". GPS and battery " +
        (bg ? "also in the background" : "while open") +
        ". " +
        (history
          ? "Your route is visible until sharing ends."
          : "Only your last fix is visible."),
      async () => {
        if (await G.pending())
          throw Error("Reconnect to finish stopping your previous trip.");
        await G.permission(bg);
        const data = await call("start", {
          minutes: mins,
          history,
          roster: state.people.map((m) => m.id).join(","),
        });
        S(data);
        F("");
        try {
          await G.track(data, bg);
          S(await call("state"));
        } catch (e) {
          S(await G.stop(auth));
          throw e;
        }
      },
    );
  }
  function fit() {
    if (points.length === 1) zoom(points[0]);
    else if (points.length)
      map.current?.fitToCoordinates(
        points.map((m) => xy(m.point)),
        {
          edgePadding: { top: 55, left: 45, right: 45, bottom: 55 },
          animated: true,
        },
      );
  }
  function zoom(m) {
    select(m.id);
    map.current?.animateToRegion(
      { ...xy(m.point), latitudeDelta: 0.012, longitudeDelta: 0.012 },
      400,
    );
  }
  const [page, setPage] = useState(0);
  const scroll = useRef(null);
  function change(i) {
    scroll.current?.scrollTo({ y: 0, animated: false });
    setPage(i);
  }
  return (
    <SafeAreaView style={s.screen}>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.wrap}
      >
        <View style={s.row}>
          <Text style={[s.title, { flex: 1 }]}>
            Saath<Text style={{ color: green }}>.</Text>
          </Text>
          <Text style={s.pill}>
            {busy
              ? "WORKING…"
              : active
                ? "SHARING"
                : state
                  ? "PRIVATE"
                  : "FAMILY SAFETY"}
          </Text>
        </View>
        {circleQA && <Text style={s.body}>Circle test · Use dummy names only. GPS and push are off. SOS is a test message only.</Text>}
        {!!error && <Text style={{ color: red }}>{error}</Text>}
        {auth === undefined ? (
          <Text>Opening secure storage…</Text>
        ) : !auth ? (
          <View style={{ gap: 18 }}>
            <View
              style={[
                s.card,
                {
                  backgroundColor: ink,
                  padding: 26,
                  minHeight: 210,
                  justifyContent: "flex-end",
                },
              ]}
            >
              <Text style={[s.pill, { color: "#8af4c5" }]}>
                PRIVATE FAMILY CIRCLE
              </Text>
              <Text style={[s.title, { color: white }]}>
                Together, even{"\n"}on the move.
              </Text>
              <Text style={[s.body, { color: "#cee7df" }]}>
                Choose when to share. Stop whenever you want.
              </Text>
            </View>
            <View style={s.card}>
              <Text style={s.h}>Your profile</Text>
              <TextInput
                placeholder="Your name"
                style={s.input}
                value={name}
                onChangeText={N}
                maxLength={30}
              />
              <Btn onPress={() => enter(false)}>Create family circle</Btn>
              <TextInput
                style={s.input}
                placeholder="Invite or recovery key"
                value={code}
                onChangeText={C}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <Btn color={ink} onPress={() => enter(true)}>
                Join with invite
              </Btn>
              <Btn
                color={ink}
                onPress={() =>
                  confirm(
                    "Recover account?",
                    "Use your private recovery key. This signs the previous phone out and resets all trips.",
                    async () => {
                      const [circle, codePart] = code.trim().split(".");
                      const data = await G.api("recover", {
                        circle,
                        code: codePart,
                      });
                      await G.save({ circle, token: data.token });
                      A({ circle, token: data.token });
                      S(data);
                      C("");
                    },
                  )
                }
              >
                Recover with key
              </Btn>
            </View>
          </View>
        ) : !state ? (
          <Btn onPress={sync}>Retry connection</Btn>
        ) : (
          <>
            <Pressable
              onPress={() => change(1)}
              style={[s.card, { backgroundColor: ink }]}
            >
              <Text style={[s.pill, { color: "#adf5d7" }]}>
                {active ? "LOCATION SHARING" : "YOUR PRIVACY"}
              </Text>
              <Text style={[s.h, { color: white }]}>
                {active
                  ? "Sharing until " + time(me.until) + "  ›"
                  : "Location off  ·  Start a trip  ›"}
              </Text>
            </Pressable>
            <View style={s.row}>
              <Btn
                color={red}
                onPress={() =>
                  confirm(
                    "Send family SOS?",
                    "Sends an in-app alert. Push may fail. Call emergency services directly if needed.",
                    async () => {
                      S(await call("sos"));
                      Alert.alert("SOS saved", "Delivery is unconfirmed.");
                    },
                  )
                }
              >
                {circleQA ? "Test SOS" : "SOS"}
              </Btn>
              <Btn onPress={() => run(async () => S(await call("safe")))}>
                I’m safe
              </Btn>
            </View>
            <Reveal key={page}>
              {page === 0 ? (
                <>
                  <View style={s.row}>
                    <Text style={[s.h, { flex: 1 }]}>
                      My circle · {state.people.length}
                    </Text>
                    {owner && (
                      <Btn
                        onPress={() =>
                          run(async () => {
                            const d = await call("invite");
                            await Share.share({ message: d.invite });
                          })
                        }
                      >
                        + Invite
                      </Btn>
                    )}
                  </View>
                  {owner && (
                    <Text style={s.body}>
                      One use • 10 min • Send privately. Membership changes
                      clear trips and alerts for everyone.
                    </Text>
                  )}
                  {!circleQA && points.length ? (
                    <View style={{ borderRadius: 24, overflow: "hidden" }}>
                      <MapView
                        ref={map}
                        style={{ height: 300 }}
                        onMapReady={fit}
                        initialRegion={{
                          ...xy(points[0].point),
                          latitudeDelta: 0.03,
                          longitudeDelta: 0.03,
                        }}
                      >
                        {points.map((m) => (
                          <Marker
                            key={m.id}
                            coordinate={xy(m.point)}
                            title={m.name}
                            description={"Updated " + time(m.point.time)}
                            pinColor={m.id === state.me ? green : red}
                            onPress={() => select(m.id)}
                          />
                        ))}
                        {focus && (
                          <Circle
                            center={xy(focus.point)}
                            radius={Math.min(5000, focus.point.accuracy)}
                            fillColor="#00766622"
                            strokeColor={green}
                          />
                        )}
                        {focus?.route.length > 1 && (
                          <Polyline
                            coordinates={focus.route.map(xy)}
                            strokeColor={green}
                            strokeWidth={5}
                          />
                        )}
                      </MapView>
                      <Pressable
                        style={{
                          position: "absolute",
                          right: 12,
                          top: 12,
                          padding: 12,
                          backgroundColor: white,
                          borderRadius: 14,
                        }}
                        onPress={fit}
                      >
                        <Text>Fit all</Text>
                      </Pressable>
                    </View>
                  ) : (
                    <View style={[s.card, { backgroundColor: ink }]}>
                      <Text style={[s.h, { color: white }]}>
                        No shared positions
                      </Text>
                      <Text style={[s.body, { color: "#caf2df" }]}>
                        The map appears after the first GPS update.
                      </Text>
                    </View>
                  )}
                  {state.events.length > 0 && (
                    <View style={s.card}>
                      <Text style={s.pill}>RECENT ALERTS</Text>
                      {state.events
                        .filter((e, i) => i < 5 || e.kind === "sos")
                        .map((e, i) => (
                          <View key={e.id || i} style={{ gap: 8 }}>
                            <Text
                              style={[
                                s.body,
                                e.kind === "sos" && {
                                  color: red,
                                  fontWeight: "800",
                                },
                              ]}
                            >
                              {new Date(e.time).toLocaleDateString()} ·{" "}
                              {time(e.time)} {e.text}
                            </Text>
                            {e.kind === "sos" && (
                              <>
                                <Text style={s.body}>
                                  {e.seen.length
                                    ? "Seen by " + e.seen.join(", ")
                                    : "Nobody has acknowledged yet"}
                                </Text>
                                {e.sender !== me.id &&
                                  !e.seen.includes(me.name) && (
                                    <Btn
                                      color={red}
                                      onPress={() =>
                                        run(async () =>
                                          S(await call("ack", { event: e.id })),
                                        )
                                      }
                                    >
                                      Acknowledge SOS
                                    </Btn>
                                  )}
                              </>
                            )}
                          </View>
                        ))}
                    </View>
                  )}
                  <View style={s.card}>
                    <Text style={s.pill}>FAMILY • TAP TO LOCATE</Text>
                    {state.people.map((m) => {
                      const p = m.until > Date.now() && m.point;
                      return (
                        <View key={m.id} style={s.row}>
                          <View style={s.avatar}>
                            <Text style={s.h}>{m.name[0]}</Text>
                          </View>
                          <Pressable
                            style={{ flex: 1 }}
                            onPress={() => p && zoom(m)}
                          >
                            <Text style={s.h}>
                              {m.name}
                              {m.id === state.me ? " (you)" : ""}
                            </Text>
                            <Text style={s.body}>
                              {p
                                ? (Date.now() - p.time > 60000
                                    ? "Last seen "
                                    : "Updated ") +
                                  time(p.time) +
                                  " · ±" +
                                  Math.round(p.accuracy) +
                                  " m" +
                                  (p.battery != null
                                    ? " · " + p.battery + "%"
                                    : "")
                                : m.until > Date.now()
                                  ? "Waiting for GPS"
                                  : "Private"}
                            </Text>
                          </Pressable>
                          {owner && m.id !== state.me && (
                            <Pressable
                              onPress={() =>
                                confirm(
                                  "Remove " + m.name + "?",
                                  "All sharing will stop.",
                                  async () =>
                                    S(await call("remove", { target: m.id })),
                                )
                              }
                            >
                              <Text style={{ color: red }}>Remove</Text>
                            </Pressable>
                          )}
                        </View>
                      );
                    })}
                    {focus?.history && (
                      <Text style={s.body}>
                        {focus.name} • {focus.route.length} route points since{" "}
                        {time(focus.route[0]?.time)}
                      </Text>
                    )}
                  </View>
                </>
              ) : page === 1 ? (
                <>
                  <View style={s.card}>
                    <Text style={s.h}>
                      {active
                        ? "Sharing until " + time(me.until)
                        : "Start a trip"}
                    </Text>
                    {active ? (
                      <>
                        {!!gpsError && (
                          <Text style={{ color: red }}>{gpsError}</Text>
                        )}
                        <Btn
                          color={red}
                          onPress={() =>
                            run(async () => {
                              try {
                                S(await G.stop(auth));
                              } catch {
                                S({ ...state, session: null });
                                throw Error(
                                  "Local updates paused. Reconnect and retry stop to erase shared data.",
                                );
                              }
                            })
                          }
                        >
                          Stop & erase trip
                        </Btn>
                      </>
                    ) : (
                      <>
                        <View style={s.row}>
                          {[15, 60, 480].map((n) => (
                            <Btn
                              key={n}
                              color={mins === n ? green : ink}
                              onPress={() => M(n)}
                            >
                              {n === 15 ? "15 min" : n / 60 + " hr"}
                            </Btn>
                          ))}
                        </View>
                        <Btn
                          color={history ? green : ink}
                          onPress={() => H(!history)}
                        >
                          Route history · {history ? "On" : "Off"}
                        </Btn>
                        <Btn color={bg ? green : ink} onPress={() => B(!bg)}>
                          Background GPS · {bg ? "On" : "Off"}
                        </Btn>
                        <Text style={s.body}>
                          Background mode needs Always access. Battery saver and
                          force quit can interrupt updates. Last position
                          remains visible until expiry or successful stop.
                        </Text>
                        <Btn onPress={start}>{circleQA ? "GPS unavailable in test" : "Share my location"}</Btn>
                      </>
                    )}
                  </View>
                </>
              ) : (
                <>
                  <View style={s.card}>
                    <Text style={s.h}>Arrival alerts</Text>
                    <Text style={s.body}>
                      Save your current shared position. After going beyond 250
                      m, returning within 150 m alerts your circle during
                      sharing.
                    </Text>
                    {me.point &&
                      Date.now() - me.point.time < 60000 &&
                      me.point.accuracy < 80 && (
                        <>
                          <TextInput
                            placeholder="Place name"
                            style={s.input}
                            value={zone}
                            onChangeText={Z}
                          />
                          <Btn
                            onPress={() =>
                              run(async () =>
                                S(
                                  await call("zone", {
                                    ...me.point,
                                    name: zone,
                                  }),
                                ),
                              )
                            }
                          >
                            Save here
                          </Btn>
                        </>
                      )}
                    {state.zone && (
                      <Btn
                        color={ink}
                        onPress={() =>
                          run(async () => S(await call("clearZone")))
                        }
                      >
                        Delete {state.zone}
                      </Btn>
                    )}
                  </View>
                  <Btn
                    color={ink}
                    onPress={() =>
                      run(async () => {
                        if (circleQA) return Alert.alert("Push disabled for this test");
                        S(await G.alerts(auth));
                        Alert.alert("Device registered");
                      })
                    }
                  >
                    Enable family notifications
                  </Btn>
                  <Btn
                    onPress={() =>
                      confirm(
                        "Replace recovery key?",
                        "Anyone with this one-time key can access your account. Keep it in a password manager.",
                        async () => {
                          const d = await call("backup");
                          Alert.alert("Save privately", d.recovery);
                        },
                      )
                    }
                  >
                    Create recovery key
                  </Btn>
                  <Btn
                    color={red}
                    onPress={() =>
                      confirm(
                        "Leave this circle?",
                        "Your profile will be deleted. Ownership passes to the next member.",
                        async () => {
                          await call("leave");
                          await forget();
                        },
                      )
                    }
                  >
                    Leave circle
                  </Btn>
                </>
              )}
            </Reveal>
          </>
        )}
      </ScrollView>
      {state && <Nav page={page} change={change} active={active} />}
    </SafeAreaView>
  );
}
function Root() {
  return (
    <SafeAreaProvider>
      <Lock>
        <App />
      </Lock>
    </SafeAreaProvider>
  );
}
registerRootComponent(Root);
