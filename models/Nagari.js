'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Nagari extends Model {
    static associate(models) {
      Nagari.belongsTo(models.Kecamatan, {
        foreignKey: 'kode_kec',
        as: 'kecamatan'
      });
      Nagari.belongsTo(models.Kabupaten, {
        foreignKey: 'kode_kab',
        as: 'kabupaten'
      });
      Nagari.hasMany(models.Lokasi, {
        foreignKey: 'kode_nag',
        sourceKey: 'kode_nag',
        as: 'lokasi'
      });
    }
  }

  Nagari.init({
    kode_nag: {
      type: DataTypes.CHAR(10),
      allowNull: false,
      primaryKey: true
    },
    kode_kec: {
      type: DataTypes.CHAR(6),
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
    nama_nagari: {
      type: DataTypes.STRING(100),
      allowNull: false
    }
  }, {
    sequelize,
    modelName: 'Nagari',
    tableName: 'nagari',
    timestamps: false,
    underscored: true
  });

  return Nagari;
};
