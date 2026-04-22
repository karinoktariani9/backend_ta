'use strict';

jest.mock('../models', () => ({
  sequelize: {
    query: jest.fn(),
    transaction: jest.fn(),
    QueryTypes: { SELECT: 'SELECT' },
  },
}));

jest.mock('uuid', () => ({ v4: jest.fn(() => 'mock-uuid-1234') }));

const { sequelize } = require('../models');

// Helper untuk buat mock transaction
const makeMockTransaction = () => {
  const t = { commit: jest.fn(), rollback: jest.fn() };
  sequelize.transaction.mockResolvedValue(t);
  return t;
};

// Import fungsi setelah mock terpasang
const { checkAndProcessLaporan } = require('../scheduler');

beforeEach(() => {
  jest.clearAllMocks();
});

describe('checkAndProcessLaporan()', () => {

  // ── Skenario 1: Tidak ada laporan aktif ──────────────────────────────────
  it('tidak melakukan apa-apa jika tidak ada laporan aktif', async () => {
    const t = makeMockTransaction();
    sequelize.query.mockResolvedValueOnce([]); // query laporan kosong

    await checkAndProcessLaporan();

    expect(t.commit).toHaveBeenCalledTimes(1);
    expect(t.rollback).not.toHaveBeenCalled();
  });

  // ── Skenario 2: Force close laporan yang sudah >= 60 hari ────────────────
  it('menutup otomatis laporan yang sudah >= 60 hari tanpa file tindak lanjut', async () => {
    const t = makeMockTransaction();

    // Query 1: ambil daftar laporan aktif — ada 1 laporan 65 hari
    sequelize.query.mockResolvedValueOnce([
      {
        laporan_id: 'lap-test-001',
        judul_laporan: 'Konflik Lahan Test',
        instruksi_id: 'ins-test-001',
        nik_admin: 'admin-nik-001',
        nik_operator: 'operator-nik-001',
        hari_sejak_instruksi: '65.5',
      },
    ]);

    // Query 2: cek file tindak lanjut — tidak ada
    sequelize.query.mockResolvedValueOnce([{ total: '0' }]);

    // Query 3: UPDATE laporan status_validasi = ditutup_otomatis
    sequelize.query.mockResolvedValueOnce([]);

    // Query 4: UPDATE detail_laporan_pk selesai_at
    sequelize.query.mockResolvedValueOnce([]);

    // Query 5 & 6: INSERT notifikasi admin dan operator
    sequelize.query.mockResolvedValue([]);

    await checkAndProcessLaporan();

    // Pastikan ada query UPDATE status_validasi = 'ditutup_otomatis'
    const updateCall = sequelize.query.mock.calls.find(
      (call) =>
        typeof call[0] === 'string' &&
        call[0].includes('ditutup_otomatis')
    );
    expect(updateCall).toBeDefined();

    // Pastikan ada query UPDATE selesai_at
    const selesaiCall = sequelize.query.mock.calls.find(
      (call) =>
        typeof call[0] === 'string' &&
        call[0].includes('selesai_at')
    );
    expect(selesaiCall).toBeDefined();

    expect(t.commit).toHaveBeenCalledTimes(1);
  });

  // ── Skenario 3: Skip laporan yang sudah ada file tindak lanjut ───────────
  it('melewati laporan yang sudah memiliki file tindak lanjut meskipun >= 60 hari', async () => {
    const t = makeMockTransaction();

    sequelize.query.mockResolvedValueOnce([
      {
        laporan_id: 'lap-test-002',
        judul_laporan: 'Konflik Test Sudah Upload',
        instruksi_id: 'ins-test-002',
        nik_admin: 'admin-nik-001',
        nik_operator: 'operator-nik-001',
        hari_sejak_instruksi: '70',
      },
    ]);

    // Query cek file — sudah ada file
    sequelize.query.mockResolvedValueOnce([{ total: '1' }]);

    await checkAndProcessLaporan();

    // Tidak boleh ada UPDATE ditutup_otomatis
    const updateCall = sequelize.query.mock.calls.find(
      (call) =>
        typeof call[0] === 'string' &&
        call[0].includes('ditutup_otomatis')
    );
    expect(updateCall).toBeUndefined();

    expect(t.commit).toHaveBeenCalledTimes(1);
  });

  // ── Skenario 4: Warning hari ke-30 dikirim ──────────────────────────────
  it('mengirimkan notifikasi warning pada hari ke-30', async () => {
    const t = makeMockTransaction();

    sequelize.query.mockResolvedValueOnce([
      {
        laporan_id: 'lap-test-003',
        judul_laporan: 'Konflik Lahan Warning',
        instruksi_id: 'ins-test-003',
        nik_admin: 'admin-nik-001',
        nik_operator: 'operator-nik-001',
        hari_sejak_instruksi: '30.2',
      },
    ]);

    // Tidak ada file tindak lanjut
    sequelize.query.mockResolvedValueOnce([{ total: '0' }]);

    // Cek warning belum pernah dikirim — belum ada
    sequelize.query.mockResolvedValueOnce([{ total: '0' }]);

    // INSERT notifikasi warning admin
    sequelize.query.mockResolvedValueOnce([]);

    // Cek warning operator
    sequelize.query.mockResolvedValueOnce([{ total: '0' }]);

    // INSERT notifikasi warning operator
    sequelize.query.mockResolvedValueOnce([]);

    await checkAndProcessLaporan();

    // Pastikan ada INSERT notifikasi dengan tipe warning_tl_hari30
    const notifCall = sequelize.query.mock.calls.find(
      (call) =>
        JSON.stringify(call).includes('warning_tl_hari30')
    );
    expect(notifCall).toBeDefined();

    expect(t.commit).toHaveBeenCalledTimes(1);
  });

  // ── Skenario 5: Warning tidak dikirim ulang jika sudah pernah dikirim ────
  it('tidak mengirim ulang warning yang sudah pernah dikirim', async () => {
    const t = makeMockTransaction();

    sequelize.query.mockResolvedValueOnce([
      {
        laporan_id: 'lap-test-004',
        judul_laporan: 'Konflik Warning Duplikat',
        instruksi_id: 'ins-test-004',
        nik_admin: 'admin-nik-001',
        nik_operator: 'operator-nik-001',
        hari_sejak_instruksi: '37.1',
      },
    ]);

    // Tidak ada file tindak lanjut
    sequelize.query.mockResolvedValueOnce([{ total: '0' }]);

    // Warning sudah pernah dikirim
    sequelize.query.mockResolvedValueOnce([{ total: '1' }]);

    await checkAndProcessLaporan();

    // Tidak ada INSERT notifikasi baru
    const insertCalls = sequelize.query.mock.calls.filter(
      (call) =>
        typeof call[0] === 'string' &&
        call[0].includes('INSERT INTO notifikasi')
    );
    expect(insertCalls).toHaveLength(0);

    expect(t.commit).toHaveBeenCalledTimes(1);
  });

  // ── Skenario 6: Rollback saat terjadi error ──────────────────────────────
  it('melakukan rollback transaksi saat terjadi error', async () => {
    const t = makeMockTransaction();

    sequelize.query.mockRejectedValueOnce(new Error('Database connection error'));

    await checkAndProcessLaporan();

    expect(t.rollback).toHaveBeenCalledTimes(1);
    expect(t.commit).not.toHaveBeenCalled();
  });

});