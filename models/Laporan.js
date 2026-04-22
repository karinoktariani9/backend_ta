'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Laporan extends Model {
    static associate(models) {
      Laporan.belongsTo(models.Lokasi, {
        foreignKey: 'lokasi_id',
        as: 'lokasi',
      });

      Laporan.hasOne(models.DetailLaporanPK, {
        foreignKey: 'laporan_id',
        as: 'detail_pk',
      });

      Laporan.hasOne(models.DetailLaporanSD, {
        foreignKey: 'laporan_id',
        as: 'detail_sd',
      });

      Laporan.hasMany(models.FilePendukung, {
        foreignKey: 'laporan_id',
        as: 'file_pendukung',
      });

      Laporan.hasMany(models.InstruksiTindakLanjut, {
        foreignKey: 'laporan_id',
        as: 'instruksi_tindaklanjut',
      });

      Laporan.hasMany(models.Notifikasi, {
        foreignKey: 'laporan_id',
        as: 'notifikasi',
      });
    }
  }

  Laporan.init({
    laporan_id: {
      type: DataTypes.CHAR(36),
      primaryKey: true,
      allowNull: false,
      defaultValue: sequelize.literal("gen_random_uuid()::text"),
    },
    lokasi_id: {
      type: DataTypes.CHAR(36),
      allowNull: false,
    },
    jenis_laporan: {
      type: DataTypes.ENUM('situasi_daerah', 'potensi_konflik'),
      allowNull: false,
    },
    judul: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },
    tanggal: {
      type: DataTypes.DATEONLY,
      allowNull: false,
    },
    kerawanan: {
      type: DataTypes.ENUM('rendah', 'sedang', 'tinggi'),
      allowNull: false,
    },
    status_validasi: {
      type: DataTypes.ENUM('belum_divalidasi', 'diterima', 'ditolak', 'ditutup_otomatis'),
      allowNull: false,
      defaultValue: 'belum_divalidasi',
    },
    feedback_admin: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    status_penanganan: {
      type: DataTypes.ENUM('dalam_proses', 'tertunda', 'selesai', 'dihentikan'),
      allowNull: false,
      defaultValue: 'dalam_proses',
    },
  }, {
    sequelize,
    modelName: 'Laporan',
    tableName: 'laporan',
    timestamps: true,
    underscored: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
  });

  return Laporan;
};