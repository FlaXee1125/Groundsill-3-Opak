# Groundsill GS3 – Kali Opak (Model 3D Interaktif R5)

Web 3D interaktif untuk desain Groundsill GS3 Kali Opak – Oyo (revisi R5, 11 Desember 2026).

## Update Geotek (20 Desember 2026)
- **Lantai lindung t 1,50** dihitung sebagai satu pelat utuh yang monolit dengan kaki DPT kiri–kanan: SF uplift banjir Q25 **1,52**, normal **2,97** (min 1,2).
- **Lantai hulu t 0,60** menerus dengan toe sayap: SF uplift banjir **1,22**, normal **1,72**.
- Gaya angkat lantai diambil dari model rembesan 2D Bab 6 (koperan +16,50); air di atas lantai saat banjir mengikuti loncatan tenggelam (TW +29,55).
- **Proteksi batu** dengan SF min 1,2: hulu Ø 0,45 (SF 1,32), hilir Ø 0,75 (V 3,76 m/s, SF 1,27); batu dan kerikil dipisah geotekstil.
- Batas SF: DPT guling 2,0 statis / 1,5 gempa & MAT tinggi (SNI 8460:2017), geser 1,5; banjir + gempa main dam, subdam, peralihan 1,25 (KP-02); daya dukung 3,0 / 2,0; uplift 1,2.
- Gambar gaya di tab Geotek: panah lebih pendek, label tidak menabrak garis panah; lantai lindung dan lantai hulu digambar setengah penampang lengkap dengan DPT / sayap dan tekanan dari tiap sisi.
- Excel diperbarui: [`docs/GS3_Geotek_Stabilitas.xlsx`](docs/GS3_Geotek_Stabilitas.xlsx) (sheet baru *Lantai Uplift*, semua SF OK).

## Perubahan R5
- DPT diganti satu **DPT kantilever tipe C** menyatu apron (kunci geser 1,00 × 3,00) sepanjang kolam olak sampai tembok balik.
- **Puncak tebing +31,20** (MAB Q25 +29,70 + jagaan 1,50) untuk DPT, sayap, peralihan, koperan dan pelataran.
- Main dam dan peralihan samping jadi **satu komponen** (monolit). Kaki peralihan masuk diberi **toe 2,50 m**.
- Kolom **Hidrologi / Geotek / Struktur** di tiap komponen: gaya per 1 m, SF tiap kasus, gambar tulangan.
- Tombol **Lapisan tanah**: lapisan mengikuti profil N-SPT melintang (BH-1, BH-2, BH-3); penampang potong terisi tanah & beton.
- Tampilan air: Q andalan, **Q25** (MAB rencana stabilitas), **Q50 +31,10** dan **Q100 +31,97** (meluap, rata) – Q50/Q100 hanya plot.
- Perhitungan lengkap (Excel, rumus hidup + gambar): [`docs/GS3_Geotek_Stabilitas.xlsx`](docs/GS3_Geotek_Stabilitas.xlsx), [`docs/GS3_Struktur_Penulangan.xlsx`](docs/GS3_Struktur_Penulangan.xlsx).
- Catatan: file di folder `bim/` masih revisi R4.
Klik komponen mana pun (mercu, sayap, DPT, subdam, lantai, proteksi batu, dst.) → komponen itu tampil di panel kiri lengkap dengan
**dimensi, elevasi, kemiringan dan tebal langsung di gambar**, sementara model total bergeser ke kanan.

Fitur:
- Tampilan realistis: beton bertekstur, batu riprap 3D, tanah/rumput, air muka banjir (MAB), langit & bayangan matahari.
- Potong model melintang (slider *Potong*), tampilkan tanah asli, ganti pelataran jadi rumput.
- Bisa dibuka di HP (tata letak menyesuaikan).
- Folder `bim/` berisi IFC4, DXF 3D, SketchUp (DAE), OBJ, LandXML dan CSV – lihat [`docs/BIM_GUIDE.md`](docs/BIM_GUIDE.md) (versi web: `docs/BIM_GUIDE.html`).

## Publikasi di GitHub Pages (gratis, bisa dibuka semua orang)

1. Buat repositori baru di GitHub (misal `gs3-groundsill`), pilih **Public**.
2. Unggah **semua isi folder ini** (bukan foldernya) ke repositori: *Add file → Upload files*, seret semua file & folder, lalu *Commit*.
   Atau lewat terminal:
   ```bash
   git init && git add . && git commit -m "GS3 R4 web 3D"
   git branch -M main
   git remote add origin https://github.com/<nama-anda>/gs3-groundsill.git
   git push -u origin main
   ```
3. Di repositori: **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main` / `(root)` → Save**.
4. Tunggu ±1 menit. Link publiknya: `https://<nama-anda>.github.io/gs3-groundsill/`
5. Link langsung ke komponen tertentu: tambahkan `?k=<id>`, misal `.../?k=dpt` atau `.../?k=sayap`.

> File terbesar ±17 MB (index.html), aman untuk batas GitHub (100 MB per file). Pustaka three.js dimuat dari CDN jsDelivr.

## Membuka di komputer sendiri

Browser memblokir modul JavaScript bila `index.html` dibuka langsung dengan klik dua kali (alamat `file://`).
Jalankan server lokal sederhana di folder ini, lalu buka alamatnya:
```bash
python -m http.server 8000   # lalu buka http://localhost:8000
```

## Struktur folder

```
index.html            halaman utama
assets/app.js         logika 3D (three.js r160), material realistis, mode detail
assets/style.css      tampilan
data/components.json  data komponen: spesifikasi, dimensi & label (juga components.js)
data/r5.js            data kolom Hidrologi / Geotek / Struktur
data/soil.js          lapisan tanah & penampang potong
data/water-surfaces.js permukaan air (Q andalan, Q25, Q50, Q100)
model/gs3_r4.glb      model 3D (glTF) per komponen×material
bim/                  IFC4, DXF 3D + lembar detail, DAE, OBJ/MTL, LandXML, CSV
docs/BIM_GUIDE.md     (+ .html) panduan BIM + perintah siap-tempel untuk AI lain (SketchUp, Revit, Civil 3D, Blender)
```

Koordinat web: x = s (searah aliran, 0 = as mercu), y = elevasi − 24,00 m, z = n (+ kanan aliran).
