'use strict';

const { sequelize } = require('../models');

// ─── GET /api/categories (untuk dropdown form — hanya yang aktif) ─────────────
exports.listCategories = async (req, res) => {
  try {
    const { jenis } = req.query;
    const wantPotensi     = !jenis || jenis === 'potensi_konflik';
    const wantKlasifikasi = !jenis || jenis === 'situasi_daerah';
    const results = [];

    if (wantPotensi) {
      const rows = await sequelize.query(
        `SELECT jenis_potensi_id AS category_id, nama_potensi AS nama_kategori
         FROM jenis_potensi WHERE is_active = true ORDER BY nama_potensi ASC`,
        { type: sequelize.QueryTypes.SELECT }
      );
      for (const r of rows) results.push({ ...r, jenis_kategori: 'potensi_konflik' });
    }
    if (wantKlasifikasi) {
      const rows = await sequelize.query(
        `SELECT klasifikasi_id AS category_id, nama_klasifikasi AS nama_kategori
         FROM klasifikasi WHERE is_active = true ORDER BY nama_klasifikasi ASC`,
        { type: sequelize.QueryTypes.SELECT }
      );
      for (const r of rows) results.push({ ...r, jenis_kategori: 'situasi_daerah' });
    }
    return res.json({ success: true, data: results });
  } catch (err) {
    console.error('listCategories error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengambil kategori' });
  }
};

// ─── GET /api/admin/categories (admin melihat semua termasuk nonaktif) ────────
exports.adminListCategories = async (req, res) => {
  try {
    const { page = 1, limit = 20, search, jenis } = req.query;
    const pg  = Math.max(1, parseInt(page) || 1);
    const lim = Math.min(100, Math.max(1, parseInt(limit) || 20));
    const offset = (pg - 1) * lim;

    const wantPotensi     = !jenis || jenis === 'potensi_konflik';
    const wantKlasifikasi = !jenis || jenis === 'situasi_daerah';
    const searchPat = search?.trim() ? `%${search.trim()}%` : null;
    const results = [];

    if (wantPotensi) {
      const w = searchPat ? 'WHERE nama_potensi ILIKE :search' : '';
      const rows = await sequelize.query(
        `SELECT jenis_potensi_id AS category_id, nama_potensi AS nama_kategori, is_active
         FROM jenis_potensi ${w} ORDER BY is_active DESC, nama_potensi ASC`,
        { replacements: searchPat ? { search: searchPat } : {}, type: sequelize.QueryTypes.SELECT }
      );
      for (const r of rows) results.push({ ...r, jenis_kategori: 'potensi_konflik' });
    }
    if (wantKlasifikasi) {
      const w = searchPat ? 'WHERE nama_klasifikasi ILIKE :search' : '';
      const rows = await sequelize.query(
        `SELECT klasifikasi_id AS category_id, nama_klasifikasi AS nama_kategori, is_active
         FROM klasifikasi ${w} ORDER BY is_active DESC, nama_klasifikasi ASC`,
        { replacements: searchPat ? { search: searchPat } : {}, type: sequelize.QueryTypes.SELECT }
      );
      for (const r of rows) results.push({ ...r, jenis_kategori: 'situasi_daerah' });
    }

    const totalPotensi     = results.filter(r => r.jenis_kategori === 'potensi_konflik').length;
    const totalKlasifikasi = results.filter(r => r.jenis_kategori === 'situasi_daerah').length;
    const total     = results.length;
    const pageItems = results.slice(offset, offset + lim);

    return res.json({
      success: true,
      data: pageItems,
      pagination: {
        total, page: pg,
        totalPages: Math.max(1, Math.ceil(total / lim)),
        totalPotensi,
        totalKlasifikasi,
      },
    });
  } catch (err) {
    console.error('adminListCategories error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengambil kategori' });
  }
};

// ─── POST /api/admin/categories ───────────────────────────────────────────────
exports.createCategory = async (req, res) => {
  try {
    const { nama_kategori, jenis_kategori } = req.body || {};
    const nama = (nama_kategori || '').trim();
    if (!nama) return res.status(400).json({ success: false, message: 'nama_kategori wajib diisi' });
    if (!['potensi_konflik', 'situasi_daerah'].includes(jenis_kategori))
      return res.status(400).json({ success: false, message: "jenis_kategori harus 'potensi_konflik' atau 'situasi_daerah'" });

    const sql = jenis_kategori === 'potensi_konflik'
      ? `INSERT INTO jenis_potensi (jenis_potensi_id, nama_potensi, is_active) VALUES (gen_random_uuid()::text, :nama, true)
         RETURNING jenis_potensi_id AS category_id, nama_potensi AS nama_kategori, is_active`
      : `INSERT INTO klasifikasi (klasifikasi_id, nama_klasifikasi, is_active) VALUES (gen_random_uuid()::text, :nama, true)
         RETURNING klasifikasi_id AS category_id, nama_klasifikasi AS nama_kategori, is_active`;

    const result = await sequelize.query(sql, { replacements: { nama }, type: sequelize.QueryTypes.INSERT });
    const inserted = Array.isArray(result[0]) ? result[0][0] : result[0];
    return res.status(201).json({ success: true, message: 'Kategori berhasil dibuat', data: { ...inserted, jenis_kategori } });
  } catch (err) {
    if (err?.parent?.code === '23505')
      return res.status(400).json({ success: false, message: 'Nama kategori sudah ada' });
    console.error('createCategory error:', err);
    return res.status(500).json({ success: false, message: 'Gagal membuat kategori' });
  }
};

// ─── PUT /api/admin/categories/:id ───────────────────────────────────────────
exports.updateCategory = async (req, res) => {
  try {
    const id = (req.params.id || "").trim();
    const { nama_kategori, jenis_kategori } = req.body || {};
    const nama = (nama_kategori || '').trim();
    if (!nama) return res.status(400).json({ success: false, message: 'nama_kategori wajib diisi' });
    if (!['potensi_konflik', 'situasi_daerah'].includes(jenis_kategori))
      return res.status(400).json({ success: false, message: "jenis_kategori harus 'potensi_konflik' atau 'situasi_daerah'" });

    const sql = jenis_kategori === 'potensi_konflik'
      ? `UPDATE jenis_potensi SET nama_potensi = :nama WHERE jenis_potensi_id = :id
         RETURNING jenis_potensi_id AS category_id, nama_potensi AS nama_kategori, is_active`
      : `UPDATE klasifikasi SET nama_klasifikasi = :nama WHERE klasifikasi_id = :id
         RETURNING klasifikasi_id AS category_id, nama_klasifikasi AS nama_kategori, is_active`;

    const result = await sequelize.query(sql, { replacements: { id, nama }, type: sequelize.QueryTypes.UPDATE });
    const updated = Array.isArray(result[0]) ? (result[0][0] ?? null) : (result[0] ?? null);
    if (!updated) return res.status(404).json({ success: false, message: 'Kategori tidak ditemukan' });
    return res.json({ success: true, message: 'Kategori berhasil diperbarui', data: { ...updated, jenis_kategori } });
  } catch (err) {
    if (err?.parent?.code === '23505')
      return res.status(400).json({ success: false, message: 'Nama kategori sudah ada' });
    console.error('updateCategory error:', err);
    return res.status(500).json({ success: false, message: 'Gagal memperbarui kategori' });
  }
};

// ─── DELETE /api/admin/categories/:id → SOFT DELETE (nonaktifkan) ─────────────
// Query: ?jenis_kategori=potensi_konflik | situasi_daerah
exports.deleteCategory = async (req, res) => {
  try {
    const id = (req.params.id || "").trim();
    const { jenis_kategori } = req.query;

    if (!['potensi_konflik', 'situasi_daerah'].includes(jenis_kategori))
      return res.status(400).json({ success: false, message: "Query jenis_kategori wajib diisi: 'potensi_konflik' atau 'situasi_daerah'" });

    const sql = jenis_kategori === 'potensi_konflik'
      ? `UPDATE jenis_potensi SET is_active = false WHERE TRIM(jenis_potensi_id) = TRIM(:id)
         RETURNING jenis_potensi_id AS category_id, nama_potensi AS nama_kategori, is_active`
      : `UPDATE klasifikasi SET is_active = false WHERE TRIM(klasifikasi_id) = TRIM(:id)
         RETURNING klasifikasi_id AS category_id, nama_klasifikasi AS nama_kategori, is_active`;

    const result = await sequelize.query(sql, { replacements: { id }, type: sequelize.QueryTypes.UPDATE });
    const updated = Array.isArray(result[0]) ? (result[0][0] ?? null) : (result[0] ?? null);
    if (!updated) return res.status(404).json({ success: false, message: 'Kategori tidak ditemukan' });

    return res.json({ success: true, message: 'Kategori berhasil dinonaktifkan', data: updated });
  } catch (err) {
    console.error('deleteCategory error:', err);
    return res.status(500).json({ success: false, message: 'Gagal menonaktifkan kategori' });
  }
};

// ─── PATCH /api/admin/categories/:id/restore — Aktifkan kembali ───────────────
// Query: ?jenis_kategori=potensi_konflik | situasi_daerah
exports.restoreCategory = async (req, res) => {
  try {
    const id = (req.params.id || "").trim();
    const { jenis_kategori } = req.query;

    if (!['potensi_konflik', 'situasi_daerah'].includes(jenis_kategori))
      return res.status(400).json({ success: false, message: "Query jenis_kategori wajib diisi: 'potensi_konflik' atau 'situasi_daerah'" });

    const sql = jenis_kategori === 'potensi_konflik'
      ? `UPDATE jenis_potensi SET is_active = true WHERE TRIM(jenis_potensi_id) = TRIM(:id)
         RETURNING jenis_potensi_id AS category_id, nama_potensi AS nama_kategori, is_active`
      : `UPDATE klasifikasi SET is_active = true WHERE TRIM(klasifikasi_id) = TRIM(:id)
         RETURNING klasifikasi_id AS category_id, nama_klasifikasi AS nama_kategori, is_active`;

    const result = await sequelize.query(sql, { replacements: { id }, type: sequelize.QueryTypes.UPDATE });
    const updated = Array.isArray(result[0]) ? (result[0][0] ?? null) : (result[0] ?? null);
    if (!updated) return res.status(404).json({ success: false, message: 'Kategori tidak ditemukan' });

    return res.json({ success: true, message: 'Kategori berhasil diaktifkan kembali', data: updated });
  } catch (err) {
    console.error('restoreCategory error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengaktifkan kategori' });
  }
};