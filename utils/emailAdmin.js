'use strict';
const sendEmail = require('./sendEmail');
const { sequelize } = require('../models');

const emailKeSemuaAdmin = async (subject, htmlContent) => {
  try {
    const admins = await sequelize.query(
      `SELECT u.email, u.nama FROM "user" u 
       WHERE u.role_type = 'admin' AND u.status_akun = true AND u.email IS NOT NULL`,
      { type: sequelize.QueryTypes.SELECT }
    );
    for (const admin of admins) {
      try {
        await sendEmail({
          email: admin.email,
          subject,
          message: htmlContent,
        });
      } catch(e) { console.error(`Gagal kirim email ke ${admin.email}:`, e.message); }
    }
  } catch(e) { console.error('emailKeSemuaAdmin error:', e.message); }
};

module.exports = emailKeSemuaAdmin;