# Panduan BIM – Groundsill GS3 Kali Opak (R4)

Folder `bim/` berisi model yang sama dengan web 3D, dalam format yang bisa dibuka software BIM/CAD.
Semua file memakai **satuan meter** dan **georeferensi UTM** yang sama dengan DXF pradesain.

## 1. Sistem koordinat

| Item | Nilai |
|---|---|
| Titik asal (as mercu) | E0 = 429 835,445 · N0 = 9 120 511,965 |
| CRS | WGS 84 / UTM zona 49S (EPSG:32749) – **asumsi, cocokkan dengan DXF pradesain** |
| IFC / OBJ / DAE | X = E − E0, Y = N − N0, Z = elevasi (Z ke atas). IFC memuat `IfcMapConversion` ke E0/N0 |
| DXF R4 / LandXML | Koordinat UTM penuh (E, N, Z) |
| Sumbu lokal desain | s = searah aliran (0 = as mercu), n = tegak lurus aliran (+ kanan aliran) |
| Arah aliran (vektor s di UTM) | U = (−0,99175 ; −0,12817) |

## 2. Daftar file

| File | Isi | Dipakai di |
|---|---|---|
| `GS3_R4.ifc` | IFC4, 21 elemen bertipe (IfcWall, IfcSlab, IfcFooting, IfcRailing, IfcCovering, IfcGeographicElement, dll.), material, Pset `Pset_GS3_R4` berisi dimensi/elevasi/volume | Revit, Civil 3D, Navisworks, Tekla, BIMcollab, Solibri, BlenderBIM, SketchUp (plugin IFC) |
| `GS3_R4_3D_Detail.dxf` | Model 3D (MESH, UTM) + 7 lembar gambar detail | AutoCAD, Civil 3D, BricsCAD, SketchUp Pro, Revit (link CAD) |
| `GS3_R4_SketchUp.dae` | Collada per komponen, berwarna | SketchUp (semua versi), Blender, 3ds Max, Lumion, Twinmotion |
| `GS3_R4.obj` + `.mtl` | Mesh per komponen (nama objek = `komponen__material`) | Blender, 3ds Max, Rhino, Revit (via Dynamo), Lumion, Enscape |
| `GS3_R4_Permukaan_Tanah.xml` | LandXML 1.2: permukaan TIN tanah rencana + tanah asli | Civil 3D, InfraWorks, 12d, Global Mapper |
| `GS3_R4_Komponen.csv` | Tabel komponen, material, volume, spesifikasi (pemisah `;`) | Excel, Revit schedule, Dynamo |
| `../model/gs3_r4.glb` | glTF biner (koordinat web) | Blender, viewer web, Unreal/Unity |

Nama komponen (`ID`): `mercu`, `sayap`, `kaki`, `koperan_hulu`, `lantai_hulu`, `proteksi_hulu`, `lantai_lindung`,
`subdam`, `proteksi_hilir`, `dpt`, `dpt_ujung`, `jalan_pagar`, `pelataran`.

## 3. Langkah cepat per software

**Revit** – *Insert → Link IFC* (atau *Open → IFC*) pilih `GS3_R4.ifc`. Atur *Positioning: Auto – By Shared Coordinates*.
Elemen masuk sebagai Walls/Floors/Structural Foundations/Railings/Topography (DirectShape); parameter dari `Pset_GS3_R4` bisa dibuat schedule.

**Civil 3D** – (1) *Insert → LandXML* pilih `GS3_R4_Permukaan_Tanah.xml` → dapat 2 surface. (2) *Insert → Attach* DXF R4
(koordinat UTM langsung pas), atau perintah `IFCIMPORT`/*BIM 360 → IFC* untuk `GS3_R4.ifc`. (3) Volume galian/timbunan: *Volumes Dashboard* antara `GS3_TANAH_ASLI_EG` dan `GS3_R4_TANAH_RENCANA`.

**SketchUp** – *File → Import → Collada (.dae)* pilih `GS3_R4_SketchUp.dae`, satuan meter. Tiap komponen jadi grup terpisah.
Untuk koordinat asli: *Window → Model Info → Geo-location → Set Manual Location*.

**Blender** – *File → Import → glTF* (`model/gs3_r4.glb`) atau OBJ (Forward −Y, Up Z). Untuk BIM penuh pakai add-on Bonsai/BlenderBIM → buka `GS3_R4.ifc`.

**Navisworks / Solibri / BIMcollab Zoom** – buka `GS3_R4.ifc` langsung untuk review & clash.

## 4. Perintah siap-tempel untuk AI lain

Salin perintah di bawah ke AI (Claude, ChatGPT, Copilot, dsb.) **bersama file yang disebut**. Setiap perintah sudah berisi data koordinat dan aturan yang dibutuhkan.

### 4.1 SketchUp (Ruby)
```
Saya punya model groundsill "GS3 Kali Opak R4" dalam file GS3_R4_SketchUp.dae dan tabel GS3_R4_Komponen.csv (pemisah ;).
Buatkan skrip Ruby SketchUp (Extensions > Ruby Console) yang:
1. mengimpor GS3_R4_SketchUp.dae dalam satuan meter;
2. untuk setiap grup/komponen yang namanya berformat "<id>__<material>", membuat Tag (layer) bernama <id> dan memasukkan grup ke tag itu;
3. memberi material warna: beton #BDB9B0, batu #7D7770, kerikil #B3A68C, tanah #8B6B4B, rabat #E8E6DF, baja #B9C0C6, air #2F6F7F (opasitas 55%);
4. membaca CSV dan menambahkan atribut (AttributeDictionary "GS3") berisi kolom Komponen, Material, Volume (m3), Spesifikasi ke grup yang sesuai ID-nya;
5. membuat Scene "Isometri hilir", "Isometri hulu", "Tampak atas".
Koordinat model: X = E − 429835,445; Y = N − 9120511,965; Z = elevasi (m). Jangan mengubah skala.
```

### 4.2 Revit (pyRevit / Dynamo Python)
```
Saya punya file GS3_R4.obj (+ .mtl) dan GS3_R4_Komponen.csv. Nama objek OBJ berformat "<id>__<material>".
Buatkan skrip Python untuk pyRevit (IronPython/CPython) yang:
1. membaca OBJ (vertex v, face f, objek o) tanpa library eksternal;
2. untuk tiap objek membuat DirectShape dengan TessellatedShapeBuilder (Target=AnyGeometry, Fallback=Mesh);
3. kategori: dpt, dpt_ujung, koperan_hulu -> Walls; lantai_hulu, lantai_lindung, sayap, jalan_pagar(rabat) -> Floors;
   kaki -> Structural Foundation; jalan_pagar(baja) -> Railings; mercu, subdam -> Generic Models;
   proteksi_hulu, proteksi_hilir -> Generic Models; pelataran -> Topography/Generic Models;
4. mengisi parameter Comments = ID, Mark = nama komponen, dan parameter proyek "GS3_Volume_m3" dari CSV;
5. memakai satuan meter (konversi ke feet internal Revit: 1 m = 3,28084 ft) dan koordinat relatif terhadap Project Base Point,
   lalu menjelaskan cara mengatur Survey Point ke E 429835,445 / N 9120511,965.
Alternatif yang lebih sederhana: Link IFC GS3_R4.ifc (Auto – By Shared Coordinates). Jelaskan kelebihan/kekurangan keduanya.
```

### 4.3 Civil 3D
```
Saya punya GS3_R4_Permukaan_Tanah.xml (LandXML 1.2, dua surface TIN: GS3_R4_TANAH_RENCANA dan GS3_TANAH_ASLI_EG, koordinat UTM 49S, meter)
dan GS3_R4_3D_Detail.dxf (MESH 3D di koordinat UTM + lembar detail).
Tuliskan langkah Civil 3D (dan bila perlu skrip AutoLISP/.NET) untuk:
1. impor kedua surface dari LandXML dan beri style kontur 0,5 m / 2,5 m;
2. attach DXF sebagai xref di koordinat yang sama, freeze layer yang tidak berawalan "3D_";
3. buat alignment sepanjang as sungai: titik awal di s = −45 m dan akhir s = +125 m dari titik asal (E 429835,445; N 9120511,965),
   arah aliran vektor (−0,99175; −0,12817); buat sample line tiap 5 m dan section view kedua surface;
4. hitung volume galian/timbunan antara tanah asli dan tanah rencana (Volumes Dashboard), dan laporkan dalam tabel;
5. sarankan cara mengimpor GS3_R4.ifc ke Civil 3D bila tersedia.
```

### 4.4 Blender (realistis / render)
```
Buatkan skrip Python Blender 4.x yang mengimpor gs3_r4.glb (atau GS3_R4.obj), lalu:
memberi material PBR: beton (abu hangat, roughness 0,85, bump noise), batu riprap (Voronoi + displacement), tanah (coklat, noise),
rumput untuk objek "pelataran__tanah" (opsional), air semi transparan pada "air__air"; menambah Sky Texture (Nishita) dengan matahari 38°,
kamera isometri dari hilir dan hulu, lalu render Cycles 1920×1080. Satuan meter, Z ke atas.
```

### 4.5 Memperbarui model dari desain (untuk AI yang punya akses Python)
```
Repositori ini berisi web three.js di index.html + assets/app.js, model di model/gs3_r4.glb, dan data komponen di data/components.json
(field: id, nama, grup, ringkas, spek [label, nilai], dims [{a:[s,n,z], b:[s,n,z], t:teks, off:[dx,dy,dz]}], labels [{p:[s,n,z], t}], volume).
Koordinat web: x = s, y = elevasi − 24,00, z = n. Tambahkan/ubah komponen dengan menjaga format ini, lalu jalankan web lokal
(python -m http.server) untuk mengecek. Jangan ubah elevasi kunci: mercu +26,26, dasar main dam +21,26, dasar subdam +20,76,
lantai lindung +24,00 tebal 1,50, puncak sayap/DPT +31,60.
```

## 5. Data kunci desain R4

- Mercu 55,00 m, +26,26, dasar main dam +21,26; sayap mercu 1 : 1,685 ke +31,60 (tanpa undakan).
- Peralihan masuk hanya sepanjang lantai hulu (s −17,30 … −4,30), busur R 13,00, pelat t 1,50, diperpanjang 2,00 m tertimbun + koperan dasar +21,00; kaki 3,00 × 2,50 + gigi geser.
- Lantai lindung satu pelat t 1,50 (+24,00 / +22,50), 73 → 55 m; subdam +25,00, dasar +20,76.
- DPT tegak +31,60, ujung hilir melengkung R 8,00 masuk ke tebing di s +61,18; jalan setapak 2,00 m + pagar 1,10 m; pelataran tanah +31,55.
- Tebing tanah rekonstruksi: hulu s −42,30 … −19,30 (1 : 3,6), hilir s +61,18 … +81,18 (1 : 2).

> Catatan: penulangan beton belum dimodelkan; daya dukung tanah untuk q maks DPT 262–358 kPa perlu dikonfirmasi dengan data sondir/bor.
