import React, { useState, useEffect } from "react";
import { AppState, View, Text, Pressable } from "react-native";
import * as Local from "expo-local-authentication";
export default function Lock({ children }) {
  const [open, set] = useState(false),
    [message, M] = useState("Unlock with your device PIN or biometrics.");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "background") set(false);
    });
    return () => sub.remove();
  }, []);
  async function unlock() {
    try {
      const ok = await Local.authenticateAsync({
        promptMessage: "Unlock Saath",
        biometricsSecurityLevel: "strong",
      });
      if (ok.success) set(true);
      else M("Unlock failed. Check device security settings and try again.");
    } catch {
      M("Set up a screen lock on your phone first.");
    }
  }
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1, display: open ? "flex" : "none" }}>
        {children}
      </View>
      {open ? null : (
        <View
          style={{
            flex: 1,
            backgroundColor: "#102e36",
            padding: 32,
            justifyContent: "center",
            gap: 24,
          }}
        >
          <Text style={{ color: "#adf5d7", fontSize: 42, fontWeight: "900" }}>
            Saath.
          </Text>
          <Text style={{ color: "white", fontSize: 17 }}>{message}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={unlock}
            style={{
              padding: 18,
              backgroundColor: "#adf5d7",
              borderRadius: 18,
            }}
          >
            <Text style={{ textAlign: "center", fontWeight: "800" }}>
              Unlock
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}
