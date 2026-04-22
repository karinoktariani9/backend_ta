const { sequelize } = require('../config/database');
const fs = require('fs');
const path = require('path');
const basename = path.basename(__filename);
const Sequelize = require('sequelize');

const db = {};

fs
  .readdirSync(__dirname)
  .filter(file => {
    return (
      file.indexOf('.') !== 0 &&
      file !== basename &&
      file.slice(-3) === '.js' &&
      file.indexOf('.test.js') === -1
    );
  })
  .forEach(file => {
    const model = require(path.join(__dirname, file))(sequelize, Sequelize.DataTypes);
    db[model.name] = model;
  });

Object.keys(db).forEach(modelName => {
  if (db[modelName].associate) {
    db[modelName].associate(db);
  }
});

db.sequelize = sequelize;
db.Sequelize = Sequelize;

// ── Alias model ──────────────────────────────────────────────────
const User                  = db.User;
const Admin                 = db.Admin;
const Fkdm                  = db.Fkdm;                  // modelName di Fkdm.js harus 'Fkdm'
const KsbKabupatenKota      = db.KsbKabupatenKota;
const Provinsi              = db.Provinsi;
const Kabupaten             = db.Kabupaten;              // tableName: kabupaten_kota
const Kecamatan             = db.Kecamatan;
const Nagari                = db.Nagari;
const Lokasi                = db.Lokasi;

const Laporan               = db.Laporan;
const DetailLaporanPK       = db.DetailLaporanPK;
const DetailLaporanSD       = db.DetailLaporanSD;

const FilePendukung         = db.FilePendukung;
const InstruksiTindakLanjut = db.InstruksiTindakLanjut;
const FileTindakLanjut      = db.FileTindakLanjut;

const Notifikasi            = db.Notifikasi;             // pastikan modelName di Notification.js diupdate ke 'Notifikasi'
const JenisPotensi          = db.JenisPotensi;
const Klasifikasi           = db.Klasifikasi;

const syncDatabase = async () => {
  console.log('ℹ️ syncDatabase() disabled.');
};

module.exports = {
  sequelize,
  Sequelize,
  syncDatabase,

  User,
  Admin,
  Fkdm,
  KsbKabupatenKota,

  Provinsi,
  Kabupaten,
  Kecamatan,
  Nagari,
  Lokasi,

  Laporan,
  DetailLaporanPK,
  DetailLaporanSD,

  FilePendukung,
  InstruksiTindakLanjut,
  FileTindakLanjut,

  Notifikasi,
  JenisPotensi,
  Klasifikasi,
};