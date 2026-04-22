const jwt = require('jsonwebtoken');

const generateRefreshToken = (nik) => {
  return jwt.sign({ nik, type: 'refresh' }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_REFRESH_EXPIRE || '8h'
  });
};

module.exports = generateRefreshToken;
