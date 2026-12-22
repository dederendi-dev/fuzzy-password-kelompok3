/*
 * Konfigurasi database Supabase.
 * Isi SUPABASE_URL dan SUPABASE_ANON_KEY dari Supabase: Project Settings → API.
 * Kalau masih kosong, web tetap jalan normal, hanya tombol kirim penilaian yang nonaktif.
 * Anon key memang aman ditaruh di sisi browser karena tabelnya dilindungi Row Level Security
 * (pengunjung hanya boleh menambah data, tidak bisa membaca, mengubah, atau menghapus).
 */
window.APP_CONFIG = {
  SUPABASE_URL: "",
  SUPABASE_ANON_KEY: "",
  TABLE: "penilaian_password"
};
