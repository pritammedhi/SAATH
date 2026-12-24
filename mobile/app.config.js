const projectId = process.env.EXPO_PUBLIC_PROJECT_ID;
module.exports = {
  name: "Saath",
  slug: "saath",
  version: "1.0.2",
  icon: "./assets/icon.png",
  orientation: "portrait",
  userInterfaceStyle: "light",
  ios: {
    bundleIdentifier: "app.saath.family",
    config: { usesNonExemptEncryption: false },
  },
  android: {
    package: "app.saath.family",
    versionCode: 3,
    adaptiveIcon: {foregroundImage:"./assets/foreground.png", backgroundColor:"#102e36"},
    ...(process.env.GOOGLE_SERVICES_JSON
      ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON }
      : {}),
  },
  extra: { eas: { projectId } },
  plugins: [
    ["expo-build-properties", {android:{enableMinifyInReleaseBuilds:false,enableShrinkResourcesInReleaseBuilds:false}}],
    ["expo-splash-screen", {backgroundColor:"#102e36", image:"./assets/foreground.png",imageWidth:180}],
    [
      "expo-local-authentication",
      { faceIDPermission: "Unlock private family information." },
    ],
    [
      "expo-location",
      {
        isIosBackgroundLocationEnabled: true,
        isAndroidBackgroundLocationEnabled: true,
        isAndroidForegroundServiceEnabled: true,
        locationWhenInUsePermission:
          "Share your position with your family during a session you start.",
        locationAlwaysAndWhenInUsePermission:
          "Continue sharing during timed trips with Saath in the background.",
      },
    ],
    "expo-secure-store",
    "expo-notifications",
    [
      "react-native-maps",
      { androidGoogleMapsApiKey: process.env.ANDROID_MAPS_KEY },
    ],
  ],
};
