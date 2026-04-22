
// --- SLA CHECK: 30 hari warning, 60 hari force close -------------------------
const checkAndEnforceSLA = async (laporanId) => {
  try {
    const [detail] = await sequelize.query(
      `SELECT dpk.laporan_id, dpk.selesai_at, dpk.last_operator_activity_at,
              dpk.created_by_nik, l.judul_laporan,
              (SELECT MAX(it.created_at) FROM instruksi_tindaklanjut it WHERE it.laporan_id = dpk.laporan_id) AS last_instruksi_at
       FROM detail_laporan_pk dpk
       JOIN laporan l ON l.laporan_id = dpk.laporan_id
       WHERE dpk.laporan_id = :laporanId AND dpk.selesai_at IS NULL`,
      { replacements: { laporanId }, type: sequelize.QueryTypes.SELECT }
    );
    if (!detail) return;

    const lastActivity = detail.last_operator_activity_at || detail.last_instruksi_at;
    if (!lastActivity) return;

    const now = new Date();
    const diffDays = Math.floor((now - new Date(lastActivity)) / (1000 * 60 * 60 * 24));

    if (diffDays >= 60) {
      // Force close
      await sequelize.query(
        `UPDATE detail_laporan_pk SET selesai_at = NOW() WHERE laporan_id = :laporanId AND selesai_at IS NULL`,
        { replacements: { laporanId } }
      );

      await notifKeSemuaAdmin('force_close', 'Laporan Ditutup Otomatis',
        `Laporan "${detail.judul_laporan}" ditutup otomatis karena tidak ada aktivitas selama 60 hari.`,
        `/admin/laporan/${laporanId}`
      );
      console.log(`[SLA] Force close laporan ${laporanId} setelah ${diffDays} hari`);
    } else if (diffDays >= 30) {
      // Kirim warning notifikasi ke operator
      try {
        // Cek apakah sudah ada warning dalam 24 jam terakhir
        const [existingWarning] = await sequelize.query(
          `SELECT 1 FROM notifikasi WHERE nik = :nik AND tipe = 'sla_warning' 
            AND link_target = :link AND created_at > NOW() - INTERVAL '24 hours' LIMIT 1`,
          { replacements: { nik: detail.created_by_nik, link: `/potensi-konflik/${laporanId}` }, type: sequelize.QueryTypes.SELECT }
        );
        if (!existingWarning) {
          await sequelize.query(
            `INSERT INTO notifikasi (notif_id, nik, tipe, judul, pesan, link_target, is_read, created_at)
             VALUES (gen_random_uuid()::text, :nik, 'sla_warning', 'Peringatan Tindak Lanjut',
             :pesan, :link, FALSE, NOW())`,
            { replacements: {
              nik: detail.created_by_nik,
              pesan: `Laporan "${detail.judul_laporan}" belum ada update hasil tindak lanjut selama ${diffDays} hari. Segera upload hasil tindak lanjut.`,
              link: `/potensi-konflik/${laporanId}`
            }}
          );
        }
      } catch(e) { console.error('SLA warning notif error:', e.message); }
      console.log(`[SLA] Warning laporan ${laporanId} setelah ${diffDays} hari`);
    }
  } catch(e) { console.error('checkAndEnforceSLA error:', e.message); }
};

exports.checkAndEnforceSLA = checkAndEnforceSLA;

'use strict';
const { sequelize } = require('../models');
const { emitToAll, emitToUser, emitToRole } = require('../socket');

const getNikFromToken = (req) => req.user?.nik || null;

const getKodeKabByNik = async (nik) => {
  const [row] = await sequelize.query(
    'SELECT kode_kab FROM kabupaten_kota_user WHERE nik = :nik LIMIT 1',
    { replacements: { nik }, type: sequelize.QueryTypes.SELECT }
  );
  return row?.kode_kab || null;
};

const emailKeSemuaAdmin = require('../utils/emailAdmin');
const sendEmail = require('../utils/sendEmail');

const notifKeSemuaAdmin = async (tipe, judul, pesan, link) => {
  try {
    const rows = await sequelize.query(
      `SELECT u.nik FROM "user" u WHERE u.role_type = 'admin' AND u.status_akun = true`,
      { type: sequelize.QueryTypes.SELECT }
    );
    for (const r of rows) {
      await sequelize.query(
        `INSERT INTO notifikasi (notif_id, nik, tipe, judul, pesan, link_target) VALUES (gen_random_uuid()::text, :nik, :tipe, :judul, :pesan, :link)`,
        { replacements: { nik: r.nik, tipe, judul, pesan, link: link || null } }
      );
    }
  } catch (e) { console.error('notifKeSemuaAdmin error:', e.message); }
};

const createLaporanPk = async (req, res) => {
  try {
    const nik = getNikFromToken(req);
    const { judul_laporan, tanggal, kerawanan, jenis_potensi_id, kronologis, pihak_berkonflik, upaya_penyelesaian, rekomendasi_pelapor, pelapor, kode_kab, kode_kec, kode_nag, latitude, longitude, alamat_lengkap } = req.body;
    if (!judul_laporan || !tanggal || !kerawanan) return res.status(400).json({ success: false, message: 'judul_laporan, tanggal, kerawanan wajib diisi' });
    const [kecRow] = await sequelize.query(
      `SELECT kode_prov FROM kecamatan WHERE kode_kec = :kode_kec LIMIT 1`,
      { replacements: { kode_kec: kode_kec || null }, type: sequelize.QueryTypes.SELECT }
    );
    const kode_prov = kecRow?.kode_prov || null;
    const [lokasi] = await sequelize.query(
      `INSERT INTO lokasi (lokasi_id, kode_prov, kode_kab, kode_kec, kode_nag, latitude, longitude, alamat_lengkap) VALUES (gen_random_uuid()::text, :kode_prov, :kode_kab, :kode_kec, :kode_nag, :latitude, :longitude, :alamat_lengkap) RETURNING lokasi_id`,
      { replacements: { kode_prov, kode_kab: kode_kab || null, kode_kec: kode_kec || null, kode_nag: kode_nag || null, latitude: latitude || null, longitude: longitude || null, alamat_lengkap: alamat_lengkap || null }, type: sequelize.QueryTypes.INSERT }
    );
          const lokasi_id = Array.isArray(lokasi) ? lokasi[0]?.lokasi_id : lokasi?.lokasi_id;
    const [laporan] = await sequelize.query(
      `INSERT INTO laporan (laporan_id, jenis_laporan, judul_laporan, tanggal, kerawanan, lokasi_id, status_validasi, created_at, updated_at) VALUES (gen_random_uuid()::text, 'potensi_konflik', :judul_laporan, :tanggal, :kerawanan, :lokasi_id, 'belum_divalidasi', NOW(), NOW()) RETURNING laporan_id`,
      { replacements: { judul_laporan, tanggal, kerawanan, lokasi_id }, type: sequelize.QueryTypes.INSERT }
    );
          const laporan_id = Array.isArray(laporan) ? laporan[0]?.laporan_id : laporan?.laporan_id;
    await sequelize.query(
      `INSERT INTO detail_laporan_pk (laporan_id, created_by_nik, jenis_potensi_id, kronologis, pihak_berkonflik, upaya_penyelesaian, rekomendasi_pelapor, pelapor, approval_status) VALUES (:laporan_id, :nik, :jenis_potensi_id, :kronologis, :pihak_berkonflik, :upaya_penyelesaian, :rekomendasi_pelapor, :pelapor, 'menunggu')`,
      { replacements: { laporan_id, nik, jenis_potensi_id: jenis_potensi_id || null, kronologis: kronologis || null, pihak_berkonflik: pihak_berkonflik || null, upaya_penyelesaian: upaya_penyelesaian || null, rekomendasi_pelapor: rekomendasi_pelapor || null, pelapor: pelapor || null } }
    );
    try {
      const [kabRow] = await sequelize.query(
        'SELECT nama_kabkota FROM kabupaten_kota WHERE kode_kab = :kode_kab LIMIT 1',
        { replacements: { kode_kab: kode_kab || null }, type: sequelize.QueryTypes.SELECT }
      );
      const namaKab = kabRow?.nama_kabkota || 'Tidak diketahui';
      // Email early warning ke admin
      try {
        const [laporanInfo] = await sequelize.query(
          `SELECT l.judul_laporan, l.tanggal, l.kerawanan, kab.nama_kabkota,
                  kec.nama_kecamatan, n.nama_nagari, jp.nama_potensi,
                  u.nama AS nama_operator
           FROM laporan l
           LEFT JOIN lokasi lok ON lok.lokasi_id = l.lokasi_id
           LEFT JOIN kabupaten_kota kab ON kab.kode_kab = lok.kode_kab
           LEFT JOIN kecamatan kec ON kec.kode_kec = lok.kode_kec
           LEFT JOIN nagari n ON n.kode_nag = lok.kode_nag
           LEFT JOIN detail_laporan_pk dpk ON dpk.laporan_id = l.laporan_id
           LEFT JOIN jenis_potensi jp ON jp.jenis_potensi_id = dpk.jenis_potensi_id
           LEFT JOIN "user" u ON u.nik = dpk.created_by_nik
           WHERE l.laporan_id = :id`,
              { replacements: { id: laporan_id }, type: sequelize.QueryTypes.SELECT }
        );
        if (laporanInfo) {
          const kerColor = laporanInfo.kerawanan === "tinggi" ? "#dc2626" : laporanInfo.kerawanan === "sedang" ? "#d97706" : "#16a34a";
          const kerBg = laporanInfo.kerawanan === "tinggi" ? "#fee2e2" : laporanInfo.kerawanan === "sedang" ? "#fef3c7" : "#f0fdf4";
          const tanggalPK = laporanInfo.tanggal ? new Date(laporanInfo.tanggal).toLocaleDateString("id-ID",{day:"2-digit",month:"long",year:"numeric"}) : "-";
          const lokasiPK = [laporanInfo.nama_nagari, laporanInfo.nama_kecamatan ? "Kec. "+laporanInfo.nama_kecamatan : null, laporanInfo.nama_kabkota].filter(Boolean).join(", ");
          const html = `<!DOCTYPE html>
<html><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:32px 0">
  <tr><td align="center">
    <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:10px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08)">
      <tr><td style="background:#233897;padding:28px 32px">
        <p style="margin:0;font-size:11px;color:rgba(255,255,255,0.6);text-transform:uppercase;letter-spacing:1px">SITIMDU — Kesbangpol Provinsi Sumatera Barat</p>
        <h1 style="margin:8px 0 0;font-size:22px;color:#ffffff;font-weight:700">Laporan Potensi Konflik Baru</h1>
        <p style="margin:4px 0 0;font-size:15px;color:rgba(255,255,255,0.85)">Notifikasi laporan baru masuk ke sistem</p>
      </td></tr>
      <tr><td style="padding:32px">
        <p style="margin:0 0 24px;font-size:14px;color:#374151">Laporan potensi konflik baru telah masuk ke sistem dan memerlukan persetujuan serta validasi:</p>
        <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e5e7eb;border-radius:8px;overflow:hidden">
          <tr style="background:#f9fafb">
            <td style="padding:12px 16px;font-size:12px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:0.5px;width:35%;border-bottom:1px solid #e5e7eb">Judul Laporan</td>
            <td style="padding:12px 16px;font-size:14px;font-weight:700;color:#111827;border-bottom:1px solid #e5e7eb">${laporanInfo.judul_laporan}</td>
          </tr>
          <tr>
            <td style="padding:12px 16px;font-size:12px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:0.5px;border-bottom:1px solid #e5e7eb">Jenis Potensi</td>
            <td style="padding:12px 16px;font-size:14px;color:#374151;border-bottom:1px solid #e5e7eb">${laporanInfo.nama_potensi || "-"}</td>
          </tr>
          <tr style="background:#f9fafb">
            <td style="padding:12px 16px;font-size:12px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:0.5px;border-bottom:1px solid #e5e7eb">Tingkat Kerawanan</td>
            <td style="padding:12px 16px;border-bottom:1px solid #e5e7eb"><span style="background:${kerBg};color:${kerColor};padding:4px 12px;border-radius:99px;font-weight:700;font-size:12px;display:inline-block">${(laporanInfo.kerawanan||"-").charAt(0).toUpperCase()+(laporanInfo.kerawanan||"-").slice(1)}</span></td>
          </tr>
          <tr>
            <td style="padding:12px 16px;font-size:12px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:0.5px;border-bottom:1px solid #e5e7eb">Lokasi</td>
            <td style="padding:12px 16px;font-size:14px;color:#374151;border-bottom:1px solid #e5e7eb">${lokasiPK || "-"}</td>
          </tr>
          <tr style="background:#f9fafb">
            <td style="padding:12px 16px;font-size:12px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:0.5px;border-bottom:1px solid #e5e7eb">Tanggal Kejadian</td>
            <td style="padding:12px 16px;font-size:14px;color:#374151;border-bottom:1px solid #e5e7eb">${tanggalPK}</td>
          </tr>
          <tr>
            <td style="padding:12px 16px;font-size:12px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:0.5px">Dilaporkan Oleh</td>
            <td style="padding:12px 16px;font-size:14px;color:#374151">${laporanInfo.nama_operator || "-"}</td>
          </tr>
        </table>
        <div style="margin-top:28px;padding:20px;background:#fff7ed;border-radius:8px;border-left:4px solid #f59e0b">
          <p style="margin:0;font-size:13px;color:#92400e;font-weight:600">?? Laporan ini memerlukan persetujuan Kepala Kesbangpol dan validasi Admin.</p>
        </div>
        <div style="margin-top:12px;padding:20px;background:#eff6ff;border-radius:8px;border-left:4px solid #233897">
          <p style="margin:0;font-size:13px;color:#1e3a8a">Silakan login ke sistem SITIMDU untuk meninjau laporan ini.</p>
        </div>
      </td></tr>
      <tr><td style="padding:20px 32px;background:#f9fafb;border-top:1px solid #e5e7eb">
        <p style="margin:0;font-size:12px;color:#9ca3af;text-align:center">Email ini dikirim otomatis oleh sistem SITIMDU &mdash; Kesbangpol Provinsi Sumatera Barat</p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body></html>`;
          emailKeSemuaAdmin("Laporan Potensi Konflik Baru: " + laporanInfo.judul_laporan, html);

          // Kirim email ke kepala kabupaten yang bersangkutan
          try {
            const [kepalaRow] = await sequelize.query(
              `SELECT u.email, u.nama FROM "user" u
               JOIN kabupaten_kota_user kku ON kku.nik = u.nik
               WHERE kku.kode_kab = :kode_kab AND kku.jabatan = 'kepala' AND u.status_akun = true AND u.email IS NOT NULL
               LIMIT 1`,
              { replacements: { kode_kab: kode_kab || null }, type: sequelize.QueryTypes.SELECT }
            );
            if (kepalaRow?.email) {
              sendEmail({
                email: kepalaRow.email,
                subject: "Laporan Potensi Konflik Baru: " + laporanInfo.judul_laporan,
                message: html,
              });
            }
          } catch(e2) { console.error("Gagal kirim email ke kepala:", e2.message); }
        }
      } catch(e) { console.error("Gagal kirim email early warning PK:", e.message); }
      notifKeSemuaAdmin('laporan_pk_baru', 'Laporan Potensi Konflik Baru', `Laporan Potensi Konflik "${judul_laporan}" telah dikirim oleh Operator (${namaKab}).`, `/admin/laporan/${laporan_id}`);
    } catch(e) { console.error('notif pk error:', e.message); }
    try {
      const kepalaRows = await sequelize.query(
        `SELECT kbu.nik FROM kabupaten_kota_user kbu WHERE kbu.kode_kab = :kode_kab AND kbu.jabatan = 'kepala'`,
        { replacements: { kode_kab: kode_kab || null }, type: sequelize.QueryTypes.SELECT }
      );
      for (const k of kepalaRows) {
        await sequelize.query(
          `INSERT INTO notifikasi (notif_id, nik, tipe, judul, pesan, link_target) VALUES (gen_random_uuid()::text, :nik, 'laporan_pk_baru', 'Laporan PK Baru Menunggu Persetujuan', :pesan, :link)`,
          { replacements: { nik: k.nik, pesan: `Laporan "${judul_laporan}" menunggu persetujuan Anda`, link: `/potensi-konflik/${laporan_id}` } }
        );
      }
    } catch(e) { console.error('notif kepala error:', e.message); }
    emitToAll('laporan_pk_baru', { laporan_id });
    return res.status(201).json({ success: true, message: 'Laporan berhasil dibuat', data: { laporan_id } });
  } catch (err) {
    console.error('createLaporanPk error:', err);
    return res.status(500).json({ success: false, message: 'Gagal membuat laporan', error: err.message });
  }
};

// Get all LaporanPK with pagination and filters
const getAllLaporanPk = async (req, res) => {
  try {
    const nik = getNikFromToken(req);
    const role = req.user?.role || '';
    const isKabUser = role === 'kabkota';
    const { page = 1, limit = 10, status_validasi, kerawanan, search, from, to } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    const conditions = [`l.jenis_laporan = 'potensi_konflik'`];
    const replacements = {};
    if (isKabUser) {
      const kodeKab = await getKodeKabByNik(nik);
      if (!kodeKab) return res.json({ success: true, data: [], pagination: { total: 0, page: 1, totalPages: 0 } });
      conditions.push('lok.kode_kab = :kode_kab');
      replacements.kode_kab = kodeKab;
    }
    if (status_validasi) { conditions.push('l.status_validasi = :status_validasi'); replacements.status_validasi = status_validasi; }
    if (kerawanan)       { conditions.push('l.kerawanan = :kerawanan');              replacements.kerawanan = kerawanan; }
    if (search?.trim())  { conditions.push('l.judul_laporan ILIKE :search');         replacements.search = `%${search.trim()}%`; }
    if (from)            { conditions.push('l.tanggal >= :from');                    replacements.from = from; }
    if (to)              { conditions.push('l.tanggal <= :to'); replacements.to = to; }
    if (req.query.jenis_potensi_id) { conditions.push('dpk.jenis_potensi_id = :jenis_potensi_id'); replacements.jenis_potensi_id = req.query.jenis_potensi_id; }
    const whereClause = conditions.join(' AND ');
    const baseJoin = `FROM laporan l
      JOIN lokasi lok ON lok.lokasi_id = l.lokasi_id
      LEFT JOIN detail_laporan_pk dpk ON dpk.laporan_id = l.laporan_id
      LEFT JOIN jenis_potensi jp ON jp.jenis_potensi_id = dpk.jenis_potensi_id
      LEFT JOIN nagari n ON n.kode_nag = lok.kode_nag
      LEFT JOIN kecamatan kec ON kec.kode_kec = lok.kode_kec
      LEFT JOIN kabupaten_kota kab ON kab.kode_kab = lok.kode_kab`;
    const [countRow] = await sequelize.query(
      `SELECT COUNT(DISTINCT l.laporan_id)::int AS total ${baseJoin} WHERE ${whereClause}`,
      { replacements, type: sequelize.QueryTypes.SELECT }
    );
    const total = countRow?.total || 0;
    const rows = await sequelize.query(
      `SELECT * FROM (SELECT DISTINCT ON (l.laporan_id)
         l.laporan_id, l.judul_laporan, l.tanggal, l.kerawanan, l.status_validasi,
         l.feedback_admin, l.created_at, l.updated_at,
         dpk.approval_by_nik, dpk.created_by_nik, dpk.jenis_potensi_id, jp.nama_potensi,
         dpk.approval_status, dpk.approved_at, dpk.selesai_at,
         dpk.kronologis, dpk.pihak_berkonflik, dpk.upaya_penyelesaian, dpk.rekomendasi_pelapor,
         lok.lokasi_id, lok.latitude, lok.longitude, lok.alamat_lengkap,
         n.nama_nagari, kec.nama_kecamatan, kab.nama_kabkota,
         lok.kode_kab, lok.kode_kec, lok.kode_nag
       ${baseJoin} WHERE ${whereClause}
           ORDER BY l.laporan_id, l.created_at DESC) sub
           ORDER BY sub.created_at DESC LIMIT ${parseInt(limit)} OFFSET ${parseInt(offset)}`,
      { replacements, type: sequelize.QueryTypes.SELECT }
    );
    return res.json({ success: true, data: rows, pagination: { total, page: parseInt(page), totalPages: Math.ceil(total / parseInt(limit)) || 1 } });
  } catch (err) {
    console.error('getAllLaporanPk error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengambil data laporan', error: err.message });
  }
};

const getLaporanPkById = async (req, res) => {
  try {
    console.log('=== getLaporanPkById CALLED, id:', req.params.id, '===');
    const { id } = req.params;
        if (!id || id.trim() === "") {
          return res.status(400).json({ success: false, message: "ID laporan tidak valid" });
        }
        const [laporan] = await sequelize.query(
      `SELECT l.*, lok.latitude, lok.longitude, lok.alamat_lengkap, lok.kode_kab, lok.kode_kec, lok.kode_nag,
         n.nama_nagari, kec.nama_kecamatan, kab.nama_kabkota
       FROM laporan l
       JOIN lokasi lok ON lok.lokasi_id = l.lokasi_id
       LEFT JOIN nagari n ON n.kode_nag = lok.kode_nag
       LEFT JOIN kecamatan kec ON kec.kode_kec = lok.kode_kec
       LEFT JOIN kabupaten_kota kab ON kab.kode_kab = lok.kode_kab
       WHERE l.laporan_id = :id`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT }
    );
    if (!laporan) return res.status(404).json({ success: false, message: 'Laporan tidak ditemukan' });
    // SLA check setiap kali laporan dibuka
    if (laporan.jenis_laporan === 'potensi_konflik' && !laporan.selesai_at) {
      checkAndEnforceSLA(laporan.laporan_id).catch(e => console.error('SLA check error:', e.message));
    }
    if (req.user?.role === 'kabkota') {
      const kodeKab = await getKodeKabByNik(req.user.nik);
      if (kodeKab && laporan.kode_kab !== kodeKab) return res.status(403).json({ success: false, message: 'Tidak memiliki akses ke laporan ini' });
    }
    let detail = [];
    try {
      [detail] = await sequelize.query(
        `SELECT dpk.*, jp.nama_potensi, u_kepala.nama AS nama_kepala, u_operator.nama AS pelapor
         FROM detail_laporan_pk dpk
         LEFT JOIN jenis_potensi jp ON jp.jenis_potensi_id = dpk.jenis_potensi_id
         LEFT JOIN "user" u_kepala ON u_kepala.nik = dpk.approval_by_nik
         LEFT JOIN "user" u_operator ON u_operator.nik = dpk.created_by_nik
         WHERE dpk.laporan_id = :fullId`,
        { replacements: { fullId: laporan.laporan_id }, type: sequelize.QueryTypes.SELECT }
      );
    } catch(detailErr) {
      console.error('DEBUG detail query error:', detailErr.message);
    }
    const files = await sequelize.query(
      `SELECT file_id, laporan_id, nama_file, path_file, tipe_file, ukuran_file FROM file_pendukung WHERE laporan_id = :id`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT }
    );
    const instruksiList = await sequelize.query(
      `SELECT it.instruksi_id, it.laporan_id, it.nik, it.tindak_lanjut, it.tindak_lanjut_custom, it.deskripsi_tindakan, it.created_at, u.nama AS nama_admin,
         COALESCE(json_agg(json_build_object('file_id', ftl.file_id, 'nama_file', ftl.nama_file, 'path_file', ftl.path_file, 'jenis_dokumen', ftl.jenis_dokumen, 'level_sebelum', ftl.level_sebelum, 'level_sesudah', ftl.level_sesudah, 'status_tindak', ftl.status_tindak, 'created_at', ftl.created_at) ORDER BY ftl.created_at ASC) FILTER (WHERE ftl.file_id IS NOT NULL), '[]') AS files
       FROM instruksi_tindaklanjut it
       LEFT JOIN "user" u ON u.nik = it.nik
       LEFT JOIN file_tindak_lanjut ftl ON ftl.instruksi_id = it.instruksi_id
       WHERE it.laporan_id = :id GROUP BY it.instruksi_id, u.nama ORDER BY it.created_at ASC`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT }
    );
    console.log('=== DETAIL RAW ===', JSON.stringify(detail), '=== END ===');
    console.log('DEBUG detail[0]:', JSON.stringify(detail?.[0]));
    console.log('DEBUG laporan:', JSON.stringify(laporan));
    return res.json({ success: true, data: { ...(detail || {}), ...laporan, detail, files, instruksi_tindaklanjut: instruksiList } });
  } catch (err) {
    console.error('getLaporanPkById error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengambil detail laporan', error: err.message });
  }
};

const updateLaporanPk = async (req, res) => {
  try {
    const { id } = req.params;
    const { judul_laporan, tanggal, latitude, longitude, alamat_lengkap, kode_kab, kode_kec, kode_nag, kerawanan, kronologis, pihak_berkonflik, upaya_penyelesaian, rekomendasi_pelapor, pelapor, jenis_potensi_id } = req.body;
    const [laporan] = await sequelize.query(
      `SELECT l.*, dpk.approval_status FROM laporan l LEFT JOIN detail_laporan_pk dpk ON dpk.laporan_id = l.laporan_id WHERE l.laporan_id = :id`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT }
    );
    if (!laporan) return res.status(404).json({ success: false, message: 'Laporan tidak ditemukan' });
    if (laporan.status === 'selesai') return res.status(403).json({ success: false, message: 'Laporan sudah ditutup. Tidak dapat melakukan perubahan.' });
    if (laporan.status_validasi !== 'belum_divalidasi') return res.status(400).json({ success: false, message: 'Laporan tidak dapat diedit setelah divalidasi' });
    if (laporan.approval_status === 'disetujui') return res.status(400).json({ success: false, message: 'Laporan tidak dapat diedit karena sudah disetujui kepala' });
    const updates = {};
    if (judul_laporan) updates.judul_laporan = judul_laporan;
    if (tanggal) updates.tanggal = tanggal;
    if (kerawanan) updates.kerawanan = kerawanan;
    if (Object.keys(updates).length > 0) {
      await sequelize.query(`UPDATE laporan SET ${Object.keys(updates).map(k => `${k} = :${k}`).join(', ')}, updated_at = NOW() WHERE laporan_id = :id`, { replacements: { ...updates, id } });
    }
    if (latitude || longitude || alamat_lengkap || kode_kab || kode_kec || kode_nag) {
      const lokUpdates = {};
      if (latitude !== undefined) lokUpdates.latitude = latitude;
      if (longitude !== undefined) lokUpdates.longitude = longitude;
      if (alamat_lengkap) lokUpdates.alamat_lengkap = alamat_lengkap;
      if (kode_kab) lokUpdates.kode_kab = kode_kab;
      if (kode_kec) lokUpdates.kode_kec = kode_kec;
      if (kode_nag) lokUpdates.kode_nag = kode_nag;
      if (Object.keys(lokUpdates).length > 0) {
        await sequelize.query(`UPDATE lokasi SET ${Object.keys(lokUpdates).map(k => `${k} = :${k}`).join(', ')} WHERE lokasi_id = :lokasi_id`, { replacements: { ...lokUpdates, lokasi_id: laporan.lokasi_id } });
      }
    }
    const detailUpdates = {};
    if (kronologis !== undefined) detailUpdates.kronologis = kronologis;
    if (pihak_berkonflik !== undefined) detailUpdates.pihak_berkonflik = pihak_berkonflik;
    if (upaya_penyelesaian !== undefined) detailUpdates.upaya_penyelesaian = upaya_penyelesaian;
    if (rekomendasi_pelapor !== undefined) detailUpdates.rekomendasi_pelapor = rekomendasi_pelapor;
    if (pelapor !== undefined) detailUpdates.pelapor = pelapor;
    if (jenis_potensi_id !== undefined && jenis_potensi_id !== 'undefined' && jenis_potensi_id !== '') detailUpdates.jenis_potensi_id = jenis_potensi_id;
    if (Object.keys(detailUpdates).length > 0) {
      await sequelize.query(`UPDATE detail_laporan_pk SET ${Object.keys(detailUpdates).map(k => `${k} = :${k}`).join(', ')} WHERE laporan_id = :id`, { replacements: { ...detailUpdates, id } });
    }
    emitToAll('laporan_updated', { laporan_id: id });
    return res.json({ success: true, message: 'Laporan berhasil diperbarui' });
  } catch (err) {
    console.error('updateLaporanPk error:', err);
    return res.status(500).json({ success: false, message: 'Gagal memperbarui laporan', error: err.message });
  }
};


const validateLaporanPk = async (req, res) => {
  try {
    const { id } = req.params;
    const adminNik = getNikFromToken(req);
    const { status_validasi, feedback_admin, kerawanan } = req.body;
    if (!['diterima', 'ditolak'].includes(status_validasi)) return res.status(400).json({ success: false, message: 'Status tidak valid' });
    const [laporan] = await sequelize.query(
      `SELECT l.status_validasi, dpk.approval_status FROM laporan l LEFT JOIN detail_laporan_pk dpk ON dpk.laporan_id = l.laporan_id WHERE l.laporan_id = :id`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT }
    );
    if (!laporan) return res.status(404).json({ success: false, message: 'Laporan tidak ditemukan' });
    if (laporan.approval_status !== 'disetujui') return res.status(400).json({ success: false, message: 'Laporan belum diapprove oleh kepala' });
    const updates = { status_validasi, feedback_admin: feedback_admin || null };
    if (status_validasi === 'diterima' && kerawanan) updates.kerawanan = kerawanan;
    await sequelize.query(
      `UPDATE laporan SET status_validasi = :status_validasi, feedback_admin = :feedback_admin${kerawanan && status_validasi === 'diterima' ? ', kerawanan = :kerawanan' : ''}, updated_at = NOW() WHERE laporan_id = :id`,
      { replacements: { ...updates, id } }
    );
    // Notif ke operator pembuat dan kepala
    const [detail] = await sequelize.query(
      `SELECT dpk.created_by_nik, dpk.approval_by_nik, l.judul_laporan FROM detail_laporan_pk dpk JOIN laporan l ON l.laporan_id = dpk.laporan_id WHERE dpk.laporan_id = :id`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT }
    );
    if (detail) {
      console.log('[PK CTRL] sending notif');
      const judul = status_validasi === 'diterima' ? 'Laporan Diterima & Ada Instruksi Tindak Lanjut' : 'Laporan Ditolak';
      const pesan = status_validasi === 'diterima'
        ? `Laporan "${detail.judul_laporan}" telah diterima oleh Admin Provinsi. Silakan cek instruksi tindak lanjut yang telah ditetapkan.`
        : `Laporan "${detail.judul_laporan}" ditolak oleh Admin Provinsi${feedback_admin ? '. Alasan: ' + feedback_admin : '. Silakan periksa feedback admin.'}`;
      const nikTargets = [detail.created_by_nik, detail.approval_by_nik].filter(Boolean);
      if (status_validasi === 'ditolak' && detail.approval_by_nik) {
        const [kepalaKab] = await sequelize.query(
          `SELECT kode_kab FROM kabupaten_kota_user WHERE nik = :nik LIMIT 1`,
          { replacements: { nik: detail.approval_by_nik }, type: sequelize.QueryTypes.SELECT }
        );
        if (kepalaKab) {
          const kepalaRows = await sequelize.query(
            `SELECT nik FROM kabupaten_kota_user WHERE kode_kab = :kodeKab AND jabatan = 'kepala'`,
            { replacements: { kodeKab: kepalaKab.kode_kab }, type: sequelize.QueryTypes.SELECT }
          );
          kepalaRows.forEach(r => nikTargets.push(r.nik));
        }
      }
      const uniqueTargets = [...new Set(nikTargets)];
      for (const nik of uniqueTargets) {
      console.log('[DEBUG validate] status_validasi:', status_validasi);
      console.log('[DEBUG validate] detail:', JSON.stringify(detail));
      console.log('[DEBUG validate] nikTargets:', nikTargets);
      console.log('[DEBUG validate] uniqueTargets:', uniqueTargets);
        await sequelize.query(
          `INSERT INTO notifikasi (notif_id, nik, tipe, judul, pesan, link_target) VALUES (gen_random_uuid()::text, :nik, 'laporan_updated', :judul, :pesan, :link)`,
          { replacements: { nik, judul, pesan, link: `/potensi-konflik/${id}` } }
        );
      }
    }
    emitToAll('laporan_updated', { laporan_id: id });
    return res.json({ success: true, message: `Laporan berhasil ${status_validasi}` });
  } catch (err) {
    console.error('validateLaporanPk error:', err);
    return res.status(500).json({ success: false, message: 'Gagal memvalidasi laporan' });
  }
};


const getKsbSummary = async (req, res) => {
  try {
    const nik = getNikFromToken(req);
    const role = req.user?.role || '';
    const isKabUser = role === 'kabkota';
    let total = 0, diterima = 0, menunggu = 0;
    if (isKabUser) {
      const kodeKab = await getKodeKabByNik(nik);
      const [row] = await sequelize.query(
        `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE l.status_validasi = 'diterima')::int AS diterima, COUNT(*) FILTER (WHERE (dpk.approval_status IS NULL OR dpk.approval_status = 'menunggu') AND l.status_validasi = 'belum_divalidasi')::int AS menunggu_approval
         FROM laporan l JOIN lokasi lok ON lok.lokasi_id = l.lokasi_id
         LEFT JOIN detail_laporan_pk dpk ON dpk.laporan_id = l.laporan_id
         WHERE l.jenis_laporan = 'potensi_konflik' AND lok.kode_kab = :kode_kab`,
        { replacements: { kode_kab: kodeKab }, type: sequelize.QueryTypes.SELECT }
      );
      total = row?.total || 0; diterima = row?.diterima || 0;
    } else {
      const [row] = await sequelize.query(
        `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status_validasi = 'diterima')::int AS diterima
         FROM laporan WHERE jenis_laporan = 'potensi_konflik'`,
        { type: sequelize.QueryTypes.SELECT }
      );
      total = row?.total || 0; diterima = row?.diterima || 0; menunggu = row?.menunggu_approval || 0;
    }
  return res.json({ success: true, data: { total, waiting: menunggu, done: diterima } });
  } catch (err) {
    console.error('getKsbSummary error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengambil ringkasan' });
  }
};

const updateApprovalByHead = async (req, res) => {
  try {
    const { id } = req.params;
    const nik = getNikFromToken(req);
        const { approval_status: status, catatan } = req.body;
    if (!['disetujui', 'ditolak'].includes(status)) return res.status(400).json({ success: false, message: 'Status tidak valid' });
    const [kbu] = await sequelize.query(
      `SELECT jabatan FROM kabupaten_kota_user WHERE nik = :nik`,
      { replacements: { nik }, type: sequelize.QueryTypes.SELECT }
    );
    if (kbu?.jabatan !== 'kepala') return res.status(403).json({ success: false, message: 'Hanya Kepala Kesbangpol yang dapat melakukan approval' });
        // Cek apakah laporan milik kabupaten kepala ini
        const kodeKabKepala = await getKodeKabByNik(nik);
        const [laporanCek] = await sequelize.query(
          `SELECT lok.kode_kab FROM laporan l JOIN lokasi lok ON lok.lokasi_id = l.lokasi_id WHERE l.laporan_id = :id`,
          { replacements: { id }, type: sequelize.QueryTypes.SELECT }
        );
        if (!laporanCek) return res.status(404).json({ success: false, message: 'Laporan tidak ditemukan' });
        if (laporanCek.kode_kab !== kodeKabKepala) return res.status(403).json({ success: false, message: 'Tidak memiliki akses ke laporan ini' });
    await sequelize.query(
      `UPDATE detail_laporan_pk SET approval_status = :status, approval_by_nik = :nik, approved_at = NOW() WHERE laporan_id = :id`,
          { replacements: { status, nik, id } }
        );
        // Notif ke operator pembuat laporan
        const [laporanInfo] = await sequelize.query(
          `SELECT dpk.created_by_nik, dpk.approval_by_nik, l.judul_laporan, kab.nama_kabkota FROM detail_laporan_pk dpk JOIN laporan l ON l.laporan_id = dpk.laporan_id LEFT JOIN lokasi lok ON lok.lokasi_id = l.lokasi_id LEFT JOIN kabupaten_kota kab ON kab.kode_kab = lok.kode_kab WHERE dpk.laporan_id = :id`,
          { replacements: { id }, type: sequelize.QueryTypes.SELECT }
        );
        if (laporanInfo && laporanInfo.created_by_nik) {
              const judul = status === "disetujui" ? "Laporan Disetujui" : "Laporan Ditolak Kepala";
              const pesan = status === "disetujui" ? `Laporan "${laporanInfo.judul_laporan}" telah disetujui oleh Kepala Kesbangpol.` : `Laporan "${laporanInfo.judul_laporan}" ditolak oleh Kepala Kesbangpol.${catatan ? " Alasan: " + catatan : ""}`;
          // Kirim notif ke operator pembuat DAN semua kepala kab (jika ditolak)
          console.log('[DEBUG HEAD] status:', status, '| kodeKabKepala:', kodeKabKepala, '| nik kepala:', nik);
          let kepalaTargets = [];
          if (status === 'ditolak') {
            const kepalaRows = await sequelize.query(
              `SELECT nik FROM kabupaten_kota_user WHERE kode_kab = :kodeKab AND jabatan = 'kepala'`,
              { replacements: { kodeKab: kodeKabKepala }, type: sequelize.QueryTypes.SELECT }
            );
            kepalaTargets = kepalaRows.map(r => r.nik);
          }
          const notifTargets = [...new Set([laporanInfo.created_by_nik, ...kepalaTargets].filter(Boolean))];
          for (const targetNik of notifTargets) {
            await sequelize.query(
              `INSERT INTO notifikasi (notif_id, nik, tipe, judul, pesan, link_target) VALUES (gen_random_uuid()::text, :nik, 'laporan_updated', :judul, :pesan, :link)`,
              { replacements: { nik: targetNik, judul, pesan, link: `/potensi-konflik/${id}` } }
            );
            try { emitToUser(targetNik, 'notification:new', { message: pesan }); } catch(e) {}
          }
          if (status === 'disetujui') {
            await notifKeSemuaAdmin('laporan_pk_disetujui', 'Laporan PK Siap Divalidasi', 'Laporan ' + '"' + laporanInfo.judul_laporan + '"' + ' dari ' + (laporanInfo.nama_kabkota || 'Unknown') + ' telah disetujui kepala dan menunggu validasi admin', '/admin/laporan/' + id);
          }
        }
    emitToAll('laporan_updated', { laporan_id: id });
    return res.json({ success: true, message: `Laporan berhasil ${status}` });
  } catch (err) {
    console.error('updateApprovalByHead error:', err);
    return res.status(500).json({ success: false, message: 'Gagal update approval' });
  }
};

    const closeLaporanPk = async (req, res) => {
      try {
        const { id } = req.params;
        await sequelize.query(
              `UPDATE detail_laporan_pk SET selesai_at = NOW() WHERE laporan_id = :id`,
          { replacements: { id } }
        );
        try {
          const [detail] = await sequelize.query(
            `SELECT dpk.created_by_nik, l.judul_laporan, kbu.nik AS nik_kepala FROM detail_laporan_pk dpk JOIN laporan l ON l.laporan_id = dpk.laporan_id LEFT JOIN lokasi lok ON lok.lokasi_id = l.lokasi_id LEFT JOIN kabupaten_kota_user kbu ON kbu.kode_kab = lok.kode_kab AND kbu.jabatan = 'kepala' WHERE dpk.laporan_id = :id LIMIT 1`,
            { replacements: { id }, type: sequelize.QueryTypes.SELECT }
          );
          if (detail) {
            const pesan = `Laporan "${detail.judul_laporan}" telah ditutup/diselesaikan oleh Admin Provinsi.`;
            const targets = [detail.created_by_nik, detail.nik_kepala].filter(Boolean);
            for (const nik of [...new Set(targets)]) {
              await sequelize.query(
                `INSERT INTO notifikasi (notif_id, nik, tipe, judul, pesan, link_target) VALUES (gen_random_uuid()::text, :nik, 'laporan_updated', 'Laporan Ditutup', :pesan, :link)`,
                    { replacements: { nik, pesan, link: `/potensi-konflik/${id}` } }
              );
            }
          }
        } catch(e) { console.error('notif close error:', e.message); }
        emitToAll('laporan_updated', { laporan_id: id });
        return res.json({ success: true, message: 'Laporan ditandai selesai' });
  } catch (err) {
        console.error('closeLaporanPk error:', err);
    return res.status(500).json({ success: false, message: 'Gagal menutup laporan' });
  }
};

const getPendingApproval = async (req, res) => {
  try {
    const nik = getNikFromToken(req);
    const kodeKab = await getKodeKabByNik(nik);
    if (!kodeKab) return res.json({ success: true, data: [] });
    const rows = await sequelize.query(
      `SELECT l.laporan_id, l.judul_laporan, l.tanggal, l.kerawanan, lok.kode_kab
       FROM laporan l
       JOIN lokasi lok ON lok.lokasi_id = l.lokasi_id
       LEFT JOIN detail_laporan_pk dpk ON dpk.laporan_id = l.laporan_id
       WHERE l.jenis_laporan = 'potensi_konflik'
         AND lok.kode_kab = :kode_kab
         AND (dpk.approval_status IS NULL OR dpk.approval_status = 'menunggu')
         AND l.status_validasi = 'belum_divalidasi'
       ORDER BY l.created_at DESC`,
      { replacements: { kode_kab: kodeKab }, type: sequelize.QueryTypes.SELECT }
    );
    return res.json({ success: true, data: rows });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Gagal mengambil data' });
  }
};

const uploadFilePendukung = async (req, res) => {
  try {
    const { id } = req.params;
    const files = req.files;
    if (!files || files.length === 0) return res.status(400).json({ success: false, message: 'Tidak ada file yang diupload' });
    const [laporan] = await sequelize.query(
      `SELECT laporan_id, status_validasi AS status FROM laporan WHERE laporan_id = :id`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT }
    );
    if (!laporan) return res.status(404).json({ success: false, message: 'Laporan tidak ditemukan' });
    if (laporan.status === 'selesai') return res.status(403).json({ success: false, message: 'Laporan sudah ditutup. Tidak dapat mengupload file.' });
    const created = [];
    for (const file of files) {
      const [inserted] = await sequelize.query(
        `INSERT INTO file_pendukung (file_id, laporan_id, nama_file, path_file, tipe_file, ukuran_file)
         VALUES (gen_random_uuid()::text, :laporan_id, :nama_file, :path_file, :tipe_file, :ukuran_file)
         RETURNING *`,
        { replacements: { laporan_id: id, nama_file: file.originalname, path_file: file.path.replace(/\\/g, "/").split("uploads/").slice(1).map(s => "uploads/" + s)[0] || file.path, tipe_file: file.mimetype, ukuran_file: file.size }, type: sequelize.QueryTypes.INSERT }
      );
      if (inserted) created.push(inserted);
    }
    emitToAll('laporan_updated', { laporan_id: id });
    return res.status(201).json({ success: true, message: 'File berhasil diupload', data: created });
  } catch (err) {
    console.error('uploadFilePendukung error FULL:', JSON.stringify({ message: err.message, code: err.code, detail: err.detail, stack: err.stack }));
    return res.status(500).json({ success: false, message: 'Gagal mengupload file' });
  }
};

const createInstruksiTindakLanjut = async (req, res) => {
  try {
    const { id } = req.params;
    const nik = getNikFromToken(req);
    const { tindak_lanjut, tindak_lanjut_custom, deskripsi_tindakan } = req.body;
    if (!tindak_lanjut && !tindak_lanjut_custom) return res.status(400).json({ success: false, message: 'tindak_lanjut atau tindak_lanjut_custom wajib diisi' });
    const [laporan] = await sequelize.query(
      `SELECT * FROM laporan WHERE laporan_id = :id`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT }
    );
    if (!laporan) return res.status(404).json({ success: false, message: 'Laporan tidak ditemukan' });
    if (laporan.status_validasi !== 'diterima') return res.status(400).json({ success: false, message: 'Instruksi hanya bisa dibuat pada laporan yang sudah diterima' });
    const [instruksi] = await sequelize.query(
      `INSERT INTO instruksi_tindaklanjut (instruksi_id, laporan_id, nik, tindak_lanjut, tindak_lanjut_custom, deskripsi_tindakan, created_at)
       VALUES (gen_random_uuid()::text, :laporan_id, :nik, :tindak_lanjut, :tindak_lanjut_custom, :deskripsi_tindakan, NOW())
       RETURNING *`,
      { replacements: { laporan_id: id, nik, tindak_lanjut: tindak_lanjut || null, tindak_lanjut_custom: tindak_lanjut_custom || null, deskripsi_tindakan: deskripsi_tindakan || null }, type: sequelize.QueryTypes.INSERT }
    );
    try {
      const [dpk] = await sequelize.query(
        `SELECT dpk.created_by_nik, kbu.nik AS nik_kepala FROM detail_laporan_pk dpk LEFT JOIN lokasi lok ON lok.lokasi_id = (SELECT lokasi_id FROM laporan WHERE laporan_id = :id) LEFT JOIN kabupaten_kota_user kbu ON kbu.kode_kab = lok.kode_kab AND kbu.jabatan = 'kepala' WHERE dpk.laporan_id = :id LIMIT 1`,
        { replacements: { id }, type: sequelize.QueryTypes.SELECT }
      );
      const pesanNotif = 'Instruksi tindak lanjut untuk laporan ' + laporan.judul_laporan + ' telah ditetapkan, mohon ditindaklanjuti secepatnya.';
      if (dpk?.created_by_nik) {
        await sequelize.query(
          `INSERT INTO notifikasi (notif_id, nik, tipe, judul, pesan, link_target) VALUES (gen_random_uuid()::text, :nik, 'instruksi_baru', 'Instruksi Tindak Lanjut Ditetapkan', :pesan, :link)`,
          { replacements: { nik: dpk.created_by_nik, pesan: pesanNotif, link: '/potensi-konflik/' + id } }
        );
      }
      if (dpk?.nik_kepala) {
        await sequelize.query(
          `INSERT INTO notifikasi (notif_id, nik, tipe, judul, pesan, link_target) VALUES (gen_random_uuid()::text, :nik, 'instruksi_baru', 'Instruksi Tindak Lanjut Ditetapkan', :pesan, :link)`,
          { replacements: { nik: dpk.nik_kepala, pesan: pesanNotif, link: '/potensi-konflik/' + id } }
        );
      }
    } catch(e) { console.error('notif instruksi error:', e.message); }
    emitToAll('instruksi_baru', { laporan_id: id });
    return res.status(201).json({ success: true, message: 'Instruksi berhasil dibuat', data: instruksi });
  } catch (err) {
    console.error('createInstruksiTindakLanjut error:', err);
    return res.status(500).json({ success: false, message: 'Gagal membuat instruksi' });
  }
};

const uploadFileTindakLanjut = async (req, res) => {
  try {
    const { id, instruksiId } = req.params;
    const files = req.files;
    if (!files || files.length === 0) return res.status(400).json({ success: false, message: 'Tidak ada file' });
    const [laporanClosed] = await sequelize.query(
      `SELECT status_validasi AS status FROM laporan WHERE laporan_id = :id`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT }
    );
    if (!laporanClosed) return res.status(404).json({ success: false, message: 'Laporan tidak ditemukan' });
    if (laporanClosed.status === 'selesai') return res.status(403).json({ success: false, message: 'Laporan sudah ditutup. Tidak dapat mengupload hasil tindak lanjut.' });
    const { level_sebelum, level_sesudah, jenis_dokumen } = req.body;
    const created = [];
    for (const file of files) {
      const levelMap = { rendah: 1, sedang: 2, tinggi: 3 };
      const lvlBefore = levelMap[level_sebelum] || 0;
      const lvlAfter  = levelMap[level_sesudah] || 0;
      const status_tindak = (level_sebelum && level_sesudah) ? (lvlAfter < lvlBefore ? 'berhasil' : 'gagal') : null;
      const [inserted] = await sequelize.query(
        `INSERT INTO file_tindak_lanjut (file_id, instruksi_id, nik, nama_file, path_file, tipe_file, ukuran_file, jenis_dokumen, level_sebelum, level_sesudah, status_tindak, created_at)
         VALUES (gen_random_uuid()::text, :instruksi_id, :nik, :nama_file, :path_file, :tipe_file, :ukuran_file, :jenis_dokumen, :level_sebelum, :level_sesudah, :status_tindak, NOW())
         RETURNING *`,
        { replacements: { instruksi_id: instruksiId, nik: getNikFromToken(req), nama_file: file.originalname, path_file: file.path.replace(/\\/g, "/").split("uploads/").slice(1).map(s => "uploads/" + s)[0] || file.path, tipe_file: file.mimetype, ukuran_file: file.size, jenis_dokumen: jenis_dokumen || null, level_sebelum: level_sebelum || null, level_sesudah: level_sesudah || null, status_tindak }, type: sequelize.QueryTypes.INSERT }
      );
      if (inserted) created.push(inserted);
    }
    try {
      const [laporanInfo] = await sequelize.query(
        `SELECT l.judul_laporan, kab.nama_kabkota FROM laporan l LEFT JOIN lokasi lok ON lok.lokasi_id = l.lokasi_id LEFT JOIN kabupaten_kota kab ON kab.kode_kab = lok.kode_kab WHERE l.laporan_id = :id`,
        { replacements: { id }, type: sequelize.QueryTypes.SELECT }
      );
      if (laporanInfo) {
        await notifKeSemuaAdmin('tindak_lanjut_baru', 'Hasil Tindak Lanjut Dikirim', 'Kesbangpol ' + (laporanInfo.nama_kabkota || 'Kabupaten/Kota') + ' telah mengirim hasil tindak lanjut untuk laporan "' + laporanInfo.judul_laporan + '", mohon diperiksa.', '/admin/laporan/' + id);
      }
    } catch(e) { console.error('notif tl error:', e.message); }
    // Update last_operator_activity_at
    try {
      await sequelize.query(
        `UPDATE detail_laporan_pk SET last_operator_activity_at = NOW() WHERE laporan_id = :id`,
        { replacements: { id }, type: sequelize.QueryTypes.UPDATE }
      );
    } catch(e) { console.error('update last_operator_activity_at error:', e.message); }
    emitToAll('laporan_updated', { laporan_id: id });
    return res.status(201).json({ success: true, message: 'File tindak lanjut berhasil diupload', data: created });
  } catch (err) {
    console.error('uploadFileTindakLanjut error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengupload file' });
  }
};

const deleteFileTindakLanjut = async (req, res) => {
  try {
    const { fileId } = req.params;
    await sequelize.query(`DELETE FROM file_tindak_lanjut WHERE file_id = :fileId`, { replacements: { fileId } });
    return res.json({ success: true, message: 'File berhasil dihapus' });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Gagal menghapus file' });
  }
};

const getInstruksiTindakLanjut = async (req, res) => {
  try {
    const { id } = req.params;
    const rows = await sequelize.query(
      `SELECT it.*, u.nama AS nama_admin,
         COALESCE(json_agg(json_build_object('file_id', ftl.file_id, 'nama_file', ftl.nama_file, 'path_file', ftl.path_file, 'jenis_dokumen', ftl.jenis_dokumen, 'level_sebelum', ftl.level_sebelum, 'level_sesudah', ftl.level_sesudah, 'status_tindak', ftl.status_tindak) ORDER BY ftl.created_at ASC) FILTER (WHERE ftl.file_id IS NOT NULL), '[]') AS files
       FROM instruksi_tindaklanjut it
       LEFT JOIN "user" u ON u.nik = it.nik
       LEFT JOIN file_tindak_lanjut ftl ON ftl.instruksi_id = it.instruksi_id
       WHERE it.laporan_id = :id
       GROUP BY it.instruksi_id, u.nama
       ORDER BY it.created_at ASC`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT }
    );
    return res.json({ success: true, data: rows });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Gagal mengambil data' });
  }
};

const updateInstruksiTindakLanjut = async (req, res) => {
  try {
    const { instruksiId } = req.params;
    const { tindak_lanjut, tindak_lanjut_custom, deskripsi_tindakan } = req.body;
    await sequelize.query(
      `UPDATE instruksi_tindaklanjut SET tindak_lanjut = :tindak_lanjut, tindak_lanjut_custom = :tindak_lanjut_custom, deskripsi_tindakan = :deskripsi_tindakan WHERE instruksi_id = :instruksiId`,
      { replacements: { tindak_lanjut: tindak_lanjut || null, tindak_lanjut_custom: tindak_lanjut_custom || null, deskripsi_tindakan: deskripsi_tindakan || null, instruksiId } }
    );
        // Kirim notifikasi ke operator
        try {
          const [instruksi] = await sequelize.query(
            `SELECT it.laporan_id, l.judul_laporan, dpk.created_by_nik
             FROM instruksi_tindaklanjut it
             JOIN laporan l ON l.laporan_id = it.laporan_id
             LEFT JOIN detail_laporan_pk dpk ON dpk.laporan_id = it.laporan_id
             WHERE it.instruksi_id = :instruksiId`,
            { replacements: { instruksiId }, type: sequelize.QueryTypes.SELECT }
          );
          if (instruksi?.created_by_nik) {
            await sequelize.query(
              `INSERT INTO notifikasi (notif_id, nik, tipe, judul, pesan, link_target)
               VALUES (gen_random_uuid()::text, :nik, 'instruksi', 'Instruksi Tindak Lanjut Diperbarui', :pesan, :link)`,
              { replacements: {
                nik: instruksi.created_by_nik,
                pesan: `Instruksi tindak lanjut pada laporan "${instruksi.judul_laporan}" telah diperbarui.`,
                link: `/potensi-konflik/${instruksi.laporan_id}`,
              }}
            );
            try { const { emitToUser } = require('../socket'); emitToUser(instruksi.created_by_nik, 'notification:new', { message: 'Instruksi tindak lanjut diperbarui' }); } catch(e) {}
          }
        } catch(e) { console.error('Gagal kirim notif update instruksi:', e.message); }
        return res.json({ success: true, message: 'Instruksi berhasil diupdate' });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Gagal update instruksi' });
  }
};

const listTindakLanjut = async (req, res) => {
  try {
    const { id } = req.params;
    const rows = await sequelize.query(
      `SELECT it.*, u.nama AS nama_admin,
         COALESCE(json_agg(json_build_object('file_id', ftl.file_id, 'nama_file', ftl.nama_file, 'path_file', ftl.path_file, 'jenis_dokumen', ftl.jenis_dokumen, 'level_sebelum', ftl.level_sebelum, 'level_sesudah', ftl.level_sesudah, 'status_tindak', ftl.status_tindak, 'created_at', ftl.created_at) ORDER BY ftl.created_at ASC) FILTER (WHERE ftl.file_id IS NOT NULL), '[]') AS files
       FROM instruksi_tindaklanjut it
       LEFT JOIN "user" u ON u.nik = it.nik
       LEFT JOIN file_tindak_lanjut ftl ON ftl.instruksi_id = it.instruksi_id
       WHERE it.laporan_id = :id
       GROUP BY it.instruksi_id, u.nama
       ORDER BY it.created_at ASC`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT }
    );
    return res.json({ success: true, data: rows });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Gagal mengambil tindak lanjut' });
  }
};


const updateKerawanan = async (req, res) => {
  try {
    const { id } = req.params;
    const { kerawanan } = req.body;
    if (!['rendah','sedang','tinggi'].includes(kerawanan)) return res.status(400).json({ success: false, message: 'Nilai kerawanan tidak valid' });
    await sequelize.query(
      `UPDATE laporan SET kerawanan = :kerawanan, updated_at = NOW() WHERE laporan_id = :id`,
      { replacements: { kerawanan, id } }
    );
    emitToAll('laporan_updated', { laporan_id: id });
    return res.json({ success: true, message: 'Kerawanan berhasil diperbarui' });
  } catch (err) {
    console.error('updateKerawanan error:', err);
    return res.status(500).json({ success: false, message: 'Gagal memperbarui kerawanan' });
  }
};

const updateStatusPenanganan = async (req, res) => {
  try {
    const { id } = req.params;
    const { status_penanganan, catatan } = req.body;
    const allowed = ['dalam_proses', 'tertunda', 'selesai', 'dihentikan'];
    if (!allowed.includes(status_penanganan)) {
      return res.status(400).json({ success: false, message: 'Status tidak valid' });
    }
    await sequelize.query(
      `UPDATE laporan SET status_penanganan = :status WHERE laporan_id = :id`,
      { replacements: { status: status_penanganan, id } }
    );
    if (status_penanganan === 'selesai') {
      await sequelize.query(
        `UPDATE detail_laporan_pk SET selesai_at = NOW() WHERE laporan_id = :id AND selesai_at IS NULL`,
        { replacements: { id } }
      );
    }
    const catatanText = catatan ? ` Catatan: ${catatan}` : '';
    const labelMap = { dalam_proses: 'Dalam Proses', tertunda: 'Tertunda', selesai: 'Selesai', dihentikan: 'Dihentikan' };
    await sequelize.query(
      `INSERT INTO notifikasi (notif_id, nik, tipe, judul, pesan, link_target, is_read, created_at)
       SELECT gen_random_uuid()::text, dpk.created_by_nik, 'status_update',
              'Status Laporan Diperbarui',
              'Status penanganan laporan Anda diubah menjadi: ' || :label || :catatan,
              '/potensi-konflik/' || :id, false, NOW()
       FROM detail_laporan_pk dpk WHERE dpk.laporan_id = :id`,
      { replacements: { label: labelMap[status_penanganan], catatan: catatanText, id } }
    );
    emitToAll('laporan_updated', { laporan_id: id });
    return res.json({ success: true, message: `Status penanganan diperbarui menjadi ${labelMap[status_penanganan]}` });
  } catch (err) {
    console.error('updateStatusPenanganan error:', err);
    return res.status(500).json({ success: false, message: 'Gagal memperbarui status penanganan' });
  }
};

const deleteLaporanPk = async (req, res) => {
  try {
    const { id } = req.params;
    const role = req.user && req.user.role;
    const nik  = req.user && req.user.nik;
    const [laporan] = await sequelize.query(
          `SELECT l.laporan_id, l.status_validasi, dpk.created_by_nik, dpk.approval_status FROM laporan l LEFT JOIN detail_laporan_pk dpk ON dpk.laporan_id = l.laporan_id WHERE l.laporan_id = :id`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT }
    );
    if (!laporan) return res.status(404).json({ success: false, message: "Laporan tidak ditemukan" });
        console.log("[DELETE] role:", role, "nik:", nik, "laporan:", JSON.stringify(laporan));
        if (role === "kabkota") {
      if (laporan.created_by_nik !== nik) return res.status(403).json({ success: false, message: "Bukan laporan Anda" });
    }
    await sequelize.query("DELETE FROM laporan WHERE laporan_id = :id", { replacements: { id } });
    emitToAll("laporan_updated", { laporan_id: id });
    return res.status(200).json({ success: true, message: "Laporan berhasil dihapus" });
  } catch (err) {
    console.error("deleteLaporanPk error:", err);
    return res.status(500).json({ success: false, message: "Gagal menghapus laporan" });
  }
};

module.exports = {
  deleteLaporanPk,
  deleteLaporanPk,
  getKsbSummary, createLaporanPk, getAllLaporanPk, getLaporanPkById,
  updateLaporanPk, validateLaporanPk,
  updateApprovalByHead, closeLaporanPk, getPendingApproval: getPendingApproval, getPendingApprovalForHead: getPendingApproval,
  uploadFilePendukung, createInstruksiTindakLanjut, uploadFileTindakLanjut,
  deleteFileTindakLanjut, listTindakLanjut, updateStatusPenanganan, getInstruksiTindakLanjut, updateInstruksiTindakLanjut, updateKerawanan, checkAndEnforceSLA
};
