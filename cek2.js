const { sequelize } = require('./models');
sequelize.query(
  `SELECT instruksi_id, created_at, 
   EXTRACT(EPOCH FROM (NOW() - created_at))/86400 AS hari
   FROM instruksi_tindaklanjut 
   WHERE instruksi_id = '0d2eea48-858c-4f19-890d-303575b3fc15'`,
  { type: sequelize.QueryTypes.SELECT }
).then(r => console.log(r)).catch(e => console.error(e)).finally(() => process.exit());
