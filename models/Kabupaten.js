'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Kabupaten extends Model {
    static associate(models) {
      // Kabupaten milik satu Provinsi (FK ke kode_prov)
      Kabupaten.belongsTo(models.Provinsi, {
        foreignKey: 'kode_prov',
        as: 'provinsi',
      });

      // Satu kabupaten punya banyak kecamatan
      Kabupaten.hasMany(models.Kecamatan, {
        foreignKey: 'kode_kab',
        as: 'kecamatan_list',
      });

      // Satu kabupaten punya banyak nagari
      Kabupaten.hasMany(models.Nagari, {
        foreignKey: 'kode_kab',
        as: 'nagari_list',
      });

      // Satu kabupaten punya banyak lokasi
      Kabupaten.hasMany(models.Lokasi, {
        foreignKey: 'kode_kab',
        as: 'lokasi',
      });
    }
  }

  Kabupaten.init(
    {
      kode_kab: {
        type: DataTypes.CHAR(4),
        allowNull: false,
        primaryKey: true,
      },
      kode_prov: {
        type: DataTypes.CHAR(2),
        allowNull: false,
      },
      nama_kabkota: {
        type: DataTypes.STRING(100),
        allowNull: false,
      },
    },
    {
      sequelize,
      modelName: 'Kabupaten',
      tableName: 'kabupaten_kota',
      timestamps: false,
      underscored: true,
    }
  );

  return Kabupaten;
};