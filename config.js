/*
 * Konfigurasi database Supabase.
 * SUPABASE_ANON_KEY berisi publishable key dari Supabase (Project Settings → API Keys).
 * Kalau masih kosong, web tetap jalan normal, hanya tombol kirim penilaian yang nonaktif.
 * Publishable key memang aman ditaruh di sisi browser karena tabelnya dilindungi Row Level Security
 * (pengunjung hanya boleh menambah data, tidak bisa membaca, mengubah, atau menghapus).
 */
window.APP_CONFIG = {
  SUPABASE_URL: "https://kzpjabtbxzmklmjbxbcp.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_o8OpN64eyl3HDMZoruJVfg_rhL-2uHZ",
  TABLE: "penilaian_password"
};
