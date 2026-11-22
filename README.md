# TalkItNow

Panduan bahasa darurat untuk orang yang tersesat di negeri asing.

- `app/src/main/assets/www/` — aplikasi web (sama dengan versi situs https://talkitnow.pangageng.workers.dev)
- `app/src/main/java/` — pembungkus Android + obrolan rombongan tanpa internet (Bluetooth/Wi-Fi, Google Nearby Connections)
- Setiap kali kode diunggah, GitHub merakit APK uji sendiri (tab **Actions**) dan menaruhnya di **Releases**.

`app/uji.keystore` hanya untuk APK uji. Sebelum terbit di Play Store dibuat kunci baru yang dirahasiakan.

Situs terbit otomatis lewat Cloudflare setiap kali ada pembaruan di cabang `main`.
