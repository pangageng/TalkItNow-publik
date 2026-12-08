#!/bin/bash
# Uji di emulator Android: pasang APK, jalankan, sambungkan ke WebView aplikasi, jalankan skenario.
set -u
cd "$(dirname "$0")"; mkdir -p hasil
APK=$(ls ../../app/build/outputs/apk/debug/*x86_64*.apk | head -1); echo "APK: $APK"
adb wait-for-device; adb shell settings put global window_animation_scale 0
adb install -r -g "$APK" || exit 1
adb shell appops set id.talkitnow.app RUN_ANY_IN_BACKGROUND allow
adb shell dumpsys deviceidle whitelist +id.talkitnow.app
adb emu geo fix -25.4567 -40.1234          # tengah Samudra Atlantik: tidak mengganggu pengguna sungguhan
adb logcat -c
adb shell am start -n id.talkitnow.app/.MainActivity; sleep 12
PID=$(adb shell pidof id.talkitnow.app | tr -d '\r'); echo "PID $PID"
adb forward tcp:9222 localabstract:webview_devtools_remote_$PID
node uji.mjs; RC=$?
adb logcat -d > hasil/logcat.txt
grep -B1 -A 14 "AndroidRuntime: Process: id.talkitnow.app" hasil/logcat.txt > hasil/crash.txt || true   # hanya crash aplikasi kita (bukan aplikasi bawaan emulator)
adb shell dumpsys notification --noredact > hasil/notif.txt
adb shell dumpsys activity services id.talkitnow.app > hasil/layanan.txt
if [ -s hasil/crash.txt ]; then echo "APLIKASI CRASH:"; cat hasil/crash.txt; RC=1; fi
exit $RC
