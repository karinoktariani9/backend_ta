'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Notifikasi extends Model {
    static associate(models) {
      Notifikasi.belongsTo(models.User, {
        foreignKey: 'nik',
        as: 'user',
      });

      Notifikasi.belongsTo(models.Laporan, {
        foreignKey: 'laporan_id',
        as: 'laporan',
      });
    }
  }

  Notifikasi.init({
    notif_id: {
      type: DataTypes.CHAR(36),
      primaryKey: true,
      allowNull: false,
      defaultValue: sequelize.literal("gen_random_uuid()::text"),
    },
    nik: {
      type: DataTypes.STRING(16),
      allowNull: false,
    },
    laporan_id: {
      type: DataTypes.CHAR(36),
      allowNull: true,
    },
    judul: {
      type: DataTypes.STRING(200),
      allowNull: false,
    },
    pesan: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    link_target: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    is_read: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
  }, {
    sequelize,
    modelName: 'Notifikasi',
    tableName: 'notifikasi',
    timestamps: true,
    underscored: true,
    createdAt: 'created_at',
    updatedAt: false,
  });

  return Notifikasi;
};