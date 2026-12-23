# Saath • Project 8

Development source for a private Android and iOS family circle. No hosted service or signed app is included. Use synthetic locations during evaluation. Do not rely on this prototype for emergencies.

## Run the API

Use Node 24.22 or newer. From this directory run

    npm ci --prefix api
    node --test api/server.test.mjs
    node api/server.mjs

Run as an unprivileged account with a private, persistent working directory and umask 077. The default single-process SQLite API listens on 127.0.0.1 port 8787. Put an HTTPS reverse proxy on the same host. A minimal Caddyfile with your own DNS name is

    family.example.org {
        reverse_proxy 127.0.0.1:8787
    }

Before public access add per-client rate limits at the proxy, restrict creation to trusted testers, enforce request size limits, disable sensitive logs, encrypt storage and secure backups. The sample service has a shared loopback request cap and open circle creation. It holds circles in memory and uses plaintext SQLite storage. It has no end-to-end encryption, remote device recovery or production security audit.

## Live sync and device access

Set DATABASE_URL on the server only for an external PostgreSQL database with a trusted TLS certificate and a dedicated private schema. Use a direct connection string without sslmode query overrides. The server creates saath_circles. Run one API process and proxy both /api and WebSocket upgrades to /live. Socket messages request an authenticated refresh without carrying GPS data. PGlite tests exercise PostgreSQL locally. A managed instance has not been provisioned.

Device authentication gates the UI. Require a configured device passcode or biometrics. SecureStore holds the API token independently so background trips can continue. The device lock does not protect against a compromised device. Anyone with the recovery key can take over the profile. Test only with consenting participants. An SOS acknowledgement indicates that another member tapped the button. Push notification delivery is unverified.

The Native QA workflow targets an ARM64 Android test APK signed with development credentials and an iOS simulator app. Its default configuration has no hosted API, map key or push credentials. These artifacts are for build checks only. A physical iPhone needs a separately provisioned build. No successful native run has been verified.

## Build for phones

1. In mobile run npm ci. Choose unique Android and iOS IDs in app.config.js. Register matching identifiers with Google Firebase and Apple Developer. Initialize an Expo project using npx eas-cli@latest login and npx eas-cli@latest init. For dynamic config supply the generated project UUID through EXPO_PUBLIC_PROJECT_ID and verify extra.eas.projectId with npx expo config --type public.
2. Set these variables locally and in the EAS preview build environment. EXPO_PUBLIC_API_URL is the HTTPS origin without a trailing slash or /api. EXPO_PUBLIC_PROJECT_ID is the project UUID. ANDROID_MAPS_KEY is a Maps SDK for Android key restricted to your package and signing certificate SHA-1. GOOGLE_SERVICES_JSON is a file variable containing the Firebase Android client configuration. Keep server credentials out of the app. iOS uses Apple Maps.
3. Configure FCM v1 and Apple push credentials through EAS credentials. Register test iPhones with npx eas-cli@latest device:create. Run npx eas-cli@latest build --platform all --profile preview and complete signing. Install the internal builds on registered devices. Expo Go cannot validate this workflow.
4. Reproduce the JS checks with npx expo export --platform android and npx expo export --platform ios --output-dir dist-ios. Native prebuild generated both platform projects in a temporary folder. The Android light-mode setting raised an optional expo-system-ui warning. Native compilation, signing and physical phone behavior remain unverified.

## Two-phone acceptance checks

- Create on phone A. Send its one-time invitation privately to B. Verify expiry at ten minutes, replay rejection and the correct identities. Anyone holding an unused invite can join. Verify the roster before sharing. Membership changes erase shared trips and events. The first member owns the circle. Leaving transfers ownership to the next member.
- Deny GPS first. Verify no position appears. Allow GPS and try 15 minutes with route history off. Verify the other phone sees only one position with time, accuracy and battery when available. Repeat with history on, select the person and verify the route. Repeat with roles reversed.
- Foreground fixes are requested every 25 seconds and the map receives WebSocket refresh signals with a 20 second polling fallback. Background trips require separate permission. Test screen lock, low power, force quit, loss of signal and app restart. OS scheduling may delay or suspend updates. Check for stale timestamps. Background services may remain visible until the next callback after expiry.
- Stop online and verify removal on the other phone after sync. Stop offline and reopen online to verify the pending stop is retried. Until the server receives it, the last position can remain accessible through session expiry. Offline clients can retain stale data. Route storage is capped at 500 fixes per trip. Sessions last up to eight hours. Expiry is enforced on reads with minute-based cleanup while running. Deletion is logical and cannot retract prior copies.
- Save a place during a fresh accurate fix. Move beyond 250 m and return inside 150 m with sharing active. Verify a single arrival event. The saved center persists privately until deleted or membership ends. Events including place names last up to 24 hours, capped at 40. Stopping a trip does not erase events.
- Enable notifications on both phones. Coordinate a test SOS and safe check-in. Verify the feed and actual push delivery with phones locked. Push is best effort without receipt tracking, escalation or emergency dispatch. Call local emergency services directly in danger.
- Remove B. Confirm revoked access and expired invitations. Test lost-device handling before wider use. Device tokens are stored via SecureStore. Before losing a device, create a single-use recovery key in Settings. To restore, use the key in the invite field on another unlocked phone and choose Recover with key. This rotates the device token and resets trips. Save a fresh key afterwards. No email reset is provided. Complete privacy, consent, abuse prevention, store disclosure and background location reviews before release.

See the [release protocol](TESTING.md) and [private run template](QA-run.csv). Keep completed records outside the public repo.
