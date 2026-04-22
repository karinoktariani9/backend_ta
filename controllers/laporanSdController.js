'use strict';

const { sequelize } = require('../models');
const path = require('path');

const getNikFromToken = (req) => req.user?.nik || null;

const getKodeKabByNik = async (nik) => {
  try {
    const [row] = await sequelize.query(
      'SELECT kode_kab FROM fkdm WHERE nik = :nik UNION SELECT kode_kab FROM kabupaten_kota_user WHERE nik = :nik LIMIT 1',
      { replacements: { nik }, type: sequelize.QueryTypes.SELECT }
    );
    return row?.kode_kab || null;
  } catch { return null; }
};

const insertNotif = async (nik, tipe, judul, pesan, link, t = null) => {
  const opts = t ? { transaction: t } : {};
  await sequelize.query(
    `INSERT INTO notifikasi (notif_id, nik, tipe, judul, pesan, link_target)
     VALUES (gen_random_uuid()::text, :nik, :tipe, :judul, :pesan, :link_target)`,
    { replacements: { nik, tipe, judul, pesan, link_target: link }, type: sequelize.QueryTypes.INSERT, ...opts }
  );
};

const emailKeSemuaAdmin = require('../utils/emailAdmin');

const notifKeSemuaAdmin = async (tipe, judul, pesan, link) => {
  try {
    const rows = await sequelize.query(
      `SELECT u.nik FROM "user" u WHERE u.role_type = 'admin' AND u.status_akun = true`,
      { type: sequelize.QueryTypes.SELECT }
    );
    for (const r of rows) insertNotif(r.nik, tipe, judul, pesan, link);
  } catch (e) { console.error('notifKeSemuaAdmin error:', e.message); }
};

const getAllLaporanSd = async (req, res) => {
  try {
    const { page = 1, limit = 10, status_validasi, klasifikasi, search, from, to } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    const conditions = [`l.jenis_laporan = 'situasi_daerah'`];
    const replacements = {};

          const nik = getNikFromToken(req);
          const roleType = req.user?.role || '';
          const isRestricted = roleType === 'fkdm' || roleType === 'kabkota';
          if (isRestricted) {
            const kodeKab = await getKodeKabByNik(nik);
            if (!kodeKab) return res.json({ success: true, data: [], pagination: { total: 0, page: 1, totalPages: 0 } });
            conditions.push('lok.kode_kab = :kode_kab');
            replacements.kode_kab = kodeKab;
          }

    if (status_validasi) { conditions.push(`l.status_validasi = :status_validasi`); replacements.status_validasi = status_validasi; }
    if (klasifikasi)     { conditions.push(`k.nama_klasifikasi = :klasifikasi`);    replacements.klasifikasi = klasifikasi; }
    if (search?.trim())  { conditions.push(`l.judul_laporan ILIKE :search`);        replacements.search = `%${search.trim()}%`; }
    if (from)            { conditions.push(`l.tanggal >= :from`);                   replacements.from = from; }
    if (to)              { conditions.push(`l.tanggal <= :to`);                     replacements.to = to; }

    const whereClause = conditions.join(' AND ');
    const baseJoin = `
      FROM laporan l
      LEFT JOIN detail_laporan_sd dsd ON dsd.laporan_id = l.laporan_id
      LEFT JOIN klasifikasi k ON k.klasifikasi_id = dsd.klasifikasi_id
      LEFT JOIN lokasi lok ON lok.lokasi_id = l.lokasi_id
      LEFT JOIN nagari n ON n.kode_nag = lok.kode_nag
      LEFT JOIN kecamatan kec ON kec.kode_kec = lok.kode_kec
      LEFT JOIN kabupaten_kota kab ON kab.kode_kab = lok.kode_kab`;

    const [countRow] = await sequelize.query(
      `SELECT COUNT(DISTINCT l.laporan_id)::int AS total ${baseJoin} WHERE ${whereClause}`,
      { replacements, type: sequelize.QueryTypes.SELECT }
    );
    const total = countRow?.total || 0;

    const rows = await sequelize.query(
      `SELECT * FROM (
         SELECT DISTINCT ON (l.laporan_id)
           l.laporan_id, l.judul_laporan, l.tanggal, l.status_validasi,
           l.kerawanan, l.feedback_admin, l.created_at, l.updated_at,
           dsd.nik AS created_by_nik,
           dsd.deskripsi_laporan, dsd.klasifikasi_id, k.nama_klasifikasi,
           lok.latitude, lok.longitude, lok.alamat_lengkap,
           n.nama_nagari, kec.nama_kecamatan, kab.nama_kabkota
         ${baseJoin}
         WHERE ${whereClause}
              ORDER BY l.laporan_id, l.created_at DESC
       ) sub
            ORDER BY sub.created_at DESC
       LIMIT :limit OFFSET :offset`,
      { replacements: { ...replacements, limit: parseInt(limit), offset }, type: sequelize.QueryTypes.SELECT }
    );

    return res.json({ success: true, data: rows, pagination: { total, page: parseInt(page), totalPages: Math.ceil(total / parseInt(limit)) } });
  } catch (err) {
    console.error('getAllLaporanSd error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengambil data laporan SD' });
  }
};

const getLaporanSdById = async (req, res) => {
  try {
    const { id } = req.params;
    const [laporan] = await sequelize.query(
      `SELECT l.*,
         dsd.nik AS created_by_nik,
         u_created.nama AS nama_pembuat,
         dsd.klasifikasi_id, k.nama_klasifikasi,
         dsd.deskripsi_laporan, dsd.catatan,
         lok.latitude, lok.longitude, lok.alamat_lengkap,
         lok.kode_kab, lok.kode_kec, lok.kode_nag,
         n.nama_nagari, kec.nama_kecamatan, kab.nama_kabkota
       FROM laporan l
       LEFT JOIN detail_laporan_sd dsd ON dsd.laporan_id = l.laporan_id
       LEFT JOIN klasifikasi k ON k.klasifikasi_id = dsd.klasifikasi_id
       LEFT JOIN "user" u_created ON u_created.nik = dsd.nik
       LEFT JOIN lokasi lok ON lok.lokasi_id = l.lokasi_id
       LEFT JOIN nagari n ON n.kode_nag = lok.kode_nag
       LEFT JOIN kecamatan kec ON kec.kode_kec = lok.kode_kec
       LEFT JOIN kabupaten_kota kab ON kab.kode_kab = lok.kode_kab
       WHERE l.laporan_id = :id AND l.jenis_laporan = 'situasi_daerah'`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT }
    );

    if (!laporan) return res.status(404).json({ success: false, message: 'Laporan tidak ditemukan' });

    const filePendukung = await sequelize.query(
      `SELECT fp.* FROM file_pendukung fp WHERE fp.laporan_id = :id`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT }
    );

    return res.json({ success: true, data: { ...laporan, file_pendukung: filePendukung } });
  } catch (err) {
    console.error('getLaporanSdById error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengambil detail laporan' });
  }
};

const createLaporanSd = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const nik = getNikFromToken(req);
    if (!nik) { await t.rollback(); return res.status(401).json({ success: false, message: 'Unauthorized' }); }
    if (req.user?.role !== 'fkdm') {
      await t.rollback();
      return res.status(403).json({ success: false, message: 'Hanya FKDM yang dapat membuat laporan SD' });
    }

    const {
      judul_laporan, tanggal, klasifikasi_id, deskripsi_laporan, catatan,
      kerawanan,
      kode_nag, kode_kec, kode_kab,
      latitude, longitude, alamat_lengkap,
    } = req.body;

    if (!judul_laporan || !tanggal || !klasifikasi_id || !deskripsi_laporan) {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'judul_laporan, tanggal, klasifikasi_id, deskripsi_laporan wajib diisi' });
    }

    if (!kode_nag) {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'kode_nag (Nagari/Desa) wajib diisi' });
    }

    const lat = parseFloat(latitude);
    const lon = parseFloat(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'Koordinat tidak valid' });
    }

    const [nagariRow] = await sequelize.query(
      `SELECT kode_kec, kode_kab FROM nagari WHERE kode_nag = :kode_nag LIMIT 1`,
      { replacements: { kode_nag }, type: sequelize.QueryTypes.SELECT, transaction: t }
    );
    if (!nagariRow) {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'Nagari tidak ditemukan' });
    }
    const kode_kec_final = kode_kec || nagariRow.kode_kec;
    const kode_kab_final = kode_kab || nagariRow.kode_kab;
    const kode_prov      = String(kode_kab_final).slice(0, 2);

        const [klasRow] = await sequelize.query(
          `SELECT klasifikasi_id FROM klasifikasi WHERE klasifikasi_id = :klasifikasi_id LIMIT 1`,
              { replacements: { klasifikasi_id }, type: sequelize.QueryTypes.SELECT }
        );
        if (!klasRow) { await t.rollback(); return res.status(400).json({ success: false, message: 'Klasifikasi tidak ditemukan' }); }

    const [lokasiRow] = await sequelize.query(
      `INSERT INTO lokasi (lokasi_id, kode_nag, kode_kec, kode_kab, kode_prov, latitude, longitude, alamat_lengkap)
       VALUES (gen_random_uuid()::text, :kode_nag, :kode_kec, :kode_kab, :kode_prov, :lat, :lon, :alamat)
       RETURNING lokasi_id`,
      {
        replacements: { kode_nag, kode_kec: kode_kec_final, kode_kab: kode_kab_final, kode_prov, lat, lon, alamat: alamat_lengkap || null },
        type: sequelize.QueryTypes.INSERT,
        transaction: t,
      }
    );
    const lokasi_id = lokasiRow[0]?.lokasi_id;

    const [laporanRow] = await sequelize.query(
      `INSERT INTO laporan (laporan_id, lokasi_id, jenis_laporan, judul_laporan, tanggal, kerawanan, status_validasi)
       VALUES (gen_random_uuid()::text, :lokasi_id, 'situasi_daerah', :judul_laporan, :tanggal, :kerawanan, 'diterima')
       RETURNING laporan_id`,
      {
        replacements: { lokasi_id, judul_laporan, tanggal, kerawanan: kerawanan || 'rendah' },
        type: sequelize.QueryTypes.INSERT,
        transaction: t,
      }
    );
    const laporan_id = laporanRow[0]?.laporan_id;

    await sequelize.query(
      `INSERT INTO detail_laporan_sd (laporan_id, nik, klasifikasi_id, deskripsi_laporan, catatan)
       VALUES (:laporan_id, :nik, :klasifikasi_id, :deskripsi_laporan, :catatan)`,
      { replacements: { laporan_id, nik, klasifikasi_id, deskripsi_laporan, catatan: catatan || null }, transaction: t }
    );

    await t.commit();

        res.status(201).json({ success: true, message: 'Laporan SD berhasil dibuat', data: { laporan_id, lokasi_id } });
    const [lokRow] = await sequelize.query(
      `SELECT lok.kode_kab FROM lokasi lok JOIN laporan l ON l.lokasi_id = lok.lokasi_id WHERE l.laporan_id = :id LIMIT 1`,
      { replacements: { id: laporan_id }, type: sequelize.QueryTypes.SELECT }
    );
    const kode_kab_val = lokRow?.kode_kab;
    const [kabRow] = await sequelize.query(
      `SELECT nama_kabkota FROM kabupaten_kota WHERE kode_kab = :kode_kab LIMIT 1`,
      { replacements: { kode_kab: kode_kab_val }, type: sequelize.QueryTypes.SELECT }
    );
    const nama_kab = kabRow?.nama_kabkota || kode_kab_val || '-';
    // Email early warning ke admin
    try {
      const [sdInfo] = await sequelize.query(
        `SELECT l.judul_laporan, l.tanggal, kab.nama_kabkota,
                kec.nama_kecamatan, n.nama_nagari, kl.nama_klasifikasi,
                u.nama AS nama_fkdm
         FROM laporan l
         LEFT JOIN lokasi lok ON lok.lokasi_id = l.lokasi_id
         LEFT JOIN kabupaten_kota kab ON kab.kode_kab = lok.kode_kab
         LEFT JOIN kecamatan kec ON kec.kode_kec = lok.kode_kec
         LEFT JOIN nagari n ON n.kode_nag = lok.kode_nag
         LEFT JOIN detail_laporan_sd dsd ON dsd.laporan_id = l.laporan_id
         LEFT JOIN klasifikasi kl ON kl.klasifikasi_id = dsd.klasifikasi_id
         LEFT JOIN "user" u ON u.nik = dsd.nik
         WHERE l.laporan_id = :id`,
        { replacements: { id: laporan_id }, type: sequelize.QueryTypes.SELECT }
      );
      if (sdInfo) {
        const tanggalSD = sdInfo.tanggal ? new Date(sdInfo.tanggal).toLocaleDateString("id-ID",{day:"2-digit",month:"long",year:"numeric"}) : "-";
        const lokasiSD = [sdInfo.nama_nagari, sdInfo.nama_kecamatan ? "Kec. "+sdInfo.nama_kecamatan : null, sdInfo.nama_kabkota].filter(Boolean).join(", ");
        const html = `<!DOCTYPE html>
<html><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:32px 0">
  <tr><td align="center">
    <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:10px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08)">
      <!-- Header -->
      <tr><td style="background:#233897;padding:28px 32px">
        <p style="margin:0;font-size:11px;color:rgba(255,255,255,0.6);text-transform:uppercase;letter-spacing:1px">SITIMDU — Kesbangpol Provinsi Sumatera Barat</p>
        <h1 style="margin:8px 0 0;font-size:22px;color:#ffffff;font-weight:700">Laporan Situasi Daerah Baru</h1>
        <p style="margin:4px 0 0;font-size:15px;color:rgba(255,255,255,0.85)">Notifikasi laporan baru masuk ke sistem</p>
      </td></tr>
      <!-- Body -->
      <tr><td style="padding:32px">
        <p style="margin:0 0 24px;font-size:14px;color:#374151">Laporan situasi daerah baru telah masuk ke sistem dan memerlukan validasi:</p>
        <!-- Info Table -->
        <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e5e7eb;border-radius:8px;overflow:hidden">
          <tr style="background:#f9fafb">
            <td style="padding:12px 16px;font-size:12px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:0.5px;width:35%;border-bottom:1px solid #e5e7eb">Judul Laporan</td>
            <td style="padding:12px 16px;font-size:14px;font-weight:700;color:#111827;border-bottom:1px solid #e5e7eb">${sdInfo.judul_laporan}</td>
          </tr>
          <tr>
            <td style="padding:12px 16px;font-size:12px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:0.5px;border-bottom:1px solid #e5e7eb">Klasifikasi</td>
            <td style="padding:12px 16px;font-size:14px;color:#374151;border-bottom:1px solid #e5e7eb">${sdInfo.nama_klasifikasi || "-"}</td>
          </tr>
          <tr style="background:#f9fafb">
            <td style="padding:12px 16px;font-size:12px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:0.5px;border-bottom:1px solid #e5e7eb">Lokasi</td>
            <td style="padding:12px 16px;font-size:14px;color:#374151;border-bottom:1px solid #e5e7eb">${lokasiSD || "-"}</td>
          </tr>
          <tr>
            <td style="padding:12px 16px;font-size:12px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:0.5px;border-bottom:1px solid #e5e7eb">Tanggal Kejadian</td>
            <td style="padding:12px 16px;font-size:14px;color:#374151;border-bottom:1px solid #e5e7eb">${tanggalSD}</td>
          </tr>
          <tr style="background:#f9fafb">
            <td style="padding:12px 16px;font-size:12px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:0.5px">Dilaporkan Oleh</td>
            <td style="padding:12px 16px;font-size:14px;color:#374151">${sdInfo.nama_fkdm || "-"}</td>
          </tr>
        </table>
        <!-- CTA -->
        <div style="margin-top:28px;padding:20px;background:#eff6ff;border-radius:8px;border-left:4px solid #233897">
          <p style="margin:0;font-size:13px;color:#1e3a8a">Silakan login ke sistem SITIMDU untuk meninjau dan memvalidasi laporan ini.</p>
        </div>
      </td></tr>
      <!-- Footer -->
      <tr><td style="padding:20px 32px;background:#f9fafb;border-top:1px solid #e5e7eb">
        <p style="margin:0;font-size:12px;color:#9ca3af;text-align:center">Email ini dikirim otomatis oleh sistem SITIMDU &mdash; Kesbangpol Provinsi Sumatera Barat</p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body></html>`;
        await emailKeSemuaAdmin("Laporan Situasi Daerah Baru: " + sdInfo.judul_laporan, html);
      }
    } catch(e) { console.error("Gagal kirim email early warning SD:", e.message); }
    await notifKeSemuaAdmin('laporan_sd_baru', 'Laporan SD baru masuk', `Laporan SD "${judul_laporan}" telah dikirim oleh FKDM (${nama_kab}).`, '/situasi-daerah');


    try {
      const { emitToRole, emitToAll } = require('../socket');
      emitToRole('admin', 'notification:received', {
        id: `notif-${Date.now()}`,
        type: 'laporan_sd_baru',
        title: '📊 Laporan SD Baru',
        message: `Laporan SD "${judul_laporan}" telah dikirim oleh FKDM (${nama_kab}).`,
        laporanId: laporan_id,
        timestamp: new Date().toISOString(),
        actionRequired: true
      });
      emitToAll('laporan_sd_baru', { laporan_id });
    } catch (e) {}

    return res.status(201).json({ success: true, message: 'Laporan SD berhasil dibuat', data: { laporan_id, lokasi_id } });
  } catch (err) {
    try { await t.rollback(); } catch {}
    console.error('createLaporanSd error:', err);
    return res.status(500).json({ success: false, message: 'Gagal membuat laporan', error: process.env.NODE_ENV === 'development' ? err.message : undefined });
  }
};

const updateLaporanSd = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { id } = req.params;
    const [laporan] = await sequelize.query(
      `SELECT laporan_id, status_validasi FROM laporan WHERE laporan_id = :id AND jenis_laporan = 'situasi_daerah'`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT, transaction: t }
    );

        if (!laporan) { await t.rollback(); return res.status(404).json({ success: false, message: 'Laporan tidak ditemukan' }); }
        // SD tidak ada validasi - FKDM boleh edit kapanpun
        // SD tidak ada validasi — FKDM boleh edit kapanpun
    const { judul_laporan, tanggal, klasifikasi_id, deskripsi_laporan, catatan, kerawanan } = req.body;
    const laporanUpdates = []; const laporanRepl = { id };

    if (judul_laporan !== undefined) { laporanUpdates.push('judul_laporan = :judul_laporan'); laporanRepl.judul_laporan = judul_laporan; }
    if (tanggal !== undefined)       { laporanUpdates.push('tanggal = :tanggal');              laporanRepl.tanggal = tanggal; }
    if (kerawanan !== undefined)     { laporanUpdates.push('kerawanan = :kerawanan');          laporanRepl.kerawanan = kerawanan; }

    if (laporanUpdates.length > 0) {
      laporanUpdates.push('updated_at = NOW()');
      await sequelize.query(`UPDATE laporan SET ${laporanUpdates.join(', ')} WHERE laporan_id = :id`, { replacements: laporanRepl, transaction: t });
    }

    const detailUpdates = []; const detailRepl = { id };
    if (klasifikasi_id !== undefined)    { detailUpdates.push('klasifikasi_id = :klasifikasi_id');       detailRepl.klasifikasi_id = klasifikasi_id; }
    if (deskripsi_laporan !== undefined) { detailUpdates.push('deskripsi_laporan = :deskripsi_laporan'); detailRepl.deskripsi_laporan = deskripsi_laporan; }
    if (catatan !== undefined)           { detailUpdates.push('catatan = :catatan');                      detailRepl.catatan = catatan; }

    if (detailUpdates.length > 0) {
      await sequelize.query(`UPDATE detail_laporan_sd SET ${detailUpdates.join(', ')} WHERE laporan_id = :id`, { replacements: detailRepl, transaction: t });
    }

    await t.commit();
    return res.json({ success: true, message: 'Laporan berhasil diperbarui' });
  } catch (err) {
    try { await t.rollback(); } catch {}
    console.error('updateLaporanSd error:', err);
    return res.status(500).json({ success: false, message: 'Gagal memperbarui laporan' });
  }
};

const deleteLaporanSd = async (req, res) => {
  try {
    const { id } = req.params;
    const [row] = await sequelize.query(
      `SELECT l.laporan_id, l.judul_laporan FROM laporan l WHERE l.laporan_id = :id AND l.jenis_laporan = 'situasi_daerah'`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT }
    );
    if (!row) return res.status(404).json({ success: false, message: 'Laporan tidak ditemukan' });
    await sequelize.query(`DELETE FROM laporan WHERE laporan_id = :id`, { replacements: { id } });
    return res.json({ success: true, message: 'Laporan berhasil dihapus' });
  } catch (err) {
    console.error('deleteLaporanSd error:', err);
    return res.status(500).json({ success: false, message: 'Gagal menghapus laporan' });
  }
};

const validateLaporanSd = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { id } = req.params;
    const { status_validasi, feedback_admin } = req.body;

    if (!['diterima', 'ditolak'].includes(status_validasi)) {
      await t.rollback();
      return res.status(400).json({ success: false, message: "status_validasi harus 'diterima' atau 'ditolak'" });
    }

    const [laporan] = await sequelize.query(
      `SELECT l.laporan_id, l.status_validasi, l.judul_laporan, dsd.nik AS created_by_nik
       FROM laporan l
       LEFT JOIN detail_laporan_sd dsd ON dsd.laporan_id = l.laporan_id
       WHERE l.laporan_id = :id AND l.jenis_laporan = 'situasi_daerah'`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT, transaction: t }
    );

    if (!laporan) { await t.rollback(); return res.status(404).json({ success: false, message: 'Laporan tidak ditemukan' }); }
    if (laporan.status_validasi !== 'belum_divalidasi') { await t.rollback(); return res.status(400).json({ success: false, message: 'Laporan sudah divalidasi sebelumnya' }); }

    await sequelize.query(
      `UPDATE laporan SET status_validasi = :status_validasi, feedback_admin = :feedback_admin, updated_at = NOW() WHERE laporan_id = :id`,
      { replacements: { id, status_validasi, feedback_admin: feedback_admin || null }, transaction: t }
    );
    await t.commit();
    const [lokRow] = await sequelize.query(
      `SELECT lok.kode_kab FROM lokasi lok JOIN laporan l ON l.lokasi_id = lok.lokasi_id WHERE l.laporan_id = :id LIMIT 1`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT }
    );
    const kode_kab_val = lokRow?.kode_kab;
    const [kabRow] = await sequelize.query(
      `SELECT nama_kabkota FROM kabupaten_kota WHERE kode_kab = :kode_kab LIMIT 1`,
      { replacements: { kode_kab: kode_kab_val }, type: sequelize.QueryTypes.SELECT }
    );
    const nama_kab = kabRow?.nama_kabkota || kode_kab_val || '-';

    // FIX: pesan selalu sebut judul laporan, feedback jadi catatan tambahan
    const pesanNotif = `Laporan "${laporan.judul_laporan}" telah ${status_validasi}.${feedback_admin ? ` Catatan: ${feedback_admin}` : ''}`;

    if (laporan.created_by_nik) {
      insertNotif(
        laporan.created_by_nik,
        'validasi_sd',
        `Laporan SD ${status_validasi === 'diterima' ? 'Diterima' : 'Ditolak'}`,
        pesanNotif,
        `/situasi-daerah/${id}`
      );
    }

    try {
      const { emitToUser } = require('../socket');
      if (laporan.created_by_nik) {
        emitToUser(laporan.created_by_nik, 'notification:received', {
          id: `notif-${Date.now()}`,
          type: 'validasi_sd',
          title: `📊 Laporan SD ${status_validasi === 'diterima' ? '✅ Diterima' : '❌ Ditolak'}`,
          message: pesanNotif,
          laporanId: id,
          validationStatus: status_validasi,
          timestamp: new Date().toISOString()
        });
      }
    } catch (e) {}

    return res.json({ success: true, message: `Laporan berhasil ${status_validasi}` });
  } catch (err) {
    try { await t.rollback(); } catch {}
    console.error('validateLaporanSd error:', err);
    return res.status(500).json({ success: false, message: 'Gagal memvalidasi laporan' });
  }
};

const uploadFilePendukung = async (req, res) => {
  try {
    const { id } = req.params;
    const files = Array.isArray(req.files) ? req.files : [];
    if (!files.length) return res.status(400).json({ success: false, message: 'Tidak ada file diunggah' });

    const [row] = await sequelize.query(
      `SELECT laporan_id FROM laporan WHERE laporan_id = :id AND jenis_laporan = 'situasi_daerah'`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT }
    );
    if (!row) return res.status(404).json({ success: false, message: 'Laporan tidak ditemukan' });

    // SD tidak punya konsep ditutup, boleh upload kapan saja selama laporan ada
    const created = [];
    for (const f of files) {
      const result = await sequelize.query(
        `INSERT INTO file_pendukung (file_id, laporan_id, nama_file, path_file, tipe_file, ukuran_file)
         VALUES (gen_random_uuid()::text, :laporan_id, :nama, :path, :tipe, :ukuran) RETURNING *`,
        { replacements: { laporan_id: id, nama: f.originalname || f.filename, path: 'uploads/pendukung/' + require('path').basename(f.path), tipe: f.mimetype || null, ukuran: typeof f.size === 'number' ? f.size : null }, type: sequelize.QueryTypes.INSERT }
      );
      const inserted = result[0]?.[0] || result[0];
      if (inserted) {
        const relativePath = path.relative(path.join(__dirname, '..'), inserted.path_file || '').replace(/\\/g, '/');
        created.push({ ...inserted, url: '/' + relativePath });
      }
    }

    // Notifikasi penambahan lampiran SD
    const uploaderNik2 = req.user?.nik;
    const uploaderRole2 = req.user?.role;
    const judulSd = row?.judul_laporan || 'Laporan SD';
    const [sdDetail] = await sequelize.query(
      `SELECT dsd.nik AS created_by_nik, lok.kode_kab FROM detail_laporan_sd dsd JOIN laporan l ON l.laporan_id = dsd.laporan_id JOIN lokasi lok ON lok.lokasi_id = l.lokasi_id WHERE dsd.laporan_id = :id`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT }
    );
    const pesanNotifSd = `Lampiran baru ditambahkan pada laporan SD "${judulSd}".`;
    if (uploaderRole2 === 'admin') {
      if (sdDetail?.created_by_nik) insertNotif(sdDetail.created_by_nik, 'laporan_updated', 'Lampiran Baru Ditambahkan', pesanNotifSd, `/situasi-daerah/${id}`);
    } else {
      await notifKeSemuaAdmin('laporan_updated', 'Lampiran Baru Ditambahkan', pesanNotifSd, `/situasi-daerah/`);
    }

        // response sudah dikirim di atas
  } catch (err) {
    console.error('uploadFilePendukung error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengunggah file' });
  }
};

const getSummaryLaporanSd = async (req, res) => {
  try {
    const nik = req.user?.nik || null;
    const kodeKab = await getKodeKabByNik(nik);
    if (!kodeKab) return res.json({ success: true, data: { total: 0, diterima: 0, belum_valid: 0, ditolak: 0 } });
    const [row] = await sequelize.query(
      `SELECT COUNT(l.laporan_id)::int AS total,
              COUNT(l.laporan_id) FILTER (WHERE l.status_validasi = 'diterima')::int AS diterima,
              COUNT(l.laporan_id) FILTER (WHERE l.status_validasi = 'belum_divalidasi')::int AS belum_valid
       FROM laporan l
       LEFT JOIN lokasi lok ON lok.lokasi_id = l.lokasi_id
       WHERE l.jenis_laporan = 'situasi_daerah' AND lok.kode_kab = :kode_kab`,
      { replacements: { kode_kab: kodeKab }, type: sequelize.QueryTypes.SELECT }
    );
    const total = row?.total || 0;
    const diterima = row?.diterima || 0;
    const belum_valid = row?.belum_valid || 0;
    return res.json({ success: true, data: { total, diterima, belum_valid, ditolak: total - diterima - belum_valid } });
  } catch (err) {
    console.error('getSummaryLaporanSd error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengambil ringkasan' });
  }
};

module.exports = {
  getAllLaporanSd,
  getSummaryLaporanSd,
  getLaporanSdById,
  createLaporanSd,
  updateLaporanSd,
  deleteLaporanSd,
  validateLaporanSd,
  uploadFilePendukung,
};
