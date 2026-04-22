'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class User extends Model {
    static associate(models) {
      User.hasOne(models.Admin, { foreignKey: 'nik', as: 'admin' });
      User.hasOne(models.Fkdm, { foreignKey: 'nik', as: 'fkdm' });
      User.hasOne(models.KsbKabupatenKota, { foreignKey: 'nik', as: 'ksb_kabupaten_kota' });
      User.hasMany(models.Notifikasi, { foreignKey: 'nik', as: 'notifikasi' });
      User.hasMany(models.DetailLaporanSD, { foreignKey: 'nik', as: 'laporan_sd' });
      User.hasMany(models.InstruksiTindakLanjut, { foreignKey: 'nik', as: 'instruksi_tindaklanjut' });
      User.hasMany(models.FileTindakLanjut, { foreignKey: 'nik', as: 'file_tindak_lanjut' });
    }
  }

  User.init({
    nik: {
      type: DataTypes.STRING(16),
      primaryKey: true,
      allowNull: false,
    },
    nama: {
      type: DataTypes.STRING(100),
      allowNull: false,
    },
    email: {
      type: DataTypes.STRING(255),
      allowNull: false,
      unique: true,
    },
    password: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },
    role: {
      type: DataTypes.ENUM('admin', 'fkdm', 'operator', 'kepala'),
      allowNull: false,
    },
    kode_prov: {
      type: DataTypes.CHAR(2),
      allowNull: true,
    },
    foto_profil: {
      type: DataTypes.STRING(500),
      allowNull: true,
    },
    refresh_token: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
  }, {
    sequelize,
    modelName: 'User',
    tableName: 'user',
    timestamps: true,
    underscored: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
  });

  return User;
};