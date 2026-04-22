const { sequelize } = require('./models');
sequelize.query(
  `SELECT l.laporan_id, l.judul_laporan, i.instruksi_id, i.created_at AS instruksi_at, dl.created_by_nik AS nik_operator
   FROM laporan l
   JOIN instruksi_tindaklanjut i ON i.laporan_id = l.laporan_id
   LEFT JOIN detail_laporan_pk dl ON dl.laporan_id = l.laporan_id
   WHERE l.status_penanganan = 'dalam_proses'
     AND l.jenis_laporan = 'potensi_konflik'
   ORDER BY i.created_at DESC
   LIMIT 5`,
  { type: sequelize.QueryTypes.SELECT }
).then(r => console.log(JSON.stringify(r, null, 2))).catch(e => console.error(e)).finally(() => process.exit());
