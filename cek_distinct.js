const { sequelize } = require('./models');
sequelize.query(
  `SELECT DISTINCT ON (l.laporan_id)
   l.laporan_id, i.instruksi_id, i.created_at,
   EXTRACT(EPOCH FROM (NOW() - i.created_at))/86400 AS hari
   FROM laporan l
   JOIN instruksi_tindaklanjut i ON i.laporan_id = l.laporan_id
   WHERE l.laporan_id = 'd0a3db31-03d9-4edc-91cf-35c5e14ccff6'
   ORDER BY l.laporan_id, i.created_at DESC`,
  { type: sequelize.QueryTypes.SELECT }
).then(r => console.log(JSON.stringify(r, null, 2))).catch(e => console.error(e)).finally(() => process.exit());
