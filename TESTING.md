# Saath release protocol

**Release held.** Local automated tests cover the backend and two simulated WebSocket clients. Mobile exports check packaging. Neither proves physical GPS, notification delivery or emergency reliability.

## 1. Establish a candidate

Record the commit, build IDs, staging API revision, database version and OS versions. Use isolated staging accounts, synthetic names and a test circle. Obtain consent from every participant. Arrange a separate contact method. Tell everyone before a test SOS. Never call emergency services during a drill. Do not upload GPS coordinates, tokens, recovery keys, screenshots of maps or identifiable logs to public GitHub.

## 2. Repeatable checks

From the project root use Node 24. Run npm ci --prefix api, node --test api/*.test.mjs and npm ci --prefix mobile. In mobile run npx expo export -p android and npx expo export -p ios --output-dir dist-ios. Review dependency advisories and changes to permissions. Confirm native builds install and launch on clean devices and after an upgrade. Record failures even if a retry works.

## 3. Physical device matrix

Run each applicable test with Android sending to iPhone, then swap roles. Cover current and oldest supported OS versions, at least one battery-restrictive Android model, Wi-Fi, cellular and offline states. Use a safe walking route with an observer. Keep devices stationary for lock-screen and network tests.

| ID | Procedure | Required observation |
|---|---|---|
| A1 | Cancel unlock, reopen from recents, lock and unlock again | No private content before unlock or in task previews |
| A2 | Reuse an invite, recover once, retry the key and old phone | Reuse rejected and old access revoked |
| P1 | Deny GPS, then allow foreground only | No unexpected uploads or background trip |
| P2 | Start with history off, then on. Stop, expire and change membership separately | History appears only with consent and is inaccessible after each reset |
| P3 | Stop offline, reconnect, then restart | Pending stop visible, no resumed uploads, server clears trip |
| P4 | Remove a member while their socket is connected | Access ends, stale map clears on sync, no new notifications |
| G1 | Walk across the 250 m and 150 m boundaries twice | One arrival per valid return, no duplicate from jitter |
| G2 | Test approximate GPS, signal loss, force quit, reboot and clock skew | Stale positions labelled accurately, no false live status |
| N1 | Send planned SOS with receiver foreground, locked and backgrounded | Record send, receipt and human acknowledgement times separately |
| N2 | Disable notifications, disconnect and restore network | No false delivery or acknowledgement. Verify feed after reconnect |
| N3 | Repeat SOS within 30 seconds and at the boundary | Cooldown is visible and a new send works at 30 seconds |
| B1 | Compare one hour idle against one hour sharing on the same route and settings | Record battery percentage change, update gaps and thermal warnings |
| U1 | Increase text size, use screen reader and reduced motion | Stop, SOS and privacy controls remain accessible |
| D1 | Restore a staging backup and replay a previously revoked session | Old access stays revoked. Remove test records and confirm cleanup |

## 4. Decision and retest

Keep one private row per case and direction using QA-run.csv. Use PENDING, PASS, FAIL or BLOCKED. Attach sanitized evidence privately. For failures record steps, expected and observed behavior, severity, owner and fix commit. Retest the original case and related flows on both platforms. Agree on measurable latency and battery limits before the field run. Keep release on hold for missing evidence, unresolved critical or high defects, privacy leaks, silent SOS failures, failed builds or untested rollback. Require independent security review and recorded release approval before public distribution.
