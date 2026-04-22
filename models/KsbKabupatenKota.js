'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class KsbKabupatenKota extends Model {
    static associate(models) {
      KsbKabupatenKota.belongsTo(models.User, {
        foreignKey: 'nik',
        as: 'user',
      });

      KsbKabupatenKota.belongsTo(models.Kabupaten, {
        foreignKey: 'kode_kab',
        as: 'kabupaten',
      });
    }
  }

  KsbKabupatenKota.init({
    nik: {
      type: DataTypes.STRING(16),
      primaryKey: true,
      allowNull: false,
    },
    kode_kab: {
      type: DataTypes.CHAR(4),
      allowNull: false,
    },
    nip: {
      type: DataTypes.CHAR(18),
      allowNull: false,
      unique: true,
    },
    jabatan: {
      type: DataTypes.ENUM('kepala', 'operator'),
      allowNull: false,
    },
  }, {
    sequelize,
    modelName: 'KsbKabupatenKota',
    tableName: 'kabupaten_kota_user',
    timestamps: false,
    underscored: true,
  });

  return KsbKabupatenKota;
};