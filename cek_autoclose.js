const { sequelize } = require('./models');

sequelize.query(
  `SELECT DISTINCT ON (l.laporan_id)
     l.laporan_id,
     l.judul_laporan,
     l.status_penanganan,
     i.instruksi_id,
     i.created_at AS instruksi_at,
     ROUND(EXTRACT(EPOCH FROM (NOW() - i.created_at)) / 86400) AS hari_sejak_instruksi,
     (SELECT COUNT(*) FROM file_tindak_lanjut ft WHERE ft.instruksi_id = i.instruksi_id) AS sudah_upload,
     (SELECT COUNT(*) FROM notifikasi n WHERE n.link_target = '/admin/laporan/' || l.laporan_id AND n.tipe = 'force_close') AS notif_force_close,
     (SELECT COUNT(*) FROM notifikasi n WHERE n.link_target = '/admin/laporan/' || l.laporan_id AND n.tipe = 'warning_tindaklanjut') AS notif_warning
   FROM laporan l
   JOIN instruksi_tindaklanjut i ON i.laporan_id = l.laporan_id
   WHERE l.jenis_laporan = 'potensi_konflik'
   ORDER BY l.laporan_id, i.created_at DESC`,
  { type: sequelize.QueryTypes.SELECT }
)
.then(rows => {
  console.log('\n=== CEK STATUS AUTOCLOSE ===\n');
  console.log('No | Judul                                    | Status         | Instruksi At | Hari  | Upload | ForceClose | Warning | Flag');
  console.log('-'.repeat(140));
  rows.forEach((x, i) => {
    const hari = parseInt(x.hari_sejak_instruksi);
    let flag = '';
    if (x.status_penanganan !== 'selesai') {
      if (x.sudah_upload == 0 && hari >= 60) flag = '<< HARUSNYA FORCE CLOSE';
      else if (x.sudah_upload == 0 && hari >= 30) flag = '<< HARUSNYA WARNING';
    }
    console.log([
      String(i + 1).padStart(2),
      x.judul_laporan.slice(0, 40).padEnd(40),
      x.status_penanganan.padEnd(14),
      x.instruksi_at.toString().slice(0, 10),
      (hari + ' hr').padEnd(6),
      ('up:' + x.sudah_upload).padEnd(8),
      ('fc:' + x.notif_force_close).padEnd(11),
      ('w:' + x.notif_warning).padEnd(8),
      flag
    ].join(' | '));
  });
})
.catch(e => console.error(e))
.finally(() => process.exit());
