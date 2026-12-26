-- Jalankan sekali di Supabase: menu SQL Editor → New query → tempel → Run.
-- Tabel ini hanya menyimpan nilai input, hasil sistem, dan penilaian pengguna, TIDAK menyimpan password.

create table if not exists public.penilaian_password (
  id                    bigint generated always as identity primary key,
  created_at            timestamptz not null default now(),
  panjang               integer      not null check (panjang between 0 and 1000),
  jumlah_jenis_karakter integer      not null check (jumlah_jenis_karakter between 0 and 4),
  kemiripan             numeric(5,2) not null check (kemiripan between 0 and 100),
  skor                  numeric(5,2) not null check (skor between 0 and 100),
  kategori_sistem       text         not null check (kategori_sistem in ('Lemah','Sedang','Kuat')),
  kategori_pengguna     text         not null check (kategori_pengguna in ('Lemah','Sedang','Kuat')),
  sesuai                boolean      not null,
  jumlah_aturan_aktif   integer      not null check (jumlah_aturan_aktif between 0 and 27),
  sumber                text         not null check (sumber in ('online','lokal'))
);

-- Row Level Security: pengunjung web (anon) hanya boleh MENAMBAH data.
-- Tidak ada kebijakan SELECT/UPDATE/DELETE untuk anon, jadi data hanya bisa dilihat dari dashboard Supabase.
alter table public.penilaian_password enable row level security;

create policy "anon boleh menambah penilaian"
  on public.penilaian_password
  for insert
  to anon
  with check (true);

-- Hanya izin INSERT untuk pengunjung; tidak ada izin baca/ubah/hapus.
revoke all on public.penilaian_password from anon, authenticated;
grant insert on public.penilaian_password to anon;
