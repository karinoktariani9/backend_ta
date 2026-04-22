'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class InstruksiTindakLanjut extends Model {
    static associate(models) {
      InstruksiTindakLanjut.belongsTo(models.Laporan, {
        foreignKey: 'laporan_id',
        as: 'laporan',
      });

      InstruksiTindakLanjut.belongsTo(models.User, {
        foreignKey: 'nik',
        as: 'admin',
      });

      InstruksiTindakLanjut.hasMany(models.FileTindakLanjut, {
        foreignKey: 'instruksi_id',
        as: 'file_tindak_lanjut',
      });
    }
  }

  InstruksiTindakLanjut.init({
    instruksi_id: {
      type: DataTypes.CHAR(36),
      primaryKey: true,
      allowNull: false,
      defaultValue: sequelize.literal("gen_random_uuid()::text"),
    },
    laporan_id: {
      type: DataTypes.CHAR(36),
      allowNull: false,
    },
    nik: {
      type: DataTypes.STRING(16),
      allowNull: false,
    },
    tindak_lanjut: {
      type: DataTypes.ENUM(
        'gubernur_forkopimda',
        'kominda',
        'instansi_terkait',
        'bupati_walikota',
        'lainnya'
      ),
      allowNull: false,
    },
    tindak_lanjut_custom: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    deskripsi_tindakan: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
  }, {
    sequelize,
    modelName: 'InstruksiTindakLanjut',
    tableName: 'instruksi_tindaklanjut',
    timestamps: true,
    underscored: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
  });

  return InstruksiTindakLanjut;
};