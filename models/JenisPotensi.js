'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class JenisPotensi extends Model {
    static associate(models) {
      JenisPotensi.hasMany(models.DetailLaporanPK, {
        foreignKey: 'jenis_potensi_id',
        as: 'detail_laporan_pk'
      });
    }
  }

  JenisPotensi.init({
    jenis_potensi_id: {
      type: DataTypes.CHAR(36),
      allowNull: false,
      defaultValue: sequelize.literal("gen_random_uuid()::text"),
      primaryKey: true
    },
    nama_potensi: {
      type: DataTypes.STRING(100),
      allowNull: false,
      unique: true
    }
  }, {
    sequelize,
    modelName: 'JenisPotensi',
    tableName: 'jenis_potensi',
    timestamps: true,
    underscored: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at'
  });

  return JenisPotensi;
};