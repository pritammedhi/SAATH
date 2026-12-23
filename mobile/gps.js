import * as Store from "expo-secure-store";
import * as Task from "expo-task-manager";
import * as GPS from "expo-location";
import * as Battery from "expo-battery";
import * as N from "expo-notifications";
import { Platform } from "react-native";

const task = "saath-trip",
  url = process.env.EXPO_PUBLIC_API_URL;
export const read = async () =>
  JSON.parse((await Store.getItemAsync("family")) || "null");
export const save = (data) =>
  Store.setItemAsync("family", JSON.stringify(data));
export async function api(action, body = {}, account) {
  if (!url?.startsWith("https://"))
    throw Error("Configure the HTTPS API first.");
  const auth = account || {};
  const control = new AbortController();
  const timer = setTimeout(() => control.abort(), 12000);
  let res;
  try {
    res = await fetch(url + "/api", {
      method: "POST",
      signal: control.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + (auth.token || ""),
      },
      body: JSON.stringify({
        ...body,
        circle: auth.circle || body.circle,
        action,
      }),
    });
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "Server unavailable");
  return data;
}
export async function halt() {
  await Store.deleteItemAsync("trip");
  if (await GPS.hasStartedLocationUpdatesAsync(task))
    await GPS.stopLocationUpdatesAsync(task);
}
async function upload(loc, session) {
  if (!loc || !session || (await pending())) return;
  const { latitude: lat, longitude: lon, accuracy } = loc.coords;
  const battery = await Battery.getBatteryLevelAsync().catch(() => -1);
  return api(
    "point",
    {
      lat,
      lon,
      accuracy: accuracy ?? 9999,
      time: Math.round(loc.timestamp),
      battery: Math.round(battery * 100),
      session,
    },
    await read(),
  );
}
Task.defineTask(task, async ({ data, error }) => {
  const trip = JSON.parse((await Store.getItemAsync("trip")) || "null");
  if (!trip || trip.until <= Date.now()) return halt();
  if (!error)
    try {
      await upload(data.locations.at(-1), trip.session);
    } catch (e) {
      if (
        ["Sharing ended", "Access revoked", "Circle unavailable"].includes(
          e.message,
        )
      )
        await halt();
    }
});
export async function permission(background) {
  if (
    !(await GPS.requestForegroundPermissionsAsync()).granted ||
    !(await GPS.hasServicesEnabledAsync())
  )
    throw Error("Enable location access and GPS in Settings.");
  if (background && !(await GPS.requestBackgroundPermissionsAsync()).granted)
    throw Error("Allow background location or use foreground sharing.");
}
export async function track(state, background) {
  const session = state.session,
    until = state.people.find((m) => m.id === state.me).until;
  const low = await Battery.getBatteryLevelAsync().catch(() => -1);
  const eco = low >= 0 && low < 0.2;
  const opts = {
    accuracy: eco ? GPS.Accuracy.Balanced : GPS.Accuracy.High,
    distanceInterval: eco ? 75 : 25,
    timeInterval: eco ? 60000 : 20000,
  };
  if (background) {
    await Store.setItemAsync("trip", JSON.stringify({ session, until }));
    await GPS.startLocationUpdatesAsync(task, {
      ...opts,
      showsBackgroundLocationIndicator: true,
      pausesUpdatesAutomatically: false,
      foregroundService: {
        notificationTitle: "Saath • Sharing location",
        notificationBody: "Open Saath to stop this trip.",
      },
    });
  }
  await upload(await GPS.getCurrentPositionAsync(opts), session);
}
export async function refresh(session) {
  const trip = JSON.parse((await Store.getItemAsync("trip")) || "null");
  if (
    trip?.session === session &&
    (await GPS.hasStartedLocationUpdatesAsync(task))
  ) {
    const recent = await GPS.getLastKnownPositionAsync({ maxAge: 45000 });
    if (recent) return upload(recent, session);
  }
  const level = await Battery.getBatteryLevelAsync().catch(() => -1);
  await upload(
    await GPS.getCurrentPositionAsync({
      accuracy:
        level >= 0 && level < 0.2 ? GPS.Accuracy.Balanced : GPS.Accuracy.High,
    }),
    session,
  );
}
N.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});
export async function alerts(account) {
  const projectId = process.env.EXPO_PUBLIC_PROJECT_ID;
  if (!projectId) throw Error("Set up the EAS project first.");
  if (Platform.OS === "android")
    await N.setNotificationChannelAsync("family", {
      name: "Family alerts",
      importance: N.AndroidImportance.MAX,
    });
  if (!(await N.requestPermissionsAsync()).granted)
    throw Error("Notifications are disabled.");
  return api(
    "push",
    { push: (await N.getExpoPushTokenAsync({ projectId })).data },
    account,
  );
}

export const pending = () => Store.getItemAsync("pendingStop");
export const clearPending = () => Store.deleteItemAsync("pendingStop");
export async function stop(auth) {
  await Store.setItemAsync("pendingStop", "yes");
  await halt().catch(() => {});
  const data = await api("stop", {}, auth);
  await clearPending();
  return data;
}
export function subscribe(auth, sync) {
  if (!url?.startsWith("https://")) return () => {};
  let socket,
    timer,
    closed = false;
  function connect() {
    if (closed) return;
    socket = new WebSocket(url.replace(/^https:/, "wss:") + "/live");
    socket.onopen = () => socket.send(JSON.stringify(auth));
    socket.onmessage = () => sync();
    socket.onclose = () => {
      if (!closed) timer = setTimeout(connect, 5000);
    };
  }
  connect();
  return () => {
    closed = true;
    clearTimeout(timer);
    socket?.close();
  };
}
