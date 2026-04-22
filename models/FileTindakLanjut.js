'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class FileTindakLanjut extends Model {
    static associate(models) {
      FileTindakLanjut.belongsTo(models.InstruksiTindakLanjut, {
        foreignKey: 'instruksi_id',
        as: 'instruksi',
      });

      FileTindakLanjut.belongsTo(models.User, {
        foreignKey: 'nik',
        as: 'uploader',
      });
    }
  }

  FileTindakLanjut.init({
    file_id: {
      type: DataTypes.CHAR(36),
      primaryKey: true,
      allowNull: false,
      defaultValue: sequelize.literal("gen_random_uuid()::text"),
    },
    instruksi_id: {
      type: DataTypes.CHAR(36),
      allowNull: false,
    },
    nik: {
      type: DataTypes.STRING(16),
      allowNull: false,
    },
    jenis_dokumen: {
      type: DataTypes.ENUM('hasil_tindaklanjut', 'surat_damai'),
      allowNull: true,
    },
    nama_file: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    path_file: {
      type: DataTypes.STRING(500),
      allowNull: true,
    },
    tipe_file: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    ukuran_file: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    level_sebelum: {
      type: DataTypes.ENUM('rendah', 'sedang', 'tinggi'),
      allowNull: true,
    },
    level_sesudah: {
      type: DataTypes.ENUM('rendah', 'sedang', 'tinggi'),
      allowNull: true,
    },
    status_tindak: {
      type: DataTypes.ENUM('berhasil', 'gagal'),
      allowNull: true,
    },
  }, {
    sequelize,
    modelName: 'FileTindakLanjut',
    tableName: 'file_tindak_lanjut',
    timestamps: true,
    underscored: true,
    createdAt: 'created_at',
    updatedAt: false,
  });

  return FileTindakLanjut;
};