// backend/config/database.js
const path = require('path');
require('dotenv').config({
  path: path.join(__dirname, '..', '.env'),
});
const { Sequelize } = require('sequelize');

// Log database connection info (without sensitive data)
if (process.env.NODE_ENV === 'development') {
  console.log('DB CONFIG:', {
    name: process.env.DB_NAME,
    user: process.env.DB_USER,
    host: process.env.DB_HOST,
    port: process.env.DB_PORT || 5432,
    // Password tidak di-log untuk security
  });
}

const sequelize = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASSWORD,
  {
    host: process.env.DB_HOST,
    port: process.env.DB_PORT || 5432,
    dialect: 'postgres',
    timezone: '+07:00',
    logging: process.env.NODE_ENV === 'development' ? console.log : false,
    pool: {
      max: 5,
      min: 0,
      acquire: 30000,
      idle: 10000,
    },
    define: {
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  }
);

// Test connection
const testConnection = async () => {
  try {
    await sequelize.authenticate();
    console.log('✅ Database connection established successfully.');
    return true;
  } catch (error) {
    console.error('❌ Unable to connect to the database:', error.message);
    throw error; // Throw error so server.js can handle it
  }
};

module.exports = { sequelize, testConnection };