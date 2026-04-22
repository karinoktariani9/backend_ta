const { Sequelize } = require('sequelize');
require('dotenv').config();
const sequelize = new Sequelize(process.env.DB_NAME, process.env.DB_USER, process.env.DB_PASSWORD, { host: process.env.DB_HOST, port: process.env.DB_PORT, dialect: 'postgres', logging: false });
(async () => { try {
  await sequelize.query("ALTER TABLE laporan ADD COLUMN IF NOT EXISTS status_penanganan VARCHAR(20) DEFAULT 'dalam_proses' CHECK (status_penanganan IN ('dalam_proses','tertunda','selesai','dihentikan'))");
  console.log('Berhasil tambah kolom status_penanganan');
} catch (e) { console.error('Error:', e.message); }
finally { await sequelize.close(); } })();
