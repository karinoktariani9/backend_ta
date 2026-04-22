const { sequelize } = require('./models');
sequelize.query(
  `SELECT notif_id, nik, tipe, judul, pesan, created_at 
   FROM notifikasi 
   WHERE link_target = '/admin/laporan/d0a3db31-03d9-4edc-91cf-35c5e14ccff6'
      OR link_target = '/potensi-konflik/d0a3db31-03d9-4edc-91cf-35c5e14ccff6'
   ORDER BY created_at DESC`,
  { type: sequelize.QueryTypes.SELECT }
).then(r => console.log(JSON.stringify(r, null, 2))).catch(e => console.error(e)).finally(() => process.exit());
