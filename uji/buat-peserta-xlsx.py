# Membuat berkas uji /tmp/uji-peserta.xlsx (dipakai uji/impor.js) dari template peserta TalkItNow.
# Isi: 1 baris contoh, 3 baris siap, 1 baris salah (nomor tanpa +kode negara).
import os, sys, openpyxl
akar = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
wb = openpyxl.load_workbook(os.path.join(akar, "app/src/main/assets/www/unduh/Template-Peserta-TalkItNow.xlsx"))
ws = wb["Peserta"]
baris = [
  # nama, HP, golongan darah, kontak darurat, hotel/kamar, kelompok, peran, paspor
  ("Budi Santoso", "+6281111111", "O", "Siti Aminah", "Hilton / 1205", "Bus 1 > Keluarga Budi", "Ketua", "C1234567"),
  ("Ani Lestari", "+6282222222", "A", "", "", "Bus 1 > Keluarga Budi", "Anggota", ""),
  ("Citra Dewi", "+6283333333", "B", "", "", "Bus 1", "Anggota", ""),
  ("Dodi Salah", "0812-555", "", "", "", "Bus 1", "Anggota", ""),
]
for i, (n, ph, gd, em, st, kl, pr, ps) in enumerate(baris):
  r = 5 + i
  ws.cell(r, 2, n); ws.cell(r, 4, ph); ws.cell(r, 9, ps or None); ws.cell(r, 11, gd or None)
  ws.cell(r, 13, em or None); ws.cell(r, 16, st or None); ws.cell(r, 17, kl); ws.cell(r, 18, pr)
wb.save(sys.argv[1] if len(sys.argv) > 1 else "/tmp/uji-peserta.xlsx")
