const jwt = require('jsonwebtoken');

const generateToken = (nik, role) => {
  const payload = { nik };
  if (role) payload.role = role;
  return jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE || '1h'
  });
};

module.exports = generateToken;
