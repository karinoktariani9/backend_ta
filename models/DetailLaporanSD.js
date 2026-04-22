'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class DetailLaporanSD extends Model {
    static associate(models) {
      DetailLaporanSD.belongsTo(models.Laporan, {
        foreignKey: 'laporan_id',
        as: 'laporan',
      });

      DetailLaporanSD.belongsTo(models.Klasifikasi, {
        foreignKey: 'klasifikasi_id',
        as: 'klasifikasi',
      });

      DetailLaporanSD.belongsTo(models.User, {
        foreignKey: 'nik',
        as: 'pelapor',
      });
    }
  }

  DetailLaporanSD.init({
    laporan_id: {
      type: DataTypes.CHAR(36),
      primaryKey: true,
      allowNull: false,
    },
    nik: {
      type: DataTypes.STRING(16),
      allowNull: false,
    },
    klasifikasi_id: {
      type: DataTypes.CHAR(36),
      allowNull: true,
    },
    deskripsi_laporan: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    catatan: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
  }, {
    sequelize,
    modelName: 'DetailLaporanSD',
    tableName: 'detail_laporan_sd',
    timestamps: false,
    underscored: true,
  });

  return DetailLaporanSD;
};