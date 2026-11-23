# Uji di Chrome sungguhan (meniru 2 HP dengan sentuhan jari)

    npm install puppeteer-core
    node uji/obrolan.js      # ketik & kirim, ketuk/tahan mikrofon, geser batal, menu ＋, pesan masuk saat mengetik
    node uji/semua-menu.js   # semua menu terbuka tanpa galat
    node uji/kartu-geser.js  # semua kartu kalimat berupa kartu geser, geser jari, tombol ‹ ›, mode daftar
    node uji/telepon.js      # telepon sungguhan antar 2 HP: Memanggil → Berdering (+nada tunggu) → bicara → Panggilan berakhir; ditolak (nada sibuk); tidak terjangkau
    node uji/berkala-gabung.js  # bagikan grup (tautan, kode, ID pribadi), kirim berkala dari ＋, pantauan ketua, siaga terpisah sampai «Saya aman»
    node uji/pribadi-ubah.js    # profil anggota, obrolan pribadi terkunci, ubah & hapus pesan, sinkron nama, tanda ⏱️ otomatis
    node uji/telepon-grup.js    # telepon grup, tambah orang di tengah telepon, tautan gabung untuk orang luar grup, tarik kembali foto, pengaturan tertata
    node uji/tata-berkas.js     # tata letak ala WhatsApp (bilah atas, ⋮, Profil grup, sematan, cari pesan), ＋ lampiran & status, kirim dokumen & video (awan dan langsung)

Jalankan sebelum setiap terbitan. Semua baris harus `true` / `ok`.
