'use strict';
const { sequelize } = require('../models');

// ─── List notifikasi user ─────────────────────────────────────────────────────
const listNotifications = async (req, res) => {
  try {
    const nik = req.user?.nik;
    if (!nik) return res.json({ success: true, data: [], pagination: { total: 0, page: 1, totalPages: 0 } });

    const { page = 1, limit = 20 } = req.query;
    const pg  = Math.max(1, parseInt(page) || 1);
    const lm  = Math.min(100, Math.max(1, parseInt(limit) || 20));
    const offset = (pg - 1) * lm;

    const [countRow] = await sequelize.query(
      `SELECT COUNT(*)::int AS total FROM notifikasi WHERE nik = :nik`,
      { replacements: { nik }, type: sequelize.QueryTypes.SELECT }
    );
    const total = countRow?.total || 0;

    // ✅ FIX: to_char dengan AT TIME ZONE 'UTC' memastikan created_at
    // dikembalikan sebagai string ISO 8601 dengan suffix 'Z' (UTC eksplisit),
    // sehingga frontend tidak salah menginterpretasi timezone.
    const rows = await sequelize.query(
      `SELECT notif_id, nik, tipe, judul, pesan, link_target, is_read,
              to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS created_at
       FROM notifikasi
       WHERE nik = :nik
       ORDER BY created_at DESC
       LIMIT :limit OFFSET :offset`,
      { replacements: { nik, limit: lm, offset }, type: sequelize.QueryTypes.SELECT }
    );

    return res.json({
      success: true,
      data: rows,
      pagination: { total, page: pg, totalPages: Math.ceil(total / lm) },
    });
  } catch (err) {
    console.error('listNotifications error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengambil notifikasi', error: process.env.NODE_ENV === 'development' ? err.message : undefined });
  }
};

// ─── Unread count (untuk badge di navbar) ────────────────────────────────────
const unreadCount = async (req, res) => {
  try {
    const nik = req.user?.nik;
    if (!nik) return res.json({ success: true, data: { count: 0 } });

    const [row] = await sequelize.query(
      `SELECT COUNT(*)::int AS count FROM notifikasi WHERE nik = :nik AND is_read = FALSE`,
      { replacements: { nik }, type: sequelize.QueryTypes.SELECT }
    );

    return res.json({ success: true, data: { count: row?.count || 0 } });
  } catch (err) {
    console.error('unreadCount error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengambil jumlah notifikasi' });
  }
};

// ─── Mark single as read ──────────────────────────────────────────────────────
const markRead = async (req, res) => {
  try {
    const { id } = req.params;
    const nik = req.user?.nik;
    if (!nik) return res.status(403).json({ success: false, message: 'Tidak diizinkan' });

    const result = await sequelize.query(
      `UPDATE notifikasi SET is_read = TRUE WHERE notif_id = :id AND nik = :nik RETURNING *`,
      { replacements: { id, nik }, type: sequelize.QueryTypes.UPDATE }
    );
    const updated = result[0]?.[0] || result[0] || null;

    if (!updated) return res.status(404).json({ success: false, message: 'Notifikasi tidak ditemukan' });

    return res.json({ success: true, data: updated });
  } catch (err) {
    console.error('markRead error:', err);
    return res.status(500).json({ success: false, message: 'Gagal memperbarui notifikasi' });
  }
};

// ─── Mark all as read ─────────────────────────────────────────────────────────
const markAllRead = async (req, res) => {
  try {
    const nik = req.user?.nik;
    if (!nik) return res.status(403).json({ success: false, message: 'Tidak diizinkan' });

    await sequelize.query(
      `UPDATE notifikasi SET is_read = TRUE WHERE nik = :nik`,
      { replacements: { nik } }
    );

    return res.json({ success: true, message: 'Semua notifikasi ditandai terbaca' });
  } catch (err) {
    console.error('markAllRead error:', err);
    return res.status(500).json({ success: false, message: 'Gagal memperbarui notifikasi' });
  }
};

// --- Delete notifikasi ---
const deleteNotification = async (req, res) => {
  try {
    const { id } = req.params;
    const nik = req.user?.nik;
    if (!nik) return res.status(403).json({ success: false, message: 'Tidak diizinkan' });
    console.log('DELETE notif - id:', id, '| nik:', nik);
    const [existing] = await sequelize.query(
      `SELECT notif_id FROM notifikasi WHERE notif_id = :id AND nik = :nik LIMIT 1`,
      { replacements: { id, nik }, type: sequelize.QueryTypes.SELECT }
    );
    if (!existing) return res.status(404).json({ success: false, message: 'Notifikasi tidak ditemukan' });
    await sequelize.query(
      `DELETE FROM notifikasi WHERE notif_id = :id AND nik = :nik`,
      { replacements: { id, nik }, type: sequelize.QueryTypes.DELETE }
    );
    return res.json({ success: true, message: 'Notifikasi berhasil dihapus' });
  } catch (err) {
    console.error('deleteNotification error:', err);
    return res.status(500).json({ success: false, message: 'Gagal menghapus notifikasi' });
  }
};

module.exports = { listNotifications, unreadCount, markRead, markAllRead, deleteNotification };