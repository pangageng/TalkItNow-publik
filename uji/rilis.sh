#!/bin/bash
# Kunci rilis TalkItNow: versi baru hanya boleh masuk cabang utama (= langsung tayang di situs & dirakit jadi APK)
# bila (1) semua uji di komputer lulus dan (2) uji Android sungguhan di cabang uji-vNNN lulus.
# Pakai (dari folder repo, setelah semua perubahan di-commit): bash uji/rilis.sh
set -e
cd "$(dirname "$0")/.."
# Gudang resmi sejak 25 Des 2026: pangageng/TalkItNow-publik (publik). Gudang lama pangageng/Talkitnow hanya arsip tertutup.
# Lingkungan sesi bisa mengembalikan alamat origin ke gudang lama, jadi alamatnya ditegaskan sebelum setiap kirim/ambil.
GUDANG="https://github.com/pangageng/TalkItNow-publik.git"; export GH_REPO=pangageng/TalkItNow-publik
asal(){ git remote set-url origin "$GUDANG"; }; asal
git checkout -- uji/hasil-v54-audit.json 2>/dev/null || true
if [ -n "$(git status --porcelain)" ]; then echo "⛔ Masih ada perubahan yang belum di-commit."; git status --short; exit 1; fi
V=$(grep -o 'APP_VER = "[0-9]*"' app/src/main/assets/www/index.html | grep -o '[0-9]*')
grep -q "\"v\":$V," app/src/main/assets/www/riwayat.json || { echo "⛔ riwayat.json belum memuat versi $V."; exit 1; }
echo "1/3 Regresi di komputer…"; bash uji/semua.sh || { echo "⛔ Ada uji gagal — rilis dibatalkan. Lihat /tmp/uji-semua.out"; exit 1; }
SHA=$(git rev-parse HEAD); B="uji-v$V"
echo "2/3 Uji Android sungguhan di cabang $B…"; asal; git push -q -f origin HEAD:refs/heads/$B
sleep 20; ID=""
for i in $(seq 1 30); do ID=$(gh run list -b "$B" -w "Uji Android sungguhan" --json databaseId,headSha -q ".[] | select(.headSha==\"$SHA\") | .databaseId" | head -1); [ -n "$ID" ] && break; sleep 10; done
[ -n "$ID" ] || { echo "⛔ Uji Android tidak ditemukan."; exit 1; }
OK=0
for coba in 1 2; do
  if timeout 2400 gh run watch "$ID" --exit-status >/dev/null 2>&1; then OK=1; break; fi
  [ $coba = 2 ] && break
  echo "   uji Android belum lulus (emulator kadang macet) — diulang sekali"; gh run cancel "$ID" >/dev/null 2>&1 || true; sleep 20; gh run rerun "$ID" >/dev/null; sleep 30
done
[ $OK = 1 ] || { echo "⛔ Uji Android gagal — rilis dibatalkan."; gh run view "$ID" --log-failed | grep -E "❌|GAGAL" | head; exit 1; }
echo "3/3 Rilis ke cabang utama…"; asal; git fetch -q origin; git rebase -q origin/main; git push -q origin HEAD:main
sleep 150; L=$(curl -s "https://talkitnow.pangageng.workers.dev/?z=$RANDOM" | grep -o 'APP_VER = "[0-9]*"' | grep -o '[0-9]*')
[ "$L" = "$V" ] && echo "✅ Versi $V tayang." || echo "⚠️ Situs masih versi $L — periksa lagi beberapa menit lagi."
