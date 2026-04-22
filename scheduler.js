'use strict';
const cron = require('node-cron');
const { sequelize } = require('./models');
const { v4: uuidv4 } = require('uuid');

// -- Cleanup laporan ditolak (jam 00:00) -------------------------------------
cron.schedule('0 0 * * *', async () => {
  console.log('[CRON] Menjalankan cleanup laporan ditolak...');
  try {
    await sequelize.query(
      `DELETE FROM laporan
       WHERE laporan_id IN (
         SELECT l.laporan_id FROM laporan l
         JOIN detail_laporan_pk dpk ON dpk.laporan_id = l.laporan_id
         WHERE dpk.approval_status = 'ditolak'
           AND l.updated_at < NOW() - INTERVAL '30 days'
       )`,
      { type: sequelize.QueryTypes.DELETE }
    );
    await sequelize.query(
      `DELETE FROM laporan
       WHERE jenis_laporan = 'potensi_konflik'
         AND status_laporan = 'ditolak'
         AND updated_at < NOW() - INTERVAL '30 days'`,
      { type: sequelize.QueryTypes.DELETE }
    );
    await sequelize.query(
      `DELETE FROM laporan
       WHERE jenis_laporan = 'situasi_daerah'
         AND status_laporan = 'ditolak'
         AND updated_at < NOW() - INTERVAL '30 days'`,
      { type: sequelize.QueryTypes.DELETE }
    );
    console.log('[CRON] Cleanup selesai.');
  } catch (err) {
    console.error('[CRON] Error cleanup laporan:', err.message);
  }
});
console.log('[CRON] Scheduler cleanup laporan ditolak aktif (setiap hari jam 00:00)');

// -- Auto Close & Warning Tindak Lanjut (jam 01:00) --------------------------
// Jadwal notifikasi warning:
//   Hari ke-30 ? Warning #1 (mingguan mulai sini)
//   Hari ke-37 ? Warning #2
//   Hari ke-44 ? Warning #3
//   Hari ke-51 ? Warning #4
//   Hari ke-55 ? Warning #5 (makin rapat)
//   Hari ke-58 ? Warning #6
//   Hari ke-60 ? AUTO CLOSE

const WARNING_DAYS = [30, 37, 44, 51, 55, 58];

async function checkAndProcessLaporan() {
  const t = await sequelize.transaction();
  try {
    const laporan = await sequelize.query(
      `SELECT DISTINCT ON (l.laporan_id)
         l.laporan_id,
         l.judul_laporan,
         i.instruksi_id,
         i.nik              AS nik_admin,
         dl.created_by_nik  AS nik_operator,
         dl.approval_by_nik AS nik_kepala,
         EXTRACT(EPOCH FROM (NOW() - i.created_at)) / 86400 AS hari_sejak_instruksi
       FROM laporan l
       JOIN instruksi_tindaklanjut i ON i.laporan_id = l.laporan_id
       LEFT JOIN detail_laporan_pk dl ON dl.laporan_id = l.laporan_id
       WHERE l.status_penanganan = 'dalam_proses'
         AND l.jenis_laporan = 'potensi_konflik'
       ORDER BY l.laporan_id, i.created_at DESC`,
      { type: sequelize.QueryTypes.SELECT, transaction: t }
    );

    for (const row of laporan) {
      const { laporan_id, judul_laporan, instruksi_id, nik_admin, nik_operator, nik_kepala, hari_sejak_instruksi } = row;
      const hari = parseFloat(hari_sejak_instruksi);

      // Skip jika sudah ada file tindak lanjut
      const [uploadCheck] = await sequelize.query(
        `SELECT COUNT(*) as total FROM file_tindak_lanjut WHERE instruksi_id = :instruksi_id`,
        { replacements: { instruksi_id }, type: sequelize.QueryTypes.SELECT, transaction: t }
      );
      if (parseInt(uploadCheck.total) > 0) continue;

      // -- AUTO CLOSE hari ke-60 --
      if (hari >= 60) {
        await sequelize.query(
          `UPDATE laporan SET status_validasi = 'ditutup_otomatis', status_penanganan = 'selesai', updated_at = NOW() WHERE laporan_id = :laporan_id`,
          { replacements: { laporan_id }, transaction: t }
        );
        await sequelize.query(
          `UPDATE detail_laporan_pk SET selesai_at = NOW() WHERE laporan_id = :laporan_id AND selesai_at IS NULL`,
          { replacements: { laporan_id }, transaction: t }
        );

        const pesanAdmin = `Laporan "${judul_laporan}" ditutup otomatis karena operator tidak mengupload tindak lanjut selama 60 hari sejak instruksi ditetapkan.`;
        const pesanOperator = `Laporan "${judul_laporan}" ditutup otomatis karena tidak ada upload tindak lanjut selama 60 hari sejak instruksi ditetapkan.`;

        await sequelize.query(
          `INSERT INTO notifikasi (notif_id, nik, tipe, judul, pesan, link_target, is_read, created_at)
           VALUES (:id, :nik, 'force_close', 'Laporan Ditutup Otomatis', :pesan, :link, false, NOW())`,
          { replacements: { id: uuidv4(), nik: nik_admin, pesan: pesanAdmin, link: `/admin/laporan/${laporan_id}` }, transaction: t }
        );
        if (nik_operator) {
          await sequelize.query(
            `INSERT INTO notifikasi (notif_id, nik, tipe, judul, pesan, link_target, is_read, created_at)
             VALUES (:id, :nik, 'force_close', 'Laporan Ditutup Otomatis', :pesan, :link, false, NOW())`,
            { replacements: { id: uuidv4(), nik: nik_operator, pesan: pesanOperator, link: `/potensi-konflik/${laporan_id}` }, transaction: t }
          );
        }
        console.log(`[AutoClose] CLOSED: ${judul_laporan} (${hari.toFixed(0)} hari)`);
        continue;
      }

      // -- WARNING bertahap --
      // Cari threshold warning yang cocok dengan hari saat ini (toleransi �1 hari)
      const threshold = WARNING_DAYS.find(d => hari >= d && hari < d + 1);
      if (!threshold) continue;

      // Cek apakah warning untuk threshold ini sudah pernah dikirim
      const tipeWarning = `warning_tl_hari${threshold}`;
      if (!nik_operator) continue;

      const sisaHari = 60 - Math.floor(hari);
      const isUrgent = threshold >= 55;
      const judulOperator = isUrgent ? 'Mendesak! Segera Upload Tindak Lanjut' : 'Segera Upload Tindak Lanjut';
      const pesanOperator = `Instruksi tindak lanjut untuk laporan "${judul_laporan}" sudah ${Math.floor(hari)} hari belum direspon. ${isUrgent ? `Segera upload sekarang! Hanya tersisa ${sisaHari} hari atau laporan akan ditutup otomatis.` : `Harap segera upload dalam ${sisaHari} hari atau laporan akan ditutup otomatis.`}`;

      const [warningOpCheck] = await sequelize.query(
        `SELECT COUNT(*) as total FROM notifikasi
         WHERE nik = :nik AND tipe = :tipe AND link_target = :link`,
        { replacements: { nik: nik_operator, tipe: tipeWarning, link: `/potensi-konflik/${laporan_id}` }, type: sequelize.QueryTypes.SELECT, transaction: t }
      );
      if (parseInt(warningOpCheck.total) > 0) continue;

      await sequelize.query(
        `INSERT INTO notifikasi (notif_id, nik, tipe, judul, pesan, link_target, is_read, created_at)
         VALUES (:id, :nik, :tipe, :judul, :pesan, :link, false, NOW())`,
        { replacements: { id: uuidv4(), nik: nik_operator, tipe: tipeWarning, judul: judulOperator, pesan: pesanOperator, link: `/potensi-konflik/${laporan_id}` }, transaction: t }
      );
      if (nik_kepala && nik_kepala !== nik_operator) {
        const [warningKepalaCheck] = await sequelize.query(
          `SELECT COUNT(*) as total FROM notifikasi WHERE nik = :nik AND tipe = :tipe AND link_target = :link`,
          { replacements: { nik: nik_kepala, tipe: tipeWarning, link: `/admin/laporan/${laporan_id}` }, type: sequelize.QueryTypes.SELECT, transaction: t }
        );
        if (parseInt(warningKepalaCheck.total) === 0) {
          const judulKepala = isUrgent ? "Mendesak! Laporan Belum Ada Tindak Lanjut" : "Peringatan Tindak Lanjut";
          const pesanKepala = `Laporan "${judul_laporan}" belum ada update tindak lanjut selama ${Math.floor(hari)} hari. ${isUrgent ? `Hanya tersisa ${sisaHari} hari sebelum ditutup otomatis!` : `Akan ditutup otomatis dalam ${sisaHari} hari lagi.`}`;
          await sequelize.query(
            `INSERT INTO notifikasi (notif_id, nik, tipe, judul, pesan, link_target, is_read, created_at) VALUES (:id, :nik, :tipe, :judul, :pesan, :link, false, NOW())`,
            { replacements: { id: uuidv4(), nik: nik_kepala, tipe: tipeWarning, judul: judulKepala, pesan: pesanKepala, link: `/admin/laporan/${laporan_id}` }, transaction: t }
          );
        }
      }
      console.log(`[AutoClose] WARNING hari-${threshold}: ${judul_laporan} (sisa ${sisaHari} hari)`);
    }

    await t.commit();
    console.log(`[AutoClose] Selesai: ${new Date().toISOString()}`);
  } catch (err) {
    await t.rollback();
    console.error('[AutoClose] Error:', err.message);
  }
}

cron.schedule('0 1 * * *', () => {
  console.log('[AutoClose] Scheduler berjalan...');
  checkAndProcessLaporan();
});

module.exports = { checkAndProcessLaporan };
console.log('[AutoClose] Scheduler auto-close laporan aktif (setiap hari jam 01:00)');
// -- Cleanup notifikasi lama >30 hari (jam 00:30) ----------------------------
cron.schedule('30 0 * * *', async () => {
  console.log('[CRON] Menjalankan cleanup notifikasi lama...');
  try {
    await sequelize.query(
      `DELETE FROM notifikasi WHERE created_at < NOW() - INTERVAL '30 days'`,
      { type: sequelize.QueryTypes.DELETE }
    );
    console.log('[CRON] Cleanup notifikasi selesai.');
  } catch (err) {
    console.error('[CRON] Error cleanup notifikasi:', err.message);
  }
});
console.log('[CRON] Scheduler cleanup notifikasi aktif (setiap hari jam 00:30)');
