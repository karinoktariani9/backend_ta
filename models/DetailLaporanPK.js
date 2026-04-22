'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class DetailLaporanPK extends Model {
    static associate(models) {
      DetailLaporanPK.belongsTo(models.Laporan, {
        foreignKey: 'laporan_id',
        as: 'laporan',
      });

      DetailLaporanPK.belongsTo(models.JenisPotensi, {
        foreignKey: 'jenis_potensi_id',
        as: 'jenis_potensi',
      });

      DetailLaporanPK.belongsTo(models.User, {
        foreignKey: 'created_by_nik',
        as: 'creator',
      });

      DetailLaporanPK.belongsTo(models.User, {
        foreignKey: 'approval_by_nik',
        as: 'approver',
      });
    }
  }

  DetailLaporanPK.init({
    laporan_id: {
      type: DataTypes.CHAR(36),
      primaryKey: true,
      allowNull: false,
    },
    jenis_potensi_id: {
      type: DataTypes.CHAR(36),
      allowNull: true,
    },
    created_by_nik: {
      type: DataTypes.STRING(16),
      allowNull: false,
    },
    approval_by_nik: {
      type: DataTypes.STRING(16),
      allowNull: true,
    },
    kronologis: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    pihak_berkonflik: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    upaya_penyelesaian: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    pelapor: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    rekomendasi_pelapor: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    approval_status: {
      type: DataTypes.ENUM('menunggu', 'disetujui', 'ditolak'),
      allowNull: true,
    },
    approved_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    selesai_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
  }, {
    sequelize,
    modelName: 'DetailLaporanPK',
    tableName: 'detail_laporan_pk',
    timestamps: false,
    underscored: true,
  });

  return DetailLaporanPK;
};