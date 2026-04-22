'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Admin extends Model {
    static associate(models) {
      Admin.belongsTo(models.User, {
        foreignKey: 'nik',
        as: 'user',
      });

      Admin.belongsTo(models.Provinsi, {
        foreignKey: 'kode_prov',
        as: 'provinsi',
      });

      Admin.hasMany(models.InstruksiTindakLanjut, {
        foreignKey: 'nik',
        sourceKey: 'nik',
        as: 'instruksi_tindaklanjut',
      });
    }
  }

  Admin.init({
    nik: {
      type: DataTypes.STRING(16),
      primaryKey: true,
      allowNull: false,
    },
    kode_prov: {
      type: DataTypes.CHAR(2),
      allowNull: false,
    },
    nip: {
      type: DataTypes.CHAR(18),
      allowNull: true,
      unique: true,
    },
  }, {
    sequelize,
    modelName: 'Admin',
    tableName: 'admin',
    timestamps: false,
    underscored: true,
  });

  return Admin;
};