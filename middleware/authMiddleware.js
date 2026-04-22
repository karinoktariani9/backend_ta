'use strict';

const jwt = require('jsonwebtoken');
const { sequelize } = require('../models');

// role_type_enum: 'admin', 'fkdm', 'kabkota'
// jabatan_enum:  'kepala', 'operator'

const authenticateToken = async (req, res, next) => {
  // Ambil token dari: Authorization header → x-access-token → cookie
  const authHeader = req.headers['authorization'] || req.headers['Authorization'];
  let token = null;

  if (authHeader) {
    const parts = authHeader.split(' ');
    token = parts.length === 2 && parts[0].toLowerCase() === 'bearer'
      ? parts[1]
      : parts[0];
  }

  if (!token && req.headers['x-access-token']) {
    token = String(req.headers['x-access-token']).trim();
  }

  if (!token && typeof req.headers.cookie === 'string') {
    try {
      for (const p of req.headers.cookie.split(';').map(s => s.trim())) {
        const eq = p.indexOf('=');
        if (eq > 0 && p.substring(0, eq).trim() === 'token') {
          token = decodeURIComponent(p.substring(eq + 1).trim());
          break;
        }
      }
    } catch {}
  }

  if (!token) {
    return res.status(401).json({ success: false, message: 'Token autentikasi tidak ditemukan' });
  }

  try {
    if (!process.env.JWT_SECRET) {
      return res.status(500).json({ success: false, message: 'Server configuration error' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Token baru pakai { nik, role }
    const nik  = decoded.nik;
    const role = decoded.role;

    if (!nik) {
      return res.status(401).json({ success: false, message: 'Payload token tidak valid' });
    }

    // Ambil data user dari DB untuk enrichment
    const [rows] = await sequelize.query(
      `SELECT
         u.nik, u.role_type, u.status_akun,
         kku.kode_kab, kku.jabatan AS jabatan
       FROM "user" u
       LEFT JOIN kabupaten_kota_user kku ON kku.nik = u.nik
       WHERE u.nik = $1
       LIMIT 1`,
      { bind: [nik] }
    );

    if (!rows?.length) {
      return res.status(401).json({ success: false, message: 'User tidak ditemukan' });
    }

    const user = rows[0];

    if (!user.status_akun) {
      return res.status(401).json({ success: false, message: 'Akun tidak aktif' });
    }

    // Set req.user — semua controller pakai ini
    req.user = {
      nik:       user.nik,
      role:      user.role_type,        // 'admin' | 'fkdm' | 'kabkota'
      jabatan:   user.jabatan || null,  // 'kepala' | 'operator' | null
      kode_kab:  user.kode_kab || null,
    };

    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, message: 'Token sudah kadaluarsa' });
    }
    return res.status(403).json({ success: false, message: 'Token tidak valid' });
  }
};

// Middleware cek role — pakai di routes yang butuh role spesifik
// Contoh: checkRole(['admin']) atau checkRole(['kabkota', 'admin'])
const checkRole = (roles = []) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Anda harus login terlebih dahulu' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Anda tidak memiliki akses ke resource ini' });
    }
    next();
  };
};

// Middleware cek jabatan — khusus untuk role kabkota
// Contoh: checkJabatan(['kepala']) hanya izinkan kepala
const checkJabatan = (jabatanList = []) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Anda harus login terlebih dahulu' });
    }
    if (!jabatanList.includes(req.user.jabatan)) {
      return res.status(403).json({ success: false, message: 'Jabatan Anda tidak memiliki akses ke resource ini' });
    }
    next();
  };
};

module.exports = { authenticateToken, checkRole, checkJabatan };