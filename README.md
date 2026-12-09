# Lumi — Teman Baca

Pembaca e-book yang tenang: buka PDF, EPUB, dan format lain, pantau kebiasaan membaca, dan pahami bahasa Inggris yang sulit tanpa kehilangan "rasa" aslinya. Jalan sebagai **PWA** (bisa di-install dari browser) dan **APK Android native** (Capacitor).

## Desain: Lumi Calm

Perpaduan kehangatan ilustrasi yang ramah (ala Headspace), ketenangan refleksi dengan huruf serif dan kutipan (ala Stoic), dan orb generatif yang hidup (ala Endel).

- **Mengikuti cahaya hari**: tampilan berganti otomatis antara *pagi* (krem hangat), *siang* (terang lembut), *sore* (senja ungu), dan *malam* (gelap pekat). Bisa dikunci Terang/Gelap di Pengaturan → Tampilan.
- **Aura**: orb generatif dari gumpalan warna yang bergerak dan cincin garis yang mengalir. Bernapas, condong ke arah jarimu, dan menjadi pemandu napas 4-2-6 saat perkenalan.
- **Sesi baca**: pilih 5/10/20/30 menit di beranda. Cincin kecil di pojok reader terisi seiring waktu baca aktif (diam lama tidak dihitung). Saat sesi selesai, Lumi menanyakan satu pertanyaan refleksi, dan jawabanmu muncul lagi di beranda sebagai *Refleksimu*.
- **Check-in suasana hati** dan **kartu renungan** yang diambil dari sorotanmu sendiri (atau kutipan Stoik bila belum ada).

## Fitur

**Rak & impor**
- Format: EPUB, PDF (teks di-reflow + mode tampilan asli), TXT, Markdown, HTML, DOCX, FB2, CBZ (komik).
- Seret-lepas file, atau "Buka dengan Lumi" dari sistem (PWA file handler).
- Buku 3D yang bisa diputar, sampul otomatis bila buku tak punya sampul, koleksi bergaya rak kaca.

**Membaca**
- Mode halaman (geser seperti buku, 2 kolom di layar lebar) atau mode gulir.
- 6 tema (Kertas, Putih, Sepia, Sage, Lilac, Malam), 4 font, ukuran/spasi/margin.
- **Ketuk kata = arti**: arti sesuai konteks kalimat, IPA, nuansa, register, contoh.
- Highlight 5 warna + catatan, bookmark, cari di buku, daftar isi.
- **Mode 2 Bahasa**: terjemahan muncul di bawah tiap paragraf.
- **Dengar**: text-to-speech dengan sorotan paragraf & halaman ikut berpindah.
- **Suasana**: hujan, perapian, ombak, malam, brown noise — dibuat langsung oleh perangkat, tanpa internet.
- **Mode fokus**: hanya paragraf yang sedang dibaca yang terang.

**Terjemahan yang menjaga rasa** (pilih teks → Terjemah)
- *Rasa Asli*: menjaga nada, ritme, humor, dan register penulis, plus catatan "vibe".
- *Inggris Mudah*: tulis ulang dalam bahasa Inggris sederhana (geser tingkat kemudahan).
- *Jelasin*: bedah kalimat, idiom, referensi budaya, subteks.
- *Santai* dan *Harfiah*.

**Tanya Lumi** — teman ngobrol soal buku dengan **perisai anti-spoiler**: Lumi cuma tahu isi buku sampai halaman yang sudah kamu baca. Ringkasan "sejauh ini", daftar tokoh, kartu ingatan per bab.

**Tracker**
- Target harian, streak (hari libur di jadwal tidak memutus streak), kalender wajah bulanan, grafik 7 hari, kecepatan baca (kata/menit), sisa menit per bab.
- **Rekap Ceritamu**: rekap membaca bergaya story.
- **Kosakata**: kata yang disimpan diulang dengan spaced repetition (kartu balik dengan kalimat aslinya).

**Maskot Lumi** — kini bergaya ilustrasi datar yang lembut, tapi tetap hidup:
- Kepalanya menoleh dan badannya condong ke jarimu (atau ke arah HP dimiringkan). Tiap mata membidik sendiri, jadi matanya juling kalau jarimu terlalu dekat, dan pupilnya membesar saat kamu mendekat.
- Punya kelopak mata dan alis, berkedip, bernapas, dan memiliki 12 ekspresi.
- Ketuk → memantul, melambai, dan memunculkan hati/bintang. **Usap** → jatuh cinta 🥰. **Guncang HP** → pusing 😵. Didiamkan lama → tertidur, lalu kaget saat kamu kembali.
- Bicara: gelembung bicara di beranda yang menyesuaikan keadaanmu (streak, target, kata yang perlu diulang), mulut yang bergerak mengikuti suara saat mode *Dengar*, dan mengunyah saat mengimpor buku.
- Di reader, Lumi ikut berpikir saat kamu membuka kamus dan ikut senang saat kamu menandai teks.

**Radar kalimat sulit ✦**: paragraf yang lebih sulit dari level bahasa Inggrismu ditandai bintang kecil di pinggirnya. Ketuk bintangnya untuk langsung membuka versi bahasa Inggris yang lebih mudah.

**Sentuhan 3D**: buku 3D yang condong mengikuti jari/HP dengan kilau yang ikut bergerak, dan efek lipatan kertas saat membalik halaman.

## Kunci AI (opsional)

Fitur AI memakai Claude milikmu sendiri:
1. Buat API key di <https://console.anthropic.com> → *API Keys*.
2. Di Lumi: **Pengaturan → Kunci AI**, tempel key, tekan *Tes koneksi*.

Key hanya disimpan di perangkatmu dan dikirim langsung ke Anthropic. Tanpa key, ketuk-kata tetap jalan memakai kamus bahasa Inggris gratis.

## Menjalankan

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # hasil PWA di dist/
npm run preview
```

Semua data (buku, highlight, statistik) tersimpan lokal di IndexedDB. Cadangan bisa diekspor/impor dari Pengaturan.

## APK Android

**Otomatis (GitHub Actions):** setiap push menjalankan workflow *Android APK*. Unduh `lumi-debug-apk` dari tab **Actions → run terakhir → Artifacts**, ekstrak, lalu install `app-debug.apk` di HP (izinkan "install dari sumber tak dikenal").

**Manual** (butuh Android Studio / Android SDK + JDK 21):

```bash
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
# APK: android/app/build/outputs/apk/debug/app-debug.apk
```

Atau `npx cap open android` untuk membuka di Android Studio.

## Teknologi

Vite + React + TypeScript, vite-plugin-pwa (Workbox), Capacitor 9, IndexedDB (`idb`), pdf.js, JSZip, mammoth, Anthropic SDK (structured outputs, streaming, prompt caching).
