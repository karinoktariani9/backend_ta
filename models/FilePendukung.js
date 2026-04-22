'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class FilePendukung extends Model {
    static associate(models) {
      FilePendukung.belongsTo(models.Laporan, {
        foreignKey: 'laporan_id',
        as: 'laporan',
      });
    }
  }

  FilePendukung.init({
    file_id: {
      type: DataTypes.CHAR(36),
      primaryKey: true,
      allowNull: false,
      defaultValue: sequelize.literal("gen_random_uuid()::text"),
    },
    laporan_id: {
      type: DataTypes.CHAR(36),
      allowNull: false,
    },
    nama_file: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },
    path_file: {
      type: DataTypes.STRING(500),
      allowNull: false,
    },
    tipe_file: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    jenis_file: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    ukuran_file: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
  }, {
    sequelize,
    modelName: 'FilePendukung',
    tableName: 'file_pendukung',
    timestamps: true,
    underscored: true,
    createdAt: 'created_at',
    updatedAt: false,
  });

  return FilePendukung;
};