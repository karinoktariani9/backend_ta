'use strict';

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { sequelize } = require('../models');
const { emitToAll } = require('../socket');
const generateToken = require('../utils/generateToken');
const generateRefreshToken = require('../utils/generateRefreshToken');
const sendEmail = require('../utils/sendEmail');

// ─── Konstanta ────────────────────────────────────────────────────────────────
const failedLoginTracker = new Map();
const LOCK_THRESHOLD   = 5;
const LOCK_WINDOW_MS   = 15 * 60 * 1000;
const LOCK_DURATION_MS = 10 * 60 * 1000;

const ROLE_MAP = {
  admin:   'admin',
  fkdm:    'fkdm',
  kabkota: 'kabkota',
  operator:'kabkota',
  kepala:  'kabkota',
};

const JABATAN_MAP = {
  operator: 'operator',
  kepala:   'kepala',
  kabkota:  'operator',
};

const normalizeRole    = (r) => ROLE_MAP[String(r || '').toLowerCase()] || r;
const normalizeJabatan = (r) => JABATAN_MAP[String(r || '').toLowerCase()] || 'operator';

// ─── Helper: cookie options ───────────────────────────────────────────────────
const cookieOpts = (maxAgeMs) => {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: isProd,
    secure:   isProd,
    sameSite: isProd ? 'None' : 'Lax',
    path:     '/',
    maxAge:   maxAgeMs,
  };
};

// ─── Helper: notif ke semua admin ─────────────────────────────────────────────
// FIX: query pakai replacements, bukan bind
async function notifAdmins(tipe, judul, pesan, link) {
  try {
    const admins = await sequelize.query(
      `SELECT nik FROM "user" WHERE role_type = 'admin'`,
      { type: sequelize.QueryTypes.SELECT }
    );
    for (const adm of (admins || [])) {
      await sequelize.query(
        `INSERT INTO notifikasi (notif_id, nik, tipe, judul, pesan, link_target, is_read, created_at)
         VALUES (gen_random_uuid()::text, :nik, :tipe, :judul, :pesan, :link, FALSE, NOW())`,
        { replacements: { nik: adm.nik, tipe, judul, pesan, link: link || null } }
      );
    }
  } catch (e) {
    console.warn('notifAdmins error:', e?.message);
  }
}

// ─── Helper: ambil data lengkap user berdasarkan nik ─────────────────────────
// FIX: tambah u.no_hp di SELECT
async function getUserByNik(nik) {
  const row = await sequelize.query(
    `SELECT
       u.nik, u.email, u.nama, u.no_hp, u.role_type, u.status_akun,
       u.tanggal_terdaftar, u.jabatan, u.kode_prov,
       u.password,
       a.nip           AS admin_nip,
       a.kode_prov     AS admin_kode_prov,
       f.kode_kab      AS fkdm_kode_kab,
       kk_f.nama_kabkota AS fkdm_kabupaten,
       kku.kode_kab    AS kbp_kode_kab,
       kku.nip         AS kbp_nip,
       kku.jabatan     AS kbp_jabatan,
       kk_kbu.nama_kabkota AS kbp_kabupaten
     FROM "user" u
     LEFT JOIN admin a ON a.nik = u.nik
     LEFT JOIN fkdm f ON f.nik = u.nik
     LEFT JOIN kabupaten_kota kk_f ON kk_f.kode_kab = f.kode_kab
     LEFT JOIN kabupaten_kota_user kku ON kku.nik = u.nik
     LEFT JOIN kabupaten_kota kk_kbu ON kk_kbu.kode_kab = kku.kode_kab
     WHERE u.nik = :nik
     LIMIT 1`,
    { replacements: { nik }, type: sequelize.QueryTypes.SELECT }
  );
  return row?.[0] || null;
}

// ─── Helper: format response user ────────────────────────────────────────────
function formatUserResponse(row) {
  const role = row.role_type;
  let region = null, instansi = null, nip = '-', kabupaten = null, jabatan = null;

  if (role === 'admin') {
    region   = process.env.ADMIN_REGION   || 'Provinsi Sumatera Barat';
    instansi = process.env.ADMIN_INSTANSI || 'Badan Kesbangpol Provinsi Sumatera Barat';
    nip      = row.admin_nip || '-';
  } else if (role === 'fkdm') {
    region    = row.fkdm_kabupaten || 'Kabupaten/Kota';
    kabupaten = row.fkdm_kode_kab
      ? { kode_kab: row.fkdm_kode_kab, nama_kabkota: row.fkdm_kabupaten }
      : null;
  } else if (role === 'kabkota') {
    region    = row.kbp_kabupaten || 'Kabupaten/Kota';
    instansi  = row.kbp_kabupaten
      ? `Badan Kesbangpol ${row.kbp_kabupaten.replace(/^(Kabupaten|Kota)\s+/i, '').trim()}`
      : null;
    nip       = row.kbp_nip || '-';
    jabatan   = row.kbp_jabatan || null;
    kabupaten = row.kbp_kode_kab
      ? { kode_kab: row.kbp_kode_kab, nama_kabkota: row.kbp_kabupaten }
      : null;
  }

  return {
    nik:               row.nik,
    name:              row.nama || '-',
    email:             row.email,
    no_hp:             row.no_hp || null,
    role:              role,
    jabatan,
    region,
    instansi,
    nip,
    kabupaten,
    tanggal_terdaftar: row.tanggal_terdaftar,
    status_akun:       row.status_akun,
  };
}

// ─── LOGIN ────────────────────────────────────────────────────────────────────
exports.login = async (req, res) => {
  try {
    const identifier = (req.body?.email || '').toString().trim();
    const password   = req.body?.password;

    if (!identifier || !password) {
      return res.status(400).json({ success: false, message: 'Email/NIP dan password harus diisi' });
    }

    const key   = identifier.toLowerCase();
    const now   = Date.now();
    const entry = failedLoginTracker.get(key);
    if (entry?.lockUntil && now < entry.lockUntil) {
      return res.status(429).json({ success: false, message: 'Terlalu banyak percobaan. Coba lagi beberapa menit.' });
    }

    let userRow = null;

    const byEmail = await sequelize.query(
      `SELECT nik FROM "user" WHERE lower(email) = lower(:identifier) LIMIT 1`,
      { replacements: { identifier }, type: sequelize.QueryTypes.SELECT }
    );
    if (byEmail?.length) userRow = await getUserByNik(byEmail[0].nik);

    if (!userRow) {
      const byAdminNip = await sequelize.query(
        `SELECT u.nik FROM "user" u JOIN admin a ON a.nik = u.nik WHERE a.nip = :identifier LIMIT 1`,
        { replacements: { identifier }, type: sequelize.QueryTypes.SELECT }
      );
      if (byAdminNip?.length) userRow = await getUserByNik(byAdminNip[0].nik);
    }

    if (!userRow) {
      const byKbuNip = await sequelize.query(
        `SELECT u.nik FROM "user" u JOIN kabupaten_kota_user kku ON kku.nik = u.nik WHERE kku.nip = :identifier LIMIT 1`,
        { replacements: { identifier }, type: sequelize.QueryTypes.SELECT }
      );
      if (byKbuNip?.length) userRow = await getUserByNik(byKbuNip[0].nik);
    }

    if (!userRow) {
      return res.status(401).json({ success: false, message: 'Email/NIP atau password salah' });
    }

    const isMatch = await bcrypt.compare(password, userRow.password || '');
    if (!isMatch) {
      const e = failedLoginTracker.get(key) || { attempts: [], lockUntil: null };
      e.attempts = (e.attempts || []).filter((t) => t >= now - LOCK_WINDOW_MS);
      e.attempts.push(now);
      if (e.attempts.length >= LOCK_THRESHOLD) e.lockUntil = now + LOCK_DURATION_MS;
      failedLoginTracker.set(key, e);
      return res.status(401).json({ success: false, message: 'Email/NIP atau password salah' });
    }
    failedLoginTracker.delete(key);

    if (!userRow.status_akun) {
      return res.status(401).json({ success: false, message: 'Akun Anda belum aktif. Hubungi administrator.' });
    }

    const token        = generateToken(userRow.nik, userRow.role_type);
    const refreshToken = generateRefreshToken(userRow.nik);

    res.cookie('token',         token,        cookieOpts(8 * 60 * 60 * 1000));
    res.cookie('refresh_token', refreshToken, { ...cookieOpts(8 * 60 * 60 * 1000), httpOnly: true });

    return res.status(200).json({
      success: true,
      message: 'Login berhasil',
      data: { token, ...formatUserResponse(userRow) },
    });
    // SLA check untuk semua laporan aktif operator saat login
    if (userRow.role_type === 'kabkota') {
      try {
        const { checkAndEnforceSLA } = require('./laporanPkController');
        const activeLaporan = await sequelize.query(
          `SELECT l.laporan_id FROM laporan l
           JOIN detail_laporan_pk dpk ON dpk.laporan_id = l.laporan_id
           WHERE dpk.created_by_nik = :nik AND dpk.selesai_at IS NULL AND l.status_validasi = 'diterima'`,
          { replacements: { nik: userRow.nik }, type: sequelize.QueryTypes.SELECT }
        );
        for (const lap of activeLaporan) {
          checkAndEnforceSLA(lap.laporan_id).catch(() => {});
        }
      } catch(e) { console.error('SLA login check error:', e.message); }
    }
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ success: false, message: 'Terjadi kesalahan saat login', error: process.env.NODE_ENV === 'development' ? error.message : undefined });
  }
};

// ─── REGISTER ─────────────────────────────────────────────────────────────────
exports.register = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { name, email, password, role, kode_kab, nip, nik, no_hp } = req.body || {};

    // validasi field wajib
    if (!name || !email || !password || !role || !nik) {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'Nama, email, password, role, dan NIK wajib diisi' });
    }

    const roleNorm = normalizeRole(role);
    if (!['fkdm', 'kabkota'].includes(roleNorm)) {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'Role tidak valid. Registrasi hanya untuk fkdm atau kabkota' });
    }

    const emailTrim = email.toString().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim)) {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'Format email tidak valid' });
    }

    const nikTrim = nik.toString().trim();
    if (!/^\d{16}$/.test(nikTrim)) {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'NIK harus 16 digit angka' });
    }

    // validasi password
    if (password.length < 8) {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'Password minimal 8 karakter' });
    }
    if (!/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/.test(password)) {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'Password harus mengandung huruf besar, huruf kecil, dan angka' });
    }

    const nipTrim = (nip || '').toString().trim();
    if (roleNorm === 'kabkota' && (!nipTrim || !/^\d{18}$/.test(nipTrim))) {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'NIP wajib 18 digit angka untuk operator/kepala' });
    }

    // validasi no_hp wajib
    const noHpTrim = (no_hp || '').toString().trim();
    if (!noHpTrim) {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'Nomor HP wajib diisi' });
    }
    if (!/^\d{10,15}$/.test(noHpTrim)) {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'Format nomor HP tidak valid (10-15 digit angka)' });
    }

    if (!kode_kab) {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'Kabupaten/Kota wajib dipilih' });
    }

    const [kabRow] = await sequelize.query(
      `SELECT kode_prov FROM kabupaten_kota WHERE kode_kab = :kode_kab LIMIT 1`,
      { replacements: { kode_kab }, type: sequelize.QueryTypes.SELECT, transaction: t }
    );
    if (!kabRow) {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'Kabupaten/Kota tidak ditemukan' });
    }
    const kode_prov = kabRow.kode_prov;

    // cek duplikat NIK
    const existNik = await sequelize.query(
      `SELECT 1 FROM "user" WHERE nik = :nik LIMIT 1`,
      { replacements: { nik: nikTrim }, type: sequelize.QueryTypes.SELECT, transaction: t }
    );
    if (existNik?.length) {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'NIK sudah terdaftar' });
    }

    // cek duplikat email
    const existEmail = await sequelize.query(
      `SELECT 1 FROM "user" WHERE lower(email) = lower(:email) LIMIT 1`,
      { replacements: { email }, type: sequelize.QueryTypes.SELECT, transaction: t }
    );
    if (existEmail?.length) {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'Email sudah terdaftar' });
    }

    // cek duplikat no_hp
    const existHp = await sequelize.query(
      `SELECT 1 FROM "user" WHERE no_hp = :no_hp LIMIT 1`,
      { replacements: { no_hp: noHpTrim }, type: sequelize.QueryTypes.SELECT, transaction: t }
    );
    if (existHp?.length) {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'Nomor HP sudah terdaftar' });
    }

    // cek duplikat NIP (khusus kabkota)
    if (roleNorm === 'kabkota') {
      const existNip = await sequelize.query(
        `SELECT 1 FROM kabupaten_kota_user WHERE nip = :nip LIMIT 1`,
        { replacements: { nip: nipTrim }, type: sequelize.QueryTypes.SELECT, transaction: t }
      );
      if (existNip?.length) {
        await t.rollback();
        return res.status(400).json({ success: false, message: 'NIP sudah terdaftar' });
      }
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const jabatan      = normalizeJabatan(role);

    await sequelize.query(
      `INSERT INTO "user" (nik, kode_prov, email, password, nama, no_hp, role_type, status_akun, tanggal_terdaftar)
       VALUES (:nik, :kode_prov, :email, :password, :nama, :no_hp, :role_type, FALSE, NOW())`,
      { replacements: { nik: nikTrim, kode_prov, email: email.toLowerCase(), password: passwordHash, nama: name, no_hp: noHpTrim, role_type: roleNorm }, transaction: t }
    );

    if (roleNorm === 'fkdm') {
      await sequelize.query(
        `INSERT INTO fkdm (nik, kode_kab) VALUES (:nik, :kode_kab)`,
        { replacements: { nik: nikTrim, kode_kab }, transaction: t }
      );
    } else {
      const existKabJabatan = await sequelize.query(
        `SELECT 1 FROM kabupaten_kota_user kku JOIN "user" u ON u.nik = kku.nik WHERE kku.kode_kab = :kode_kab AND kku.jabatan = :jabatan AND u.status_akun = true LIMIT 1`,
        { replacements: { kode_kab, jabatan }, type: sequelize.QueryTypes.SELECT, transaction: t }
      );
      if (existKabJabatan?.length) {
        await t.rollback();
        const jabatanLabel = jabatan === 'kepala' ? 'Kepala' : 'Operator';
        return res.status(409).json({ success: false, message: `Kabupaten/kota ini sudah memiliki ${jabatanLabel}. Hanya boleh 1 ${jabatanLabel} per kabupaten/kota.` });
      }
      await sequelize.query(
        `INSERT INTO kabupaten_kota_user (nik, kode_kab, nip, jabatan) VALUES (:nik, :kode_kab, :nip, :jabatan)`,
        { replacements: { nik: nikTrim, kode_kab, nip: nipTrim, jabatan }, transaction: t }
      );
    }

    await t.commit();

    const roleLabel = roleNorm === 'fkdm' ? 'Anggota FKDM' : `${jabatan === 'kepala' ? 'Kepala' : 'Operator'} Kesbangpol Kab/Kota`;
    await notifAdmins(
      'registrasi_user_baru',
      'Registrasi akun baru',
      `${roleLabel} baru mendaftar: ${name} (${email}). Silakan validasi di menu Kelola Pengguna.`,
      '/admin/pengguna'
    );

    emitToAll('user_baru', {});
    return res.status(201).json({ success: true, message: 'Registrasi berhasil. Menunggu aktivasi oleh admin.' });
  } catch (error) {
    try { await t.rollback(); } catch {}
    console.error('Register error:', error);
    return res.status(500).json({ success: false, message: 'Terjadi kesalahan saat registrasi', error: process.env.NODE_ENV === 'development' ? error.message : undefined });
  }
};

// ─── GET ME ───────────────────────────────────────────────────────────────────
exports.getMe = async (req, res) => {
  try {
    const nik = req.user?.nik;
    if (!nik) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const row = await getUserByNik(nik);
    if (!row) return res.status(404).json({ success: false, message: 'User tidak ditemukan' });

    return res.status(200).json({
      success: true,
      message: 'Berhasil mengambil data user',
      data: formatUserResponse(row),
    });
  } catch (error) {
    console.error('GetMe error:', error);
    return res.status(500).json({ success: false, message: 'Terjadi kesalahan', error: process.env.NODE_ENV === 'development' ? error.message : undefined });
  }
};

// ─── UPDATE PROFILE ───────────────────────────────────────────────────────────
// FIX: tambah no_hp bisa diupdate
exports.updateProfile = async (req, res) => {
  try {
    const nik = req.user?.nik;
    if (!nik) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const { name, email, no_hp } = req.body || {};
    const fields = [];
    const replacements = { nik };

    if (name?.trim())  { fields.push('nama = :nama');   replacements.nama  = name.trim(); }
    if (email?.trim()) { fields.push('email = :email'); replacements.email = email.trim().toLowerCase(); }
    if (no_hp !== undefined) {
      fields.push('no_hp = :no_hp');
      replacements.no_hp = (no_hp || '').toString().trim() || null;
    }

    if (!fields.length) {
      return res.status(400).json({ success: false, message: 'Tidak ada data yang diubah' });
    }

    await sequelize.query(
      `UPDATE "user" SET ${fields.join(', ')} WHERE nik = :nik`,
      { replacements }
    );

    return exports.getMe(req, res);
  } catch (error) {
    console.error('UpdateProfile error:', error);
    return res.status(500).json({ success: false, message: 'Gagal memperbarui profil', error: error.message });
  }
};

// ─── CHANGE PASSWORD ──────────────────────────────────────────────────────────
exports.changePassword = async (req, res) => {
  try {
    const nik = req.user?.nik;
    if (!nik) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const { current_password, new_password } = req.body || {};
    if (!current_password || !new_password) {
      return res.status(400).json({ success: false, message: 'Password sekarang dan baru wajib diisi' });
    }

    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(new_password)) {
      return res.status(400).json({ success: false, message: 'Password baru minimal 8 karakter, mengandung huruf besar, kecil, dan angka' });
    }

    const [pwRow] = await sequelize.query(
      `SELECT password FROM "user" WHERE nik = :nik LIMIT 1`,
      { replacements: { nik }, type: sequelize.QueryTypes.SELECT }
    );
    if (!pwRow) return res.status(404).json({ success: false, message: 'User tidak ditemukan' });

    const ok = await bcrypt.compare(current_password, pwRow.password);
    if (!ok) return res.status(400).json({ success: false, message: 'Password sekarang tidak sesuai' });

    const hash = await bcrypt.hash(new_password, 10);
    await sequelize.query(
      `UPDATE "user" SET password = :password WHERE nik = :nik`,
      { replacements: { password: hash, nik } }
    );

    res.clearCookie('token',         { path: '/' });
    res.clearCookie('refresh_token', { path: '/' });

    return res.status(200).json({ success: true, message: 'Password berhasil diperbarui. Silakan login kembali.' });
  } catch (error) {
    console.error('ChangePassword error:', error);
    return res.status(500).json({ success: false, message: 'Terjadi kesalahan', error: error.message });
  }
};

// ─── FORGOT PASSWORD ──────────────────────────────────────────────────────────
exports.forgotPassword = async (req, res) => {
  try {
    const email = (req.body?.email || '').toString().trim();
    if (!email) return res.status(400).json({ success: false, message: 'Email harus diisi' });

    const [userRow] = await sequelize.query(
      `SELECT nik, email FROM "user" WHERE lower(email) = lower(:email) LIMIT 1`,
      { replacements: { email }, type: sequelize.QueryTypes.SELECT }
    );
    if (!userRow) return res.status(404).json({ success: false, message: 'Email tidak ditemukan' });

    const jwt = require('jsonwebtoken');
    const resetToken = jwt.sign({ nik: userRow.nik, type: 'reset' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const hash       = crypto.createHash('sha256').update(resetToken).digest('hex');
    const expiresAt  = new Date(Date.now() + 60 * 60 * 1000);

    await sequelize.query(
      `UPDATE "user" SET reset_token_hash = :hash, reset_token_expires_at = :expires WHERE nik = :nik`,
      { replacements: { hash, expires: expiresAt, nik: userRow.nik } }
    );

    const resetUrl = `${process.env.FRONTEND_URL}/reset-password?token=${resetToken}`;
    const message  = `
      <h1>Reset Password</h1>
      <p>Klik link berikut untuk mereset password Anda:</p>
      <a href="${resetUrl}" style="padding:10px 20px;background:#2B4C9F;color:white;text-decoration:none;border-radius:5px;">Reset Password</a>
      <p>Link berlaku 1 jam. Abaikan jika tidak merasa meminta reset.</p>
    `;

    await sendEmail({ email: userRow.email, subject: 'Reset Password - SITIMDU', message });
    return res.status(200).json({ success: true, message: 'Email reset password telah dikirim' });
  } catch (error) {
    console.error('ForgotPassword error:', error);
    return res.status(500).json({ success: false, message: 'Terjadi kesalahan', error: process.env.NODE_ENV === 'development' ? error.message : undefined });
  }
};

// ─── RESET PASSWORD ───────────────────────────────────────────────────────────
exports.resetPassword = async (req, res) => {
  try {
    const { token, password } = req.body || {};
    if (!token || !password) return res.status(400).json({ success: false, message: 'Token dan password harus diisi' });

    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(password)) {
      return res.status(400).json({ success: false, message: 'Password minimal 8 karakter, mengandung huruf besar, kecil, dan angka' });
    }

    const jwt = require('jsonwebtoken');
    let decoded;
    try { decoded = jwt.verify(token, process.env.JWT_SECRET); }
    catch { return res.status(400).json({ success: false, message: 'Token tidak valid atau sudah kadaluarsa' }); }

    if (decoded?.type !== 'reset' || !decoded?.nik) {
      return res.status(400).json({ success: false, message: 'Token tidak valid' });
    }

    const hash = crypto.createHash('sha256').update(token).digest('hex');
    const [tokenRow] = await sequelize.query(
      `SELECT nik FROM "user"
       WHERE nik = :nik AND reset_token_hash = :hash
         AND reset_token_expires_at IS NOT NULL AND reset_token_expires_at > NOW()
       LIMIT 1`,
      { replacements: { nik: decoded.nik, hash }, type: sequelize.QueryTypes.SELECT }
    );
    if (!tokenRow) return res.status(400).json({ success: false, message: 'Token tidak valid atau sudah kadaluarsa' });

    const newHash = await bcrypt.hash(password, 10);
    await sequelize.query(
      `UPDATE "user" SET password = :password, reset_token_hash = NULL, reset_token_expires_at = NULL WHERE nik = :nik`,
      { replacements: { password: newHash, nik: decoded.nik } }
    );

    return res.status(200).json({ success: true, message: 'Password berhasil direset' });
  } catch (error) {
    console.error('ResetPassword error:', error);
    return res.status(500).json({ success: false, message: 'Terjadi kesalahan', error: process.env.NODE_ENV === 'development' ? error.message : undefined });
  }
};

// ─── REFRESH TOKEN ────────────────────────────────────────────────────────────
exports.refresh = async (req, res) => {
  try {
    const cookies = Object.fromEntries(
      (req.headers.cookie || '').split(';').map((c) => c.trim()).filter(Boolean).map((c) => {
        const eq = c.indexOf('=');
        return eq === -1 ? [c, ''] : [c.slice(0, eq).trim(), decodeURIComponent(c.slice(eq + 1))];
      })
    );
    const refreshToken = cookies['refresh_token'];
    if (!refreshToken) return res.status(401).json({ success: false, message: 'No refresh token' });

    const jwt = require('jsonwebtoken');
    let decoded;
    try { decoded = jwt.verify(refreshToken, process.env.JWT_SECRET); }
    catch { return res.status(401).json({ success: false, message: 'Invalid refresh token' }); }

    if (decoded?.type && decoded.type !== 'refresh') {
      return res.status(401).json({ success: false, message: 'Token type invalid' });
    }

    const nik = decoded?.nik || decoded?.id;
    if (!nik) return res.status(401).json({ success: false, message: 'Invalid token payload' });

    const [userRow] = await sequelize.query(
      `SELECT nik, role_type FROM "user" WHERE nik = :nik LIMIT 1`,
      { replacements: { nik }, type: sequelize.QueryTypes.SELECT }
    );
    if (!userRow) return res.status(401).json({ success: false, message: 'User tidak ditemukan' });

    const accessToken     = generateToken(userRow.nik, userRow.role_type);
    const newRefreshToken = generateRefreshToken(userRow.nik);

    res.cookie('token',         accessToken,      cookieOpts(8 * 60 * 60 * 1000));
    res.cookie('refresh_token', newRefreshToken,  { ...cookieOpts(8 * 60 * 60 * 1000), httpOnly: true });

    return res.status(200).json({ success: true, message: 'Token refreshed', token: accessToken });
  } catch (error) {
    console.error('Refresh error:', error);
    return res.status(500).json({ success: false, message: 'Gagal refresh token' });
  }
};

// ─── LOGOUT ───────────────────────────────────────────────────────────────────
exports.logout = async (req, res) => {
  res.clearCookie('token',         { path: '/' });
  res.clearCookie('refresh_token', { path: '/' });
  return res.status(200).json({ success: true, message: 'Logged out' });
};

// ─── FORCE RESET PASSWORD (DEV/MAINTENANCE) ───────────────────────────────────
exports.forceResetPassword = async (req, res) => {
  try {
    const { email, new_password, secret } = req.body || {};
    if (!email || !new_password || !secret) {
      return res.status(400).json({ success: false, message: 'email, new_password, dan secret wajib diisi' });
    }
    if (secret !== process.env.AUTH_MAINTENANCE_SECRET) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    const [userRow] = await sequelize.query(
      `SELECT nik FROM "user" WHERE lower(email) = lower(:email) LIMIT 1`,
      { replacements: { email }, type: sequelize.QueryTypes.SELECT }
    );
    if (!userRow) return res.status(404).json({ success: false, message: 'User tidak ditemukan' });

    const hash = await bcrypt.hash(new_password, 10);
    await sequelize.query(
      `UPDATE "user" SET password = :password WHERE nik = :nik`,
      { replacements: { password: hash, nik: userRow.nik } }
    );
    return res.status(200).json({ success: true, message: 'Password telah di-reset' });
  } catch (error) {
    console.error('ForceReset error:', error);
    return res.status(500).json({ success: false, message: 'Gagal reset password' });
  }
};
