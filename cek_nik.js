const { sequelize } = require('./models');
sequelize.query(
  `SELECT l.laporan_id, l.judul_laporan,
   i.nik AS nik_admin,
   i.instruksi_id,
   dl.created_by_nik AS nik_operator_dl,
   EXTRACT(EPOCH FROM (NOW() - i.created_at))/86400 AS hari
   FROM laporan l
   JOIN instruksi_tindaklanjut i ON i.laporan_id = l.laporan_id
   LEFT JOIN detail_laporan_pk dl ON dl.laporan_id = l.laporan_id
   WHERE i.instruksi_id = '0d2eea48-858c-4f19-890d-303575b3fc15'`,
  { type: sequelize.QueryTypes.SELECT }
).then(r => console.log(JSON.stringify(r, null, 2))).catch(e => console.error(e)).finally(() => process.exit());
