const { sequelize } = require('./models');

async function setup() {
  // Mundurkan instruksi ke 61 hari lalu
  await sequelize.query(
    `UPDATE instruksi_tindaklanjut 
     SET created_at = NOW() - INTERVAL '61 days' 
     WHERE instruksi_id = '0d2eea48-858c-4f19-890d-303575b3fc15'`,
    { type: sequelize.QueryTypes.UPDATE }
  );

  // Pastikan tidak ada upload
  await sequelize.query(
    `DELETE FROM file_tindak_lanjut 
     WHERE instruksi_id = '0d2eea48-858c-4f19-890d-303575b3fc15'`,
    { type: sequelize.QueryTypes.DELETE }
  );

  // Hapus warning notif lama supaya tidak interferensi
  await sequelize.query(
    `DELETE FROM notifikasi 
     WHERE tipe IN ('warning_tindaklanjut', 'force_close')
       AND link_target LIKE '%d0a3db31-03d9-4edc-91cf-35c5e14ccff6%'`,
    { type: sequelize.QueryTypes.DELETE }
  );

  console.log('Setup force_close test selesai');
  process.exit();
}

setup().catch(e => { console.error(e); process.exit(1); });
