'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Lokasi extends Model {
static associate(models) {
  Lokasi.belongsTo(models.Nagari, {
    foreignKey: 'kode_nag',
    as: 'nagari'
  });
  Lokasi.belongsTo(models.Kecamatan, {
    foreignKey: 'kode_kec',
    as: 'kecamatan'
  });
  Lokasi.belongsTo(models.Kabupaten, {
    foreignKey: 'kode_kab',
    as: 'kabupaten'
  });
  Lokasi.belongsTo(models.Provinsi, {
    foreignKey: 'kode_prov',
    as: 'provinsi'
  });
  Lokasi.hasMany(models.Laporan, {
    foreignKey: 'lokasi_id',
    as: 'laporan'
  });
}
  }

  Lokasi.init({
    lokasi_id: {
      type: DataTypes.CHAR(36),
      allowNull: false,
      primaryKey: true
    },
    kode_nag: {
      type: DataTypes.CHAR(10),
      allowNull: true
    },
    kode_kec: {
      type: DataTypes.CHAR(6),
      allowNull: true
    },
    kode_kab: {
      type: DataTypes.CHAR(4),
      allowNull: true
    },
    kode_prov: {
      type: DataTypes.CHAR(2),
      allowNull: true
    },
    latitude: {
      type: DataTypes.DECIMAL(10, 6),
      allowNull: true
    },
    longitude: {
      type: DataTypes.DECIMAL(10, 6),
      allowNull: true
    },
    alamat_lengkap: {
      type: DataTypes.STRING(255),
      allowNull: true
    }
  }, {
    sequelize,
    modelName: 'Lokasi',
    tableName: 'lokasi',
    timestamps: false,
    underscored: true
  });

  return Lokasi;
};
