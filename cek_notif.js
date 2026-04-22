const { sequelize } = require('./models');
sequelize.query(
  `SELECT tipe, judul, pesan, link_target, created_at 
   FROM notifikasi 
   WHERE nik = '0000000000000021' 
   ORDER BY created_at DESC 
   LIMIT 5`,
  { type: sequelize.QueryTypes.SELECT }
).then(r => console.log(JSON.stringify(r, null, 2))).catch(e => console.error(e)).finally(() => process.exit());
