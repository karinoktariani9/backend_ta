const { sequelize } = require('./models');
sequelize.query(
  `SELECT COUNT(*) as total 
   FROM notifikasi 
   WHERE nik = '1234567890123456' 
     AND tipe = 'warning_tindaklanjut' 
     AND link_target = '/admin/laporan/d0a3db31-03d9-4edc-91cf-35c5e14ccff6'`,
  { type: sequelize.QueryTypes.SELECT }
).then(r => console.log('Warning check result:', r)).catch(e => console.error(e)).finally(() => process.exit());
