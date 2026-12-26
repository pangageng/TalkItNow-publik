#!/bin/bash
# Regresi penuh TalkItNow (semua uji di komputer). Dipakai rilis.sh dan evaluasi mandiri harian.
# Pakai: bash uji/semua.sh   → hasil di /tmp/uji-semua.out, keluar 0 bila semua lulus.
# Butuh: Chrome di /usr/bin/google-chrome dan puppeteer-core di $NODE_PATH (bawaan: /tmp/pt/node_modules).
cd "$(dirname "$0")"
[ -d /tmp/pt/node_modules/puppeteer-core ] || npm i --silent --prefix /tmp/pt puppeteer-core@23 >/dev/null 2>&1
export NODE_PATH=/tmp/pt/node_modules${NODE_PATH:+:$NODE_PATH}
SUITES="audit-teks perbaikan117 perbaikan116 perbaikan115 perbaikan114 audit-pintu perbaikan113 perbaikan112 perbaikan111 perbaikan109 perbaikan108 perbaikan107 perbaikan105 perbaikan104 perbaikan102 perbaikan100 perbaikan99 perbaikan98 perbaikan97 perbaikan96 perbaikan95 perbaikan94 perbaikan93 perbaikan92 perbaikan91 perbaikan90 perbaikan89 perbaikan88 perbaikan87 perbaikan86 perbaikan85 perbaikan84 perbaikan83 perbaikan82 perbaikan81 perbaikan80 perbaikan79 perbaikan78 perbaikan77 perbaikan76 tumpangan-server perbaikan75 perbaikan74 perbaikan73 perbaikan72 dorong tersambung perbaikan70 tautkode jurumobil xversi arab67 perbaikan66 pantaulive tur latihan pantau layanan3 lokasi mobil jaringan support berhadapan perbaikan56 pendamping centang simulasi layanan2 layanan suara beranda percakapan2 modul tahapd tahapc tampilan percakapan v43 impor obrolan semua-menu kartu-geser telepon berkala-gabung pribadi-ubah telepon-grup tata-berkas"
gagal=""; n=0
: > /tmp/uji-semua.out
for t in $SUITES; do
  n=$((n+1)); echo "== $t" >> /tmp/uji-semua.out
  timeout 600 node --experimental-sqlite $t.js > /tmp/out-$t.txt 2>&1; k=$?
  echo "exit $k" >> /tmp/uji-semua.out
  if [ $k -ne 0 ]; then gagal="$gagal $t"; grep -E "GAGAL|⛔|false|Error" /tmp/out-$t.txt | head -8 >> /tmp/uji-semua.out; fi
done
git -C .. checkout -- uji/hasil-v54-audit.json 2>/dev/null
if [ -n "$gagal" ]; then echo "GAGAL:$gagal (dari $n uji)" | tee -a /tmp/uji-semua.out; exit 1; fi
echo "SEMUA LULUS ($n uji)" | tee -a /tmp/uji-semua.out; exit 0
