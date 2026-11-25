package id.talkitnow.app;

import android.content.Context;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

/**
 * Jalur suara (v59, usulan 8):
 * - mikrofon headset Bluetooth dipakai pengenal suara bila tersambung (bawaan: nyala) — suara lebih jelas;
 * - pilihan "kalimat saya lewat speaker HP": terjemahan untuk lawan bicara tetap keluar dari pengeras HP walau headset terpasang.
 * Tidak dipakai saat ada panggilan (mode komunikasi sudah aktif).
 */
final class Rute {
    static boolean micUsed = false, spkUsed = false;

    static AudioManager am(Context c) { return (AudioManager) c.getSystemService(Context.AUDIO_SERVICE); }
    static boolean pref(Context c, String k, boolean def) { return Siaga.sp(c).getBoolean(k, def); }
    static boolean inCall(AudioManager a) { int m = a.getMode(); return (m == AudioManager.MODE_IN_CALL || m == AudioManager.MODE_IN_COMMUNICATION) && !micUsed && !spkUsed; }

    static boolean has(AudioManager a, int flag, int... types) {
        try { for (AudioDeviceInfo d : a.getDevices(flag)) for (int t : types) if (d.getType() == t) return true; } catch (Exception e) { }
        return false;
    }
    static boolean btMic(AudioManager a) {
        return Build.VERSION.SDK_INT >= 31 ? has(a, AudioManager.GET_DEVICES_INPUTS, AudioDeviceInfo.TYPE_BLUETOOTH_SCO, AudioDeviceInfo.TYPE_BLE_HEADSET)
                                           : has(a, AudioManager.GET_DEVICES_INPUTS, AudioDeviceInfo.TYPE_BLUETOOTH_SCO);
    }
    static boolean anyHeadset(AudioManager a) {
        return has(a, AudioManager.GET_DEVICES_OUTPUTS, AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, AudioDeviceInfo.TYPE_BLUETOOTH_SCO, AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_WIRED_HEADPHONES, AudioDeviceInfo.TYPE_USB_HEADSET)
            || (Build.VERSION.SDK_INT >= 31 && has(a, AudioManager.GET_DEVICES_OUTPUTS, AudioDeviceInfo.TYPE_BLE_HEADSET));
    }
    static AudioDeviceInfo comm(AudioManager a, int... types) {
        if (Build.VERSION.SDK_INT < 31) return null;
        try { for (AudioDeviceInfo d : a.getAvailableCommunicationDevices()) for (int t : types) if (d.getType() == t) return d; } catch (Exception e) { }
        return null;
    }

    /** sambungkan mikrofon headset Bluetooth, lalu jalankan "then" (pengenal suara) */
    static void micOn(Context c, Runnable then) {
        AudioManager a = am(c);
        if (!pref(c, "hsMic", true) || inCall(a) || !btMic(a)) { then.run(); return; }
        try {
            if (Build.VERSION.SDK_INT >= 31) {
                AudioDeviceInfo d = comm(a, AudioDeviceInfo.TYPE_BLUETOOTH_SCO, AudioDeviceInfo.TYPE_BLE_HEADSET);
                if (d == null) { then.run(); return; }
                a.setMode(AudioManager.MODE_IN_COMMUNICATION);
                a.setCommunicationDevice(d);
            } else {
                a.setMode(AudioManager.MODE_IN_COMMUNICATION);
                a.startBluetoothSco(); a.setBluetoothScoOn(true);
            }
            micUsed = true;
            new Handler(Looper.getMainLooper()).postDelayed(then, Build.VERSION.SDK_INT >= 31 ? 600 : 1200);
        } catch (Exception e) { micOff(c); then.run(); }
    }
    static void micOff(Context c) {
        if (!micUsed) return; micUsed = false;
        AudioManager a = am(c);
        try {
            if (Build.VERSION.SDK_INT >= 31) a.clearCommunicationDevice(); else { a.setBluetoothScoOn(false); a.stopBluetoothSco(); }
            if (!spkUsed) a.setMode(AudioManager.MODE_NORMAL);
        } catch (Exception e) { }
    }

    /** arahkan suara ke pengeras HP (bila pilihan menyala & headset terpasang); true bila dialihkan */
    static boolean spkOn(Context c) {
        AudioManager a = am(c);
        if (!pref(c, "spkOut", false) || inCall(a) || !anyHeadset(a)) return false;
        try {
            if (Build.VERSION.SDK_INT >= 31) {
                AudioDeviceInfo d = comm(a, AudioDeviceInfo.TYPE_BUILTIN_SPEAKER);
                if (d == null) return false;
                a.setMode(AudioManager.MODE_IN_COMMUNICATION);
                a.setCommunicationDevice(d);
            } else { a.setMode(AudioManager.MODE_IN_COMMUNICATION); a.setSpeakerphoneOn(true); }
            spkUsed = true; return true;
        } catch (Exception e) { spkOff(c); return false; }
    }
    static void spkOff(Context c) {
        if (!spkUsed) return; spkUsed = false;
        AudioManager a = am(c);
        try {
            if (Build.VERSION.SDK_INT >= 31) a.clearCommunicationDevice(); else a.setSpeakerphoneOn(false);
            if (!micUsed) a.setMode(AudioManager.MODE_NORMAL);
        } catch (Exception e) { }
    }
}
