'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Klasifikasi extends Model {
    static associate(models) {
      Klasifikasi.hasMany(models.DetailLaporanSD, {
        foreignKey: 'klasifikasi_id',
        as: 'detail_laporan_sd'
      });
    }
  }

  Klasifikasi.init({
    klasifikasi_id: {
      type: DataTypes.CHAR(36),
      allowNull: false,
      defaultValue: sequelize.literal("gen_random_uuid()::text"),
      primaryKey: true
    },
    nama_klasifikasi: {
      type: DataTypes.STRING(100),
      allowNull: false,
      unique: true
    }
  }, {
    sequelize,
    modelName: 'Klasifikasi',
    tableName: 'klasifikasi',
    timestamps: true,
    underscored: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at'
  });

  return Klasifikasi;
};