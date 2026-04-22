BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================
-- ENUM TYPES
-- ============================================================

DO $$ BEGIN

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'role_type_enum') THEN
    CREATE TYPE role_type_enum AS ENUM (
      'ADMIN_PROVINSI',
      'KESBANGPOL_KABKOTA',
      'FKDM'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'jabatan_enum') THEN
    CREATE TYPE jabatan_enum AS ENUM (
      'kepala',
      'operator'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'jenis_laporan_enum') THEN
    CREATE TYPE jenis_laporan_enum AS ENUM (
      'situasi_daerah',
      'potensi_konflik'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'status_validasi_enum') THEN
    CREATE TYPE status_validasi_enum AS ENUM (
      'belum_divalidasi',
      'diterima',
      'ditolak'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'kerawanan_enum') THEN
    CREATE TYPE kerawanan_enum AS ENUM (
      'rendah',
      'sedang',
      'tinggi'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'approval_status_enum') THEN
    CREATE TYPE approval_status_enum AS ENUM (
      'menunggu',
      'disetujui',
      'ditolak'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'tindak_lanjut_enum') THEN
    CREATE TYPE tindak_lanjut_enum AS ENUM (
      'Gubernur/Forkopimda',
      'Kominda',
      'Instansi Terkait',
      'Bupati/Walikota',
      'Lainnya'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'jenis_dokumen_enum') THEN
    CREATE TYPE jenis_dokumen_enum AS ENUM (
      'hasil_tindaklanjut',
      'surat_damai'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'status_tindak_enum') THEN
    CREATE TYPE status_tindak_enum AS ENUM (
      'berhasil',
      'gagal'
    );
  END IF;

END $$;


-- ============================================================
-- HIERARKI WILAYAH
-- ============================================================

CREATE TABLE IF NOT EXISTS provinsi (
  kode_prov     CHAR(2)       PRIMARY KEY,
  nama_provinsi VARCHAR(100)  NOT NULL,
  created_at    TIMESTAMP     NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMP     NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS kabupaten_kota (
  kode_kab     CHAR(4)       PRIMARY KEY,
  kode_prov    CHAR(2)       NOT NULL REFERENCES provinsi(kode_prov)
                             ON UPDATE CASCADE ON DELETE RESTRICT,
  nama_kabkota VARCHAR(100)  NOT NULL,
  created_at   TIMESTAMP     NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMP     NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS kecamatan (
  kode_kec       CHAR(6)       PRIMARY KEY,
  kode_kab       CHAR(4)       NOT NULL REFERENCES kabupaten_kota(kode_kab)
                               ON UPDATE CASCADE ON DELETE RESTRICT,
  kode_prov      CHAR(2)       NOT NULL REFERENCES provinsi(kode_prov)
                               ON UPDATE CASCADE ON DELETE RESTRICT,
  nama_kecamatan VARCHAR(100)  NOT NULL,
  latitude       DECIMAL(10,6) NULL,
  longitude      DECIMAL(10,6) NULL,
  created_at     TIMESTAMP     NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMP     NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS nagari (
  kode_nag    CHAR(10)      PRIMARY KEY,
  kode_kec    CHAR(6)       NOT NULL REFERENCES kecamatan(kode_kec)
                            ON UPDATE CASCADE ON DELETE RESTRICT,
  kode_kab    CHAR(4)       NOT NULL REFERENCES kabupaten_kota(kode_kab)
                            ON UPDATE CASCADE ON DELETE RESTRICT,
  kode_prov   CHAR(2)       NOT NULL REFERENCES provinsi(kode_prov)
                            ON UPDATE CASCADE ON DELETE RESTRICT,
  nama_nagari VARCHAR(100)  NOT NULL,
  latitude    DECIMAL(10,6) NULL,
  longitude   DECIMAL(10,6) NULL,
  created_at  TIMESTAMP     NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMP     NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lokasi (
  lokasi_id      CHAR(36)      PRIMARY KEY DEFAULT gen_random_uuid()::text,
  kode_nag       CHAR(10)      NOT NULL REFERENCES nagari(kode_nag)
                               ON UPDATE CASCADE ON DELETE RESTRICT,
  kode_kec       CHAR(6)       NOT NULL REFERENCES kecamatan(kode_kec)
                               ON UPDATE CASCADE ON DELETE RESTRICT,
  kode_kab       CHAR(4)       NOT NULL REFERENCES kabupaten_kota(kode_kab)
                               ON UPDATE CASCADE ON DELETE RESTRICT,
  kode_prov      CHAR(2)       NOT NULL REFERENCES provinsi(kode_prov)
                               ON UPDATE CASCADE ON DELETE RESTRICT,
  latitude       DECIMAL(10,6) NOT NULL,
  longitude      DECIMAL(10,6) NOT NULL,
  alamat_lengkap VARCHAR(255)  NULL,
  created_at     TIMESTAMP     NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMP     NOT NULL DEFAULT NOW()
);


-- ============================================================
-- USER (TABEL PARENT)
-- ============================================================

CREATE TABLE IF NOT EXISTS "user" (
  nik                    VARCHAR(16)        PRIMARY KEY,
  kode_prov              CHAR(2)            NOT NULL REFERENCES provinsi(kode_prov)
                                            ON UPDATE CASCADE ON DELETE RESTRICT,
  email                  VARCHAR(255)       NOT NULL UNIQUE,
  password               VARCHAR(255)       NOT NULL,
  nama                   VARCHAR(100)       NOT NULL,
  no_hp                  VARCHAR(15)        NULL,        -- FIX: VARCHAR(20) → VARCHAR(15) sesuai ERD
  role_type              role_type_enum     NOT NULL,
  status_akun            BOOLEAN            NOT NULL DEFAULT TRUE,
  tanggal_terdaftar      TIMESTAMP          NOT NULL DEFAULT NOW(),
  reset_token_hash       TEXT               NULL,
  reset_token_expires_at TIMESTAMP          NULL
  -- FIX: kolom jabatan dihapus dari sini, sudah ada di kabupaten_kota_user
);


-- ============================================================
-- SPECIALIZATION USER
-- ============================================================

CREATE TABLE IF NOT EXISTS kabupaten_kota_user (
  nik      VARCHAR(16)  PRIMARY KEY REFERENCES "user"(nik)
                        ON UPDATE CASCADE ON DELETE CASCADE,
  kode_kab CHAR(4)      NOT NULL REFERENCES kabupaten_kota(kode_kab)
                        ON UPDATE CASCADE ON DELETE RESTRICT,
  nip      CHAR(18)     NOT NULL UNIQUE,
  jabatan  jabatan_enum NULL
);

CREATE TABLE IF NOT EXISTS admin (
  nik       VARCHAR(16) PRIMARY KEY REFERENCES "user"(nik)
                        ON UPDATE CASCADE ON DELETE CASCADE,
  kode_prov CHAR(2)     NOT NULL REFERENCES provinsi(kode_prov)
                        ON UPDATE CASCADE ON DELETE RESTRICT,
  nip       CHAR(18)    NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS fkdm (
  nik      VARCHAR(16) PRIMARY KEY REFERENCES "user"(nik)
                       ON UPDATE CASCADE ON DELETE CASCADE,
  kode_kab CHAR(4)     NOT NULL REFERENCES kabupaten_kota(kode_kab)
                       ON UPDATE CASCADE ON DELETE RESTRICT
);


-- ============================================================
-- MASTER KATEGORI
-- ============================================================

CREATE TABLE IF NOT EXISTS klasifikasi (
  klasifikasi_id   CHAR(36)     PRIMARY KEY DEFAULT gen_random_uuid()::text,
  nama_klasifikasi VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS jenis_potensi (
  jenis_potensi_id CHAR(36)     PRIMARY KEY DEFAULT gen_random_uuid()::text,
  nama_potensi     VARCHAR(100) NOT NULL UNIQUE
);


-- ============================================================
-- LAPORAN (TABEL INDUK)
-- ============================================================

CREATE TABLE IF NOT EXISTS laporan (
  laporan_id      CHAR(36)             PRIMARY KEY DEFAULT gen_random_uuid()::text,
  lokasi_id       CHAR(36)             NOT NULL REFERENCES lokasi(lokasi_id)
                                       ON UPDATE CASCADE ON DELETE RESTRICT,
  judul_laporan   VARCHAR(200)         NOT NULL,
  tanggal         TIMESTAMP            NOT NULL,
  jenis_laporan   jenis_laporan_enum   NOT NULL,
  status_validasi status_validasi_enum NOT NULL DEFAULT 'belum_divalidasi',
  kerawanan       kerawanan_enum       NOT NULL,
  feedback_admin  TEXT                 NULL,
  created_at      TIMESTAMP            NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMP            NOT NULL DEFAULT NOW()
);


-- ============================================================
-- DETAIL LAPORAN SITUASI DAERAH
-- ============================================================

CREATE TABLE IF NOT EXISTS detail_laporan_sd (
  laporan_id        CHAR(36)    PRIMARY KEY REFERENCES laporan(laporan_id)
                                ON UPDATE CASCADE ON DELETE CASCADE,
  klasifikasi_id    CHAR(36)    NOT NULL REFERENCES klasifikasi(klasifikasi_id)
                                ON UPDATE CASCADE ON DELETE RESTRICT,
  nik               VARCHAR(16) NOT NULL REFERENCES "user"(nik)
                                ON UPDATE CASCADE ON DELETE RESTRICT,
  deskripsi_laporan TEXT        NOT NULL,
  catatan           TEXT        NULL
);


-- ============================================================
-- DETAIL LAPORAN POTENSI KONFLIK
-- ============================================================

CREATE TABLE IF NOT EXISTS detail_laporan_pk (
  laporan_id          CHAR(36)             PRIMARY KEY REFERENCES laporan(laporan_id)
                                           ON UPDATE CASCADE ON DELETE CASCADE,
  approval_by_nik     VARCHAR(16)          NULL REFERENCES "user"(nik)
                                           ON UPDATE CASCADE ON DELETE SET NULL,
  created_by_nik      VARCHAR(16)          NOT NULL REFERENCES "user"(nik)
                                           ON UPDATE CASCADE ON DELETE RESTRICT,
  jenis_potensi_id    CHAR(36)             NOT NULL REFERENCES jenis_potensi(jenis_potensi_id)
                                           ON UPDATE CASCADE ON DELETE RESTRICT,
  kronologis          TEXT                 NOT NULL,
  pihak_berkonflik    TEXT                 NOT NULL,
  upaya_penyelesaian  TEXT                 NOT NULL,
  selesai_at          TIMESTAMP            NULL,
  approval_status     approval_status_enum NULL,
  approved_at         TIMESTAMP            NULL,
  rekomendasi_pelapor TEXT                 NULL,
  pelapor             TEXT                 NULL
);


-- ============================================================
-- FILE PENDUKUNG LAPORAN
-- ============================================================

CREATE TABLE IF NOT EXISTS file_pendukung (
  file_id     CHAR(36)     PRIMARY KEY DEFAULT gen_random_uuid()::text,
  laporan_id  CHAR(36)     NOT NULL REFERENCES laporan(laporan_id)
                           ON UPDATE CASCADE ON DELETE CASCADE,
  nama_file   VARCHAR(255) NOT NULL,
  path_file   VARCHAR(500) NULL,
  tipe_file   VARCHAR(50)  NOT NULL,
  ukuran_file INTEGER      NOT NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT NOW()
);


-- ============================================================
-- INSTRUKSI TINDAK LANJUT
-- ============================================================

CREATE TABLE IF NOT EXISTS instruksi_tindaklanjut (
  instruksi_id         CHAR(36)           PRIMARY KEY DEFAULT gen_random_uuid()::text,
  laporan_id           CHAR(36)           NOT NULL REFERENCES laporan(laporan_id)
                                          ON UPDATE CASCADE ON DELETE CASCADE,
  nik                  VARCHAR(16)        NOT NULL REFERENCES "user"(nik)
                                          ON UPDATE CASCADE ON DELETE RESTRICT,
  tindak_lanjut        tindak_lanjut_enum NOT NULL,
  tindak_lanjut_custom VARCHAR(255)       NULL,
  deskripsi_tindakan   TEXT               NULL,
  created_at           TIMESTAMP          NOT NULL DEFAULT NOW()
);


-- ============================================================
-- FILE TINDAK LANJUT
-- ============================================================

CREATE TABLE IF NOT EXISTS file_tindak_lanjut (
  file_id       CHAR(36)           PRIMARY KEY DEFAULT gen_random_uuid()::text,
  instruksi_id  CHAR(36)           NOT NULL REFERENCES instruksi_tindaklanjut(instruksi_id)
                                   ON UPDATE CASCADE ON DELETE CASCADE,
  nik           VARCHAR(16)        NOT NULL REFERENCES "user"(nik)
                                   ON UPDATE CASCADE ON DELETE RESTRICT,
  nama_file     VARCHAR(255)       NULL,
  path_file     VARCHAR(500)       NULL,
  tipe_file     VARCHAR(50)        NULL,
  jenis_dokumen jenis_dokumen_enum NOT NULL,
  ukuran_file   INTEGER            NULL,
  level_sebelum kerawanan_enum     NULL,
  level_sesudah kerawanan_enum     NULL,
  status_tindak status_tindak_enum NULL,
  created_at    TIMESTAMP          NOT NULL DEFAULT NOW()
);


-- ============================================================
-- NOTIFIKASI
-- ============================================================

CREATE TABLE IF NOT EXISTS notifikasi (
  notif_id   CHAR(36)     PRIMARY KEY DEFAULT gen_random_uuid()::text,
  nik        VARCHAR(16)  NOT NULL REFERENCES "user"(nik)
                          ON UPDATE CASCADE ON DELETE CASCADE,
  tipe       VARCHAR(50)  NOT NULL,
  judul      VARCHAR(200) NOT NULL,
  pesan      TEXT         NOT NULL,
  -- FIX: link_target dihapus sesuai keputusan desain
  is_read    BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP    NOT NULL DEFAULT NOW()
);


-- ============================================================
-- INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_laporan_lokasi    ON laporan(lokasi_id);
CREATE INDEX IF NOT EXISTS idx_laporan_jenis     ON laporan(jenis_laporan);
CREATE INDEX IF NOT EXISTS idx_laporan_status    ON laporan(status_validasi);
CREATE INDEX IF NOT EXISTS idx_laporan_kerawanan ON laporan(kerawanan);
CREATE INDEX IF NOT EXISTS idx_laporan_tanggal   ON laporan(tanggal);

CREATE INDEX IF NOT EXISTS idx_detail_pk_created_by ON detail_laporan_pk(created_by_nik);
CREATE INDEX IF NOT EXISTS idx_detail_sd_nik         ON detail_laporan_sd(nik);

CREATE INDEX IF NOT EXISTS idx_instruksi_laporan ON instruksi_tindaklanjut(laporan_id);
CREATE INDEX IF NOT EXISTS idx_filetl_instruksi  ON file_tindak_lanjut(instruksi_id);

CREATE INDEX IF NOT EXISTS idx_notif_nik     ON notifikasi(nik);
CREATE INDEX IF NOT EXISTS idx_notif_is_read ON notifikasi(is_read);

CREATE INDEX IF NOT EXISTS idx_lokasi_nag ON lokasi(kode_nag);
CREATE INDEX IF NOT EXISTS idx_lokasi_kab ON lokasi(kode_kab);

COMMIT;