const { sequelize } = require('./models');
sequelize.query(
  `DELETE FROM file_tindak_lanjut 
   WHERE instruksi_id = '0d2eea48-858c-4f19-890d-303575b3fc15'`,
  { type: sequelize.QueryTypes.DELETE }
).then(() => console.log('Upload test dihapus')).catch(e => console.error(e)).finally(() => process.exit());
