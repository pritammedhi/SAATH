import React, { useRef, useEffect } from "react";
import {
  View,
  Text,
  Animated,
  AccessibilityInfo,
  Pressable,
} from "react-native";
export function Reveal({ children }) {
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (mounted && !reduced) {
        v.setValue(0);
        Animated.timing(v, {
          toValue: 1,
          duration: 240,
          useNativeDriver: true,
        }).start();
      }
    });
    return () => {
      mounted = false;
      v.stopAnimation();
    };
  }, []);
  return (
    <Animated.View
      style={{
        gap: 14,
        opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }),
        transform: [
          {
            translateY: v.interpolate({
              inputRange: [0, 1],
              outputRange: [10, 0],
            }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}
export function Nav({ page, change, active }) {
  return (
    <View
      style={{
        flexDirection: "row",
        padding: 6,
        margin: 12,
        backgroundColor: "#102e36",
        borderRadius: 24,
      }}
    >
      {["Circle", "Trip", "Settings"].map((title, i) => (
        <Pressable
          key={title}
          accessibilityRole="tab"
          accessibilityState={{ selected: i === page }}
          onPress={() => change(i)}
          style={{
            flex: 1,
            paddingVertical: 16,
            alignItems: "center",
            backgroundColor: i === page ? "#adf5d7" : "transparent",
            borderRadius: 18,
          }}
        >
          <Text
            style={{
              fontSize: 15,
              fontWeight: "800",
              color: i === page ? "#102e36" : "#e9f3f1",
            }}
          >
            {title}
            {active && i === 1 ? " •" : ""}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
