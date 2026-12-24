#!/usr/bin/env bash
set -eu
adb install Saath-Launch.apk
adb logcat -c
trap 'adb logcat -d -s AndroidRuntime:E ReactNativeJS:E ReactNative:E | tail -120' EXIT
adb shell am start -W -S -n app.saath.family/.MainActivity
sleep 10
adb shell pidof app.saath.family
adb shell uiautomator dump /sdcard/window.xml
adb shell cat /sdcard/window.xml | grep -F 'text="Unlock"'
