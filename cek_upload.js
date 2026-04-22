const { sequelize } = require('./models');
sequelize.query(
  `SELECT ft.file_id, ft.instruksi_id, ft.created_at
   FROM file_tindak_lanjut ft
   JOIN instruksi_tindaklanjut i ON i.instruksi_id = ft.instruksi_id
   WHERE i.laporan_id = 'd0a3db31-03d9-4edc-91cf-35c5e14ccff6'`,
  { type: sequelize.QueryTypes.SELECT }
).then(r => console.log(JSON.stringify(r, null, 2))).catch(e => console.error(e)).finally(() => process.exit());
