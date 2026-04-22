'use strict';

const { sequelize } = require('../models');
const { Op, literal } = require('sequelize');

const buildLaporanFilter = (query, alias = 'l') => {
  const conditions = ['1=1'];
  const replacements = {};

  const jenis_laporan = query.jenis_laporan
    || (query.jenis === 'PK' ? 'potensi_konflik'
      : query.jenis === 'SD' ? 'situasi_daerah'
      : null);
  if (jenis_laporan) {
    conditions.push(`${alias}.jenis_laporan = :jenis_laporan`);
    replacements.jenis_laporan = jenis_laporan;
  }
  if (query.status_validasi) {
    conditions.push(`${alias}.status_validasi = :status_validasi`);
    replacements.status_validasi = query.status_validasi;
  }
  if (query.kerawanan) {
    conditions.push(`${alias}.kerawanan = :kerawanan`);
    replacements.kerawanan = query.kerawanan;
  }
  if (query.kode_kab) {
    conditions.push(`lok.kode_kab = :kode_kab`);
    replacements.kode_kab = query.kode_kab;
  }
  if (query.kode_kec) {
    conditions.push(`lok.kode_kec = :kode_kec`);
    replacements.kode_kec = query.kode_kec;
  }
  if (query.kode_nag) {
    conditions.push(`lok.kode_nag = :kode_nag`);
    replacements.kode_nag = query.kode_nag;
  }
  if (query.tanggal_dari) {
    conditions.push(`${alias}.tanggal >= :tanggal_dari`);
    replacements.tanggal_dari = query.tanggal_dari;
  }
  if (query.tanggal_sampai) {
    conditions.push(`${alias}.tanggal <= :tanggal_sampai`);
    replacements.tanggal_sampai = query.tanggal_sampai;
  }

  if (query.selesai === "true") {
    conditions.push(`dpk.selesai_at IS NOT NULL`);
    conditions.push(`EXISTS (SELECT 1 FROM instruksi_tindaklanjut it JOIN file_tindak_lanjut ftl ON ftl.instruksi_id = it.instruksi_id WHERE it.laporan_id = ${alias}.laporan_id AND ftl.jenis_dokumen = 'surat_damai')`);




  }

  return { conditions, replacements };
};

const BASE_JOIN = `
  FROM laporan l
  LEFT JOIN detail_laporan_pk  dpk ON dpk.laporan_id  = l.laporan_id
  LEFT JOIN detail_laporan_sd  dsd ON dsd.laporan_id  = l.laporan_id
  LEFT JOIN lokasi lok ON lok.lokasi_id = l.lokasi_id
  LEFT JOIN nagari n   ON n.kode_nag   = lok.kode_nag
  LEFT JOIN kecamatan kec ON kec.kode_kec = lok.kode_kec
  LEFT JOIN kabupaten_kota kab ON kab.kode_kab = lok.kode_kab
  LEFT JOIN "user" u_kepala ON u_kepala.nik = dpk.approval_by_nik
`;

exports.getStatistik = async (req, res) => {
  try {
    const { tanggal_dari, tanggal_sampai } = req.query;
    const conditions = [];
    const replacements = {};
    if (tanggal_dari)   { conditions.push('tanggal >= :tanggal_dari');   replacements.tanggal_dari = tanggal_dari; }
    if (tanggal_sampai) { conditions.push('tanggal <= :tanggal_sampai'); replacements.tanggal_sampai = tanggal_sampai; }
    const whereClause = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';

    const [stats] = await sequelize.query(
      `SELECT
         COUNT(*) FILTER (WHERE jenis_laporan = 'situasi_daerah')     AS total_laporan_sd,
         COUNT(*) FILTER (WHERE jenis_laporan = 'potensi_konflik')    AS total_laporan_pk,
         COUNT(*) FILTER (WHERE status_validasi = 'belum_divalidasi') AS belum_divalidasi,
         COUNT(*) FILTER (WHERE status_validasi = 'diterima')         AS diterima,
         COUNT(*) FILTER (WHERE status_validasi = 'ditolak')          AS ditolak,
         COUNT(*) FILTER (WHERE kerawanan = 'tinggi')                 AS kerawanan_tinggi,
         COUNT(*) FILTER (WHERE kerawanan = 'sedang')                 AS kerawanan_sedang,
         COUNT(*) FILTER (WHERE kerawanan = 'rendah')                 AS kerawanan_rendah
       FROM laporan ${whereClause}`,
      { replacements, type: sequelize.QueryTypes.SELECT }
    );

    const [selesaiCount] = await sequelize.query(
      `SELECT COUNT(*) AS laporan_selesai FROM detail_laporan_pk WHERE selesai_at IS NOT NULL`,
      { type: sequelize.QueryTypes.SELECT }
    );

    const [approvalPending] = await sequelize.query(
      `SELECT COUNT(*) AS total
       FROM laporan l
       JOIN detail_laporan_pk dpk ON dpk.laporan_id = l.laporan_id
       WHERE l.jenis_laporan = 'potensi_konflik'
         AND dpk.approval_status = 'disetujui'
         AND l.status_validasi = 'belum_divalidasi'`,
      { type: sequelize.QueryTypes.SELECT }
    );

    const [sdBulanIni] = await sequelize.query(
      `SELECT COUNT(*) AS total
       FROM laporan
       WHERE jenis_laporan = 'situasi_daerah'
         AND DATE_TRUNC('month', tanggal) = DATE_TRUNC('month', NOW())`,
      { type: sequelize.QueryTypes.SELECT }
    );

    return res.json({
      success: true,
      data: {
        ...stats,
        laporan_selesai: parseInt(selesaiCount.laporan_selesai),
        approval_pending: parseInt(approvalPending.total),
        laporan_sd_bulan_ini: parseInt(sdBulanIni.total),
      },
    });
  } catch (err) {
    console.error('getStatistik error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengambil statistik' });
  }
};

exports.listLaporan = async (req, res) => {
  try {
    const { page = 1, limit = 20, search = '' } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    const { conditions, replacements } = buildLaporanFilter(req.query);
    console.log('BACKEND QUERY:', JSON.stringify(req.query));

    if (search.trim()) {
      conditions.push(`l.judul_laporan ILIKE :search`);
      replacements.search = `%${search.trim()}%`;
    }

    const whereClause = conditions.join(' AND ');

    const [countResult] = await sequelize.query(
      `SELECT COUNT(DISTINCT l.laporan_id) AS total ${BASE_JOIN} WHERE ${whereClause}`,
      { replacements, type: sequelize.QueryTypes.SELECT }
    );

    const rows = await sequelize.query(
      `SELECT * FROM (
         SELECT DISTINCT ON (l.laporan_id)
           l.laporan_id, l.jenis_laporan, l.judul_laporan, l.tanggal,
           l.kerawanan, l.status_validasi, l.feedback_admin, l.created_at,
           dpk.selesai_at,
           jp.nama_potensi AS jenis_potensi,
           kl.nama_klasifikasi AS klasifikasi,
           dpk.approval_status,
           u_kepala.nama AS nama_kepala,
           dpk.kronologis, dpk.pihak_berkonflik, dpk.upaya_penyelesaian,
           dpk.rekomendasi_pelapor AS rekomendasi,
           dsd.deskripsi_laporan, dsd.catatan, lok.lokasi_id, lok.latitude, lok.longitude, lok.alamat_lengkap,
           n.nama_nagari, kec.nama_kecamatan, kab.nama_kabkota,
           lok.kode_kab, lok.kode_kec, lok.kode_nag
         ${BASE_JOIN}
         LEFT JOIN jenis_potensi jp ON jp.jenis_potensi_id = dpk.jenis_potensi_id
         LEFT JOIN klasifikasi   kl ON kl.klasifikasi_id   = dsd.klasifikasi_id
         WHERE ${whereClause}
         ORDER BY l.laporan_id, l.created_at DESC
       ) sub
       ORDER BY sub.created_at DESC
       LIMIT :limit OFFSET :offset`,
      {
        replacements: { ...replacements, limit: parseInt(limit), offset },
        type: sequelize.QueryTypes.SELECT,
      }
    );

    return res.json({
      success: true,
      data: rows,
      pagination: {
        total: parseInt(countResult.total),
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(parseInt(countResult.total) / parseInt(limit)),
      },
    });
  } catch (err) {
    console.error('listLaporan error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengambil laporan' });
  }
};

exports.getLaporanDetail = async (req, res) => {
  try {
    const { id } = req.params;

    const [laporan] = await sequelize.query(
      `SELECT
         l.*,
         lok.latitude, lok.longitude, lok.alamat_lengkap,
         n.nama_nagari, kec.nama_kecamatan, kab.nama_kabkota,
         lok.kode_kab, lok.kode_kec, lok.kode_nag, lok.kode_prov
       FROM laporan l
       LEFT JOIN lokasi lok ON lok.lokasi_id = l.lokasi_id
       LEFT JOIN nagari n   ON n.kode_nag = lok.kode_nag
       LEFT JOIN kecamatan kec ON kec.kode_kec = lok.kode_kec
       LEFT JOIN kabupaten_kota kab ON kab.kode_kab = lok.kode_kab
       WHERE l.laporan_id = :id`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT }
    );

    if (!laporan) {
      return res.status(404).json({ success: false, message: 'Laporan tidak ditemukan' });
    }

    let detail = null;
    let filePendukung = [];

    if (laporan.jenis_laporan === 'potensi_konflik') {
      const [dpk] = await sequelize.query(
        `SELECT
           dpk.*,
           jp.nama_potensi,
           u_created.nama AS nama_operator,
           u_approval.nama AS nama_kepala
         FROM detail_laporan_pk dpk
         LEFT JOIN jenis_potensi jp ON jp.jenis_potensi_id = dpk.jenis_potensi_id
         LEFT JOIN "user" u_created ON u_created.nik = dpk.created_by_nik
         LEFT JOIN "user" u_approval ON u_approval.nik = dpk.approval_by_nik
         WHERE dpk.laporan_id = :id`,
        { replacements: { id }, type: sequelize.QueryTypes.SELECT }
      );
      detail = dpk || null;

      const instruksi = await sequelize.query(
        `SELECT
           it.*,
           u.nama AS nama_admin,
           json_agg(
             json_build_object(
               'file_id', ftl.file_id,
               'nama_file', ftl.nama_file,
               'path_file', ftl.path_file,
               'tipe_file', ftl.tipe_file,
               'jenis_dokumen', ftl.jenis_dokumen,
               'ukuran_file', ftl.ukuran_file,
               'level_sebelum', ftl.level_sebelum,
               'level_sesudah', ftl.level_sesudah,
               'status_tindak', ftl.status_tindak,
               'nik', ftl.nik,
               'created_at', ftl.created_at
             ) ORDER BY ftl.created_at ASC
           ) FILTER (WHERE ftl.file_id IS NOT NULL) AS files
         FROM instruksi_tindaklanjut it
         LEFT JOIN "user" u ON u.nik = it.nik
         LEFT JOIN file_tindak_lanjut ftl ON ftl.instruksi_id = it.instruksi_id
         WHERE it.laporan_id = :id
         GROUP BY it.instruksi_id, u.nama
         ORDER BY it.created_at ASC`,
        { replacements: { id }, type: sequelize.QueryTypes.SELECT }
      );
      laporan.instruksi_tindaklanjut = instruksi;

    } else if (laporan.jenis_laporan === 'situasi_daerah') {
      const [dsd] = await sequelize.query(
        `SELECT
           dsd.*,
           kl.nama_klasifikasi,
           u.nama AS nama_fkdm
         FROM detail_laporan_sd dsd
         LEFT JOIN klasifikasi kl ON kl.klasifikasi_id = dsd.klasifikasi_id
         LEFT JOIN "user" u ON u.nik = dsd.nik
         WHERE dsd.laporan_id = :id`,
        { replacements: { id }, type: sequelize.QueryTypes.SELECT }
      );
      detail = dsd || null;
    }

    filePendukung = await sequelize.query(
      `SELECT fp.* FROM file_pendukung fp WHERE fp.laporan_id = :id`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT }
    );

    return res.json({
      success: true,
      data: { ...laporan, detail, file_pendukung: filePendukung },
    });
  } catch (err) {
    console.error('getLaporanDetail error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengambil detail laporan' });
  }
};

exports.validasiLaporan = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { id } = req.params;
    const { status_validasi, feedback_admin, kerawanan } = req.body;

    if (!status_validasi || !['diterima', 'ditolak'].includes(status_validasi)) {
      await t.rollback();
      return res.status(400).json({ success: false, message: "status_validasi harus 'diterima' atau 'ditolak'" });
    }

    const [laporan] = await sequelize.query(
      `SELECT laporan_id, jenis_laporan, status_validasi FROM laporan WHERE laporan_id = :id`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT, transaction: t }
    );
    if (!laporan) {
      await t.rollback();
      return res.status(404).json({ success: false, message: 'Laporan tidak ditemukan' });
    }

    if (laporan.jenis_laporan === 'potensi_konflik') {
      const [dpk] = await sequelize.query(
        `SELECT approval_status FROM detail_laporan_pk WHERE laporan_id = :id`,
        { replacements: { id }, type: sequelize.QueryTypes.SELECT, transaction: t }
      );
      if (!dpk || dpk.approval_status !== 'disetujui') {
        await t.rollback();
        return res.status(403).json({ success: false, message: 'Laporan PK harus disetujui kepala daerah terlebih dahulu' });
      }
    }

    const updates = ['status_validasi = :status_validasi', 'updated_at = NOW()'];
    const repl = { id, status_validasi };
    if (feedback_admin !== undefined) { updates.push('feedback_admin = :feedback_admin'); repl.feedback_admin = feedback_admin; }
    if (kerawanan !== undefined) { updates.push('kerawanan = :kerawanan'); repl.kerawanan = kerawanan; }

    await sequelize.query(
      `UPDATE laporan SET ${updates.join(', ')} WHERE laporan_id = :id`,
      { replacements: repl, transaction: t }
    );

    if (laporan.jenis_laporan === 'situasi_daerah') {
      const [dsd] = await sequelize.query(
        `SELECT nik FROM detail_laporan_sd WHERE laporan_id = :id`,
        { replacements: { id }, type: sequelize.QueryTypes.SELECT, transaction: t }
      );
      if (dsd?.nik) {
        const [laporanDetail] = await sequelize.query(
          `SELECT judul_laporan FROM laporan WHERE laporan_id = :id`,
          { replacements: { id }, type: sequelize.QueryTypes.SELECT }
        );
        const judulLaporan = laporanDetail?.judul_laporan || 'Laporan SD';
        const pesanSd = `Laporan "${judulLaporan}" telah ${status_validasi}.${feedback_admin ? ' Catatan: ' + feedback_admin : ''}`;
        await sequelize.query(
          `INSERT INTO notifikasi (notif_id, nik, tipe, judul, pesan, link_target)
           VALUES (gen_random_uuid()::text, :nik, 'validasi', :judul, :pesan, :link)`,
          { replacements: { nik: dsd.nik, judul: `Laporan SD ${status_validasi === 'diterima' ? 'Diterima' : 'Ditolak'}`, pesan: pesanSd, link: `/situasi-daerah/${id}` }, transaction: t }
        );
        try { const { emitToUser } = require('../socket'); emitToUser(dsd.nik, 'notification:new', { message: pesanSd }); } catch(e) {}
      }
    } else {
      const [dpk] = await sequelize.query(
        `SELECT created_by_nik FROM detail_laporan_pk WHERE laporan_id = :id`,
        { replacements: { id }, type: sequelize.QueryTypes.SELECT, transaction: t }
      );
      if (dpk?.created_by_nik) {
        const [laporanDetailPk] = await sequelize.query(
          `SELECT judul_laporan FROM laporan WHERE laporan_id = :id`,
          { replacements: { id }, type: sequelize.QueryTypes.SELECT }
        );
            const judulLaporanPk = laporanDetailPk?.judul_laporan || "Laporan PK";
            const pesanPk = status_validasi === "diterima"
              ? `Laporan "${judulLaporanPk}" telah diterima oleh Admin Provinsi. Silakan cek instruksi tindak lanjut yang telah ditetapkan.`
              : `Laporan "${judulLaporanPk}" ditolak oleh Admin Provinsi.${feedback_admin ? " Alasan: " + feedback_admin : " Silakan periksa feedback admin."}`; 
            const judulNotifPk = status_validasi === "diterima" ? "Laporan Diterima & Ada Instruksi Tindak Lanjut" : "Laporan Ditolak";
            await sequelize.query(
              `INSERT INTO notifikasi (notif_id, nik, tipe, judul, pesan, link_target) VALUES (gen_random_uuid()::text, :nik, 'validasi', :judul, :pesan, :link)`,
              { replacements: { nik: dpk.created_by_nik, judul: judulNotifPk, pesan: pesanPk, link: `/potensi-konflik/${id}` }, transaction: t }
            );
            try { const { emitToUser } = require("../socket"); emitToUser(dpk.created_by_nik, "notification:new", { message: pesanPk }); } catch(e) {}
            // Notif ke kepala kab
            const [lokasiLaporan] = await sequelize.query(
              `SELECT lok.kode_kab FROM lokasi lok JOIN laporan l ON l.lokasi_id = lok.lokasi_id WHERE l.laporan_id = :id`,
              { replacements: { id }, type: sequelize.QueryTypes.SELECT }
            );
            if (lokasiLaporan?.kode_kab) {
              const [kepala] = await sequelize.query(
                `SELECT k.nik FROM kabupaten_kota_user k JOIN "user" u ON u.nik = k.nik WHERE k.kode_kab = :kode_kab AND k.jabatan = 'kepala' AND u.status_akun = true LIMIT 1`,
                { replacements: { kode_kab: lokasiLaporan.kode_kab }, type: sequelize.QueryTypes.SELECT }
              );
              if (kepala?.nik) {
                const pesanKepala = status_validasi === 'diterima' ? 'Laporan diterima oleh Admin Provinsi.' : ('Laporan ditolak oleh Admin Provinsi.' + (feedback_admin ? ' Alasan: ' + feedback_admin : ''));
                await sequelize.query(`INSERT INTO notifikasi (notif_id, nik, tipe, judul, pesan, link_target) VALUES (gen_random_uuid()::text, :nik, 'validasi', :judul, :pesan, :link)`, { replacements: { nik: kepala.nik, judul: judulNotifPk, pesan: pesanKepala, link: '/potensi-konflik/' + id }, transaction: t });
                try { const { emitToUser: eu2 } = require('../socket'); eu2(kepala.nik, 'notification:new', { message: pesanKepala }); } catch(e) {}
              }
            }
          }
        }

        const { tindak_lanjut, tindak_lanjut_custom, instruksi_tindaklanjut } = req.body;
        if (tindak_lanjut && instruksi_tindaklanjut) {
          const nikAdmin = req.user?.nik || req.user?.id || null;
          try {
            await sequelize.query(
              `INSERT INTO instruksi_tindaklanjut (instruksi_id, laporan_id, nik, tindak_lanjut, tindak_lanjut_custom, deskripsi_tindakan, created_at)
               VALUES (gen_random_uuid()::text, :laporan_id, :nik, :tindak_lanjut, :tindak_lanjut_custom, :deskripsi, NOW())`, 
              { replacements: { laporan_id: id, nik: nikAdmin, tindak_lanjut, tindak_lanjut_custom: tindak_lanjut_custom || null, deskripsi: instruksi_tindaklanjut }, type: sequelize.QueryTypes.INSERT }
            );
          } catch(e) { console.error("Gagal simpan instruksi:", e.message); }
        }

    await t.commit();
    return res.json({ success: true, message: `Laporan berhasil ${status_validasi}` });
  } catch (err) {
    try { await t.rollback(); } catch {}
    console.error('validasiLaporan error:', err);
    return res.status(500).json({ success: false, message: 'Gagal memvalidasi laporan', error: process.env.NODE_ENV === 'development' ? err.message : undefined });
  }
};

exports.approvalLaporanPK = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { id } = req.params;
    const { approval_status } = req.body;
    const kepalaNik = req.user?.nik;

    if (!['disetujui', 'ditolak'].includes(approval_status)) {
      await t.rollback();
      return res.status(400).json({ success: false, message: "approval_status harus 'disetujui' atau 'ditolak'" });
    }

    const [laporan] = await sequelize.query(
      `SELECT l.laporan_id, lok.kode_kab AS laporan_kode_kab
       FROM laporan l
       JOIN lokasi lok ON lok.lokasi_id = l.lokasi_id
       WHERE l.laporan_id = :id AND l.jenis_laporan = 'potensi_konflik'`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT, transaction: t }
    );
    if (!laporan) {
      await t.rollback();
      return res.status(404).json({ success: false, message: 'Laporan PK tidak ditemukan' });
    }

    const [kepala] = await sequelize.query(
      `SELECT kode_kab FROM kabupaten_kota_user WHERE nik = :nik AND jabatan = 'kepala'`,
      { replacements: { nik: kepalaNik }, type: sequelize.QueryTypes.SELECT, transaction: t }
    );
    if (!kepala || kepala.kode_kab !== laporan.laporan_kode_kab) {
      await t.rollback();
      return res.status(403).json({ success: false, message: 'Tidak memiliki akses untuk laporan ini' });
    }

    await sequelize.query(
      `UPDATE detail_laporan_pk SET approval_status = :approval_status, approval_by_nik = :nik, approved_at = NOW() WHERE laporan_id = :id`,
      { replacements: { id, approval_status, nik: kepalaNik }, transaction: t }
    );

    const [dpk] = await sequelize.query(
      `SELECT created_by_nik FROM detail_laporan_pk WHERE laporan_id = :id`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT, transaction: t }
    );
    if (dpk?.created_by_nik) {
      await sequelize.query(
        `INSERT INTO notifikasi (notif_id, nik, tipe, judul, pesan, link_target)
         VALUES (gen_random_uuid()::text, :nik, 'approval', :judul, :pesan, :link)`,
        { replacements: { nik: dpk.created_by_nik, judul: `Laporan PK ${approval_status === 'disetujui' ? 'Disetujui' : 'Ditolak'} Kepala`, pesan: `Laporan Anda telah ${approval_status} oleh Kepala Kesbangpol.`, link: `/potensi-konflik/${id}` }, transaction: t }
      );
    }

    await t.commit();
    return res.json({ success: true, message: `Laporan berhasil ${approval_status}` });
  } catch (err) {
    try { await t.rollback(); } catch {}
    console.error('approvalLaporanPK error:', err);
    return res.status(500).json({ success: false, message: 'Gagal memproses approval', error: process.env.NODE_ENV === 'development' ? err.message : undefined });
  }
};

exports.getPemetaan = async (req, res) => {
  try {
    const { conditions, replacements } = buildLaporanFilter(req.query);
    console.log('BACKEND QUERY:', JSON.stringify(req.query));
    conditions.push('lok.latitude IS NOT NULL AND lok.longitude IS NOT NULL');

    const rows = await sequelize.query(
      `SELECT * FROM (
         SELECT DISTINCT ON (l.laporan_id)
           l.laporan_id, l.jenis_laporan, l.judul_laporan, l.tanggal,
           l.kerawanan, l.status_validasi,
           lok.latitude, lok.longitude, lok.alamat_lengkap,
           n.nama_nagari, kec.nama_kecamatan, kab.nama_kabkota
         ${BASE_JOIN}
         WHERE ${conditions.join(' AND ')}
         ORDER BY l.laporan_id, l.created_at DESC
       ) sub
       ORDER BY sub.created_at DESC`,
      { replacements, type: sequelize.QueryTypes.SELECT }
    );

    return res.json({ success: true, data: rows });
  } catch (err) {
    console.error('getPemetaan error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengambil data pemetaan' });
  }
};

exports.getStatistikPerKab = async (req, res) => {
  try {
    const { jenis_laporan, tanggal_dari, tanggal_sampai } = req.query;
    const conditions = ['1=1'];
    const replacements = {};

    if (jenis_laporan) { conditions.push('l.jenis_laporan = :jenis_laporan'); replacements.jenis_laporan = jenis_laporan; }
    if (tanggal_dari)  { conditions.push('l.tanggal >= :tanggal_dari');  replacements.tanggal_dari = tanggal_dari; }
    if (tanggal_sampai){ conditions.push('l.tanggal <= :tanggal_sampai'); replacements.tanggal_sampai = tanggal_sampai; }

    const rows = await sequelize.query(
      `SELECT
         kab.kode_kab, kab.nama_kabkota,
         COUNT(*) AS total_laporan,
         COUNT(*) FILTER (WHERE l.kerawanan = 'tinggi')                AS kerawanan_tinggi,
         COUNT(*) FILTER (WHERE l.kerawanan = 'sedang')                AS kerawanan_sedang,
         COUNT(*) FILTER (WHERE l.kerawanan = 'rendah')                AS kerawanan_rendah,
         COUNT(*) FILTER (WHERE l.status_validasi = 'diterima')        AS diterima,
         COUNT(*) FILTER (WHERE l.status_validasi = 'belum_divalidasi') AS belum_divalidasi
       FROM laporan l
       JOIN lokasi lok ON lok.lokasi_id = l.lokasi_id
       JOIN kabupaten_kota kab ON kab.kode_kab = lok.kode_kab
       WHERE ${conditions.join(' AND ')}
       GROUP BY kab.kode_kab, kab.nama_kabkota
       ORDER BY total_laporan DESC`,
      { replacements, type: sequelize.QueryTypes.SELECT }
    );

    return res.json({ success: true, data: rows });
  } catch (err) {
    console.error('getStatistikPerKab error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengambil statistik per kabupaten' });
  }
};

exports.getRiwayatTindakLanjut = async (req, res) => {
  try {
    const { id } = req.params;

    const [laporan] = await sequelize.query(
      `SELECT laporan_id, judul_laporan, kerawanan, status_validasi FROM laporan WHERE laporan_id = :id`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT }
    );
    if (!laporan) return res.status(404).json({ success: false, message: 'Laporan tidak ditemukan' });

    const instruksi = await sequelize.query(
      `SELECT
         it.instruksi_id, it.tindak_lanjut, it.tindak_lanjut_custom,
         it.deskripsi_tindakan, it.created_at,
         u.nama AS nama_admin,
         COALESCE(
           json_agg(
             json_build_object(
               'file_id',       ftl.file_id,
               'nama_file',     ftl.nama_file,
               'path_file',     ftl.path_file,
               'jenis_dokumen', ftl.jenis_dokumen,
               'level_sebelum', ftl.level_sebelum,
               'level_sesudah', ftl.level_sesudah,
               'status_tindak', ftl.status_tindak,
               'nik',           ftl.nik,
               'nama_uploader', u2.nama,
               'created_at',    ftl.created_at
             ) ORDER BY ftl.created_at ASC
           ) FILTER (WHERE ftl.file_id IS NOT NULL),
           '[]'
         ) AS files
       FROM instruksi_tindaklanjut it
       LEFT JOIN "user" u ON u.nik = it.nik
       LEFT JOIN file_tindak_lanjut ftl ON ftl.instruksi_id = it.instruksi_id
       LEFT JOIN "user" u2 ON u2.nik = ftl.nik
       WHERE it.laporan_id = :id
       GROUP BY it.instruksi_id, u.nama
       ORDER BY it.created_at ASC`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT }
    );

    return res.json({ success: true, data: { laporan, riwayat: instruksi } });
  } catch (err) {
    console.error('getRiwayatTindakLanjut error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengambil riwayat tindak lanjut' });
  }
};

exports.updateKerawanan = async (req, res) => {
  try {
    const { id } = req.params;
    const { kerawanan } = req.body;

    if (!['rendah', 'sedang', 'tinggi'].includes(kerawanan)) {
      return res.status(400).json({ success: false, message: "kerawanan harus 'rendah', 'sedang', atau 'tinggi'" });
    }

    const [laporan] = await sequelize.query(
      `SELECT laporan_id, status_validasi FROM laporan WHERE laporan_id = :id`,
      { replacements: { id }, type: sequelize.QueryTypes.SELECT }
    );
    if (!laporan) return res.status(404).json({ success: false, message: 'Laporan tidak ditemukan' });

    await sequelize.query(
      `UPDATE laporan SET kerawanan = :kerawanan, updated_at = NOW() WHERE laporan_id = :id`,
      { replacements: { id, kerawanan } }
    );

    return res.json({ success: true, message: 'Kerawanan berhasil diperbarui', data: { laporan_id: id, kerawanan } });
  } catch (err) {
    console.error('updateKerawanan error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengupdate kerawanan' });
  }
};
