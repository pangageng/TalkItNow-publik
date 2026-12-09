// Uji v104: tidak ada kunci teks yang dipakai dua fitur berbeda (kunci yang sama ditimpa blok lain → label salah di layar).
// Kunci di DAFTAR_BOLEH hanya perbaikan kata untuk arti yang sama.
const fs = require("fs"), path = require("path");
const s = fs.readFileSync(path.join(__dirname, "..", "app/src/main/assets/www/index.html"), "utf8");
const DAFTAR_BOLEH = new Set(["ctIdPh", "ctSave", "hubSt", "jPeers", "jfCamD", "jfS3", "mmDelAll", "monDid", "pkD", "pkT", "prE_none", "prStuckN", "rdMap", "stHosp", "stWith", "svAll", "trMt", "wLoc", "acRecTip", "dirs"]);
let bad = [];
for (const lang of ["id", "en"]){
  const vals = {};
  const re = new RegExp("Object\\.assign\\(UI\\." + lang + ",\\s*\\{", "g"); let m;
  while ((m = re.exec(s))){ let seg = s.slice(m.index, m.index + 60000); seg = seg.slice(0, seg.indexOf("});"));
    const line = s.slice(0, m.index).split("\n").length;
    for (const x of seg.matchAll(/(?:[{,]\s*)([A-Za-z_][A-Za-z0-9_]*):"((?:[^"\\]|\\.)*)"/g)) (vals[x[1]] = vals[x[1]] || []).push([line, x[2]]); }
  for (const [k, v] of Object.entries(vals)) if (new Set(v.map(x => x[1])).size > 1 && !DAFTAR_BOLEH.has(k)) bad.push(`${lang}.${k}: ` + v.map(x => `baris ${x[0]} «${x[1].slice(0, 40)}»`).join(" vs "));
}
console.log(bad.length ? "GAGAL: kunci teks bentrok\n" + bad.join("\n") : "SEMUA LULUS (kunci teks unik)");
process.exit(bad.length ? 1 : 0);
