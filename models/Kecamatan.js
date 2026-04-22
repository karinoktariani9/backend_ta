'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Kecamatan extends Model {
    static associate(models) {
      Kecamatan.belongsTo(models.Kabupaten, {
        foreignKey: 'kode_kab',
        as: 'kabupaten'
      });
      Kecamatan.hasMany(models.Nagari, {
        foreignKey: 'kode_kec',
        sourceKey: 'kode_kec',
        as: 'nagari_list'
      });
      Kecamatan.hasMany(models.Lokasi, {
        foreignKey: 'kode_kec',
        sourceKey: 'kode_kec',
        as: 'lokasi_list'
      });
    }
  }

  Kecamatan.init({
    kode_kec: {
      type: DataTypes.CHAR(6),
      primaryKey: true,
      allowNull: false
    },
    kode_kab: {
      type: DataTypes.CHAR(4),
      allowNull: false
    },
    kode_prov: {
      type: DataTypes.CHAR(2),
      allowNull: false
    },
    nama_kecamatan: {
      type: DataTypes.STRING(100),
      allowNull: false
    }
  }, {
    sequelize,
    modelName: 'Kecamatan',
    tableName: 'kecamatan',
    timestamps: false,
    underscored: true
  });

  return Kecamatan;
};