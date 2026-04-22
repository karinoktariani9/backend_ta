'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Provinsi extends Model {
    static associate(models) {
      Provinsi.hasMany(models.Kabupaten, {
        foreignKey: 'kode_kab',
        sourceKey: 'kode_prov',
        as: 'kabupaten_list'
      });

      Provinsi.hasMany(models.Kecamatan, {
        foreignKey: 'kode_kec',
        sourceKey: 'kode_prov',
        as: 'kecamatan_list'
      });

      Provinsi.hasMany(models.Nagari, {
        foreignKey: 'kode_nag',
        sourceKey: 'kode_prov',
        as: 'nagari_list'
      });

      Provinsi.hasMany(models.Lokasi, {
        foreignKey: 'kode_prov',
        sourceKey: 'kode_prov',
        as: 'lokasi_list'
      });

  
      Provinsi.hasMany(models.Admin, {
        foreignKey: 'kode_prov',
        sourceKey: 'kode_prov',
        as: 'admin_list'
      });
    }
  }

  Provinsi.init({
    kode_prov: {
      type: DataTypes.CHAR(2),
      allowNull: false,
      primaryKey: true
    },
    nama_provinsi: {
      type: DataTypes.STRING(100),
      allowNull: false
    }
  }, {
    sequelize,
    modelName: 'Provinsi',
    tableName: 'provinsi',
    timestamps: false,
    underscored: true
  });

  return Provinsi;
};
