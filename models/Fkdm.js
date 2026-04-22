'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Fkdm extends Model {
    static associate(models) {
      Fkdm.belongsTo(models.User, {
        foreignKey: 'nik',
        as: 'user',
      });

      Fkdm.belongsTo(models.Kabupaten, {
        foreignKey: 'kode_kab',
        as: 'kabupaten',
      });
    }
  }

  Fkdm.init({
    nik: {
      type: DataTypes.STRING(16),
      primaryKey: true,
      allowNull: false,
    },
    kode_kab: {
      type: DataTypes.CHAR(4),
      allowNull: false,
    },
  }, {
    sequelize,
    modelName: 'Fkdm',
    tableName: 'fkdm',
    timestamps: false,
    underscored: true,
  });

  return Fkdm;
};