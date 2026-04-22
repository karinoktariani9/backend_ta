const { sequelize } = require('./models');
sequelize.query(
  `UPDATE instruksi_tindaklanjut 
   SET created_at = NOW() - INTERVAL '31 days' 
   WHERE instruksi_id = '0d2eea48-858c-4f19-890d-303575b3fc15'`,
  { type: sequelize.QueryTypes.UPDATE }
).then(() => console.log('Done - instruksi dimundurkan 31 hari')).catch(e => console.error(e)).finally(() => process.exit());
