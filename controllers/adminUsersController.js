'use strict';
const { emitToAll } = require('../socket');

const bcrypt = require('bcryptjs');
const { sequelize } = require('../models');

// ─── HELPER: tangkap error duplicate key dari PostgreSQL ─────────────────────
const handleDuplicateError = (err) => {
  // PostgreSQL error code 23505 = unique_violation
  const code   = err.original?.code || err.parent?.code || err.code || '';
  const detail = err.original?.detail || err.parent?.detail || err.detail || '';
  if (code === '23505') {
    if (detail.includes('nip'))   return 'NIP sudah digunakan oleh pengguna lain.';
    if (detail.includes('email')) return 'Email sudah terdaftar.';
    if (detail.includes('nik'))   return 'NIK sudah terdaftar.';
    return 'Data sudah digunakan oleh pengguna lain (duplikat).';
  }
  return null;
};

// ─── HELPER ───────────────────────────────────────────────────────────────────
const getUserFull = async (nik) => {
  const row = await sequelize.query(
    `SELECT
       u.nik, u.nama, u.email, u.no_hp, u.role_type, u.status_akun,
       u.tanggal_terdaftar, u.kode_prov,
       a.nip            AS admin_nip,
       ap.nama_provinsi AS admin_nama_prov,
       k.nip            AS kbu_nip,
       k.jabatan        AS kbu_jabatan,
       k.kode_kab       AS kbu_kode_kab,
       kb.nama_kabkota  AS kbu_nama_kab,
       f.kode_kab       AS fkdm_kode_kab,
       fk.nama_kabkota  AS fkdm_nama_kab
     FROM "user" u
     LEFT JOIN admin a ON a.nik = u.nik
     LEFT JOIN provinsi ap ON ap.kode_prov = a.kode_prov
     LEFT JOIN kabupaten_kota_user k ON k.nik = u.nik
     LEFT JOIN kabupaten_kota kb ON kb.kode_kab = k.kode_kab
     LEFT JOIN fkdm f ON f.nik = u.nik
     LEFT JOIN kabupaten_kota fk ON fk.kode_kab = f.kode_kab
     WHERE u.nik = :nik
     LIMIT 1`,
    { replacements: { nik }, type: sequelize.QueryTypes.SELECT }
  );
  return row?.[0] || null;
};

// ─── LIST USERS ───────────────────────────────────────────────────────────────
exports.listUsers = async (req, res) => {
  try {
    const { role_type, kode_kab, search = '', page = 1, limit = 20, status_akun } = req.query;
    const pg     = Math.max(1, parseInt(page) || 1);
    const lim    = Math.min(100, Math.max(1, parseInt(limit) || 20));
    const offset = (pg - 1) * lim;

    const conditions   = ['1=1'];
    const replacements = {};

    if (role_type)     { conditions.push('u.role_type = :role_type'); replacements.role_type = role_type; }
    if (search.trim()) { conditions.push('(u.nama ILIKE :search OR u.email ILIKE :search OR u.nik ILIKE :search)'); replacements.search = `%${search.trim()}%`; }
    if (kode_kab)      { conditions.push('(k.kode_kab = :kode_kab OR f.kode_kab = :kode_kab)'); replacements.kode_kab = kode_kab; }
    if (status_akun !== undefined && status_akun !== '') { conditions.push('u.status_akun = :status_akun'); replacements.status_akun = status_akun === 'true' || status_akun === true; }

    const whereClause = conditions.join(' AND ');
    const baseJoin = `
      FROM "user" u
      LEFT JOIN admin a ON a.nik = u.nik
      LEFT JOIN kabupaten_kota_user k ON k.nik = u.nik
      LEFT JOIN kabupaten_kota kb ON kb.kode_kab = k.kode_kab
      LEFT JOIN fkdm f ON f.nik = u.nik
      LEFT JOIN kabupaten_kota fk ON fk.kode_kab = f.kode_kab
      WHERE ${whereClause}`;

    const [countRow] = await sequelize.query(
      `SELECT COUNT(DISTINCT u.nik)::int AS total ${baseJoin}`,
      { replacements, type: sequelize.QueryTypes.SELECT }
    );
    const total = countRow?.total || 0;

    const rows = await sequelize.query(
      `SELECT DISTINCT ON (u.status_akun, u.tanggal_terdaftar, u.nik)
         u.nik, u.nama, u.email, u.no_hp, u.role_type, u.status_akun,
         u.tanggal_terdaftar,
         a.nip           AS admin_nip,
         a.kode_prov     AS admin_kode_prov,
         k.nip           AS kbu_nip,
         k.jabatan       AS kbu_jabatan,
         k.kode_kab      AS kbu_kode_kab,
         kb.nama_kabkota AS kbu_nama_kab,
         f.kode_kab      AS fkdm_kode_kab,
         fk.nama_kabkota AS fkdm_nama_kab
       ${baseJoin}
       ORDER BY u.status_akun DESC, u.tanggal_terdaftar DESC, u.nik ASC
       LIMIT :limit OFFSET :offset`,
      { replacements: { ...replacements, limit: lim, offset }, type: sequelize.QueryTypes.SELECT }
    );

    return res.json({
      success: true,
      data: rows,
      pagination: { total, page: pg, limit: lim, totalPages: Math.ceil(total / lim) },
    });
  } catch (err) {
    console.error('listUsers error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengambil data user', error: process.env.NODE_ENV === 'development' ? err.message : undefined });
  }
};

// ─── GET USER BY NIK ──────────────────────────────────────────────────────────
exports.getUserByNik = async (req, res) => {
  try {
    const user = await getUserFull(req.params.nik);
    if (!user) return res.status(404).json({ success: false, message: 'User tidak ditemukan' });
    return res.json({ success: true, data: user });
  } catch (err) {
    console.error('getUserByNik error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengambil data user' });
  }
};

// ─── CREATE USER ──────────────────────────────────────────────────────────────
exports.createUser = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { nik, nama, email, password, role_type, kode_prov, kode_kab, jabatan, nip, no_hp } = req.body;

    if (!nik || !nama || !email || !password || !role_type) {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'nik, nama, email, password, role_type wajib diisi' });
    }
    if (!['admin', 'fkdm', 'kabkota'].includes(role_type)) {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'role_type tidak valid. Gunakan: admin, fkdm, kabkota' });
    }

    const exist = await sequelize.query(
      `SELECT nik FROM "user" WHERE nik = :nik OR lower(email) = lower(:email) LIMIT 1`,
      { replacements: { nik, email }, type: sequelize.QueryTypes.SELECT, transaction: t }
    );
    if (exist?.length) {
      await t.rollback();
      return res.status(409).json({ success: false, message: 'NIK atau email sudah terdaftar' });
    }

    // Cek duplikat NIP untuk admin dan kabkota
    const nipTrim = (nip || '').toString().trim();
    if ((role_type === 'admin' || role_type === 'kabkota') && nipTrim) {
      const existNipAdmin = await sequelize.query(
        `SELECT 1 FROM admin WHERE nip = :nip LIMIT 1`,
        { replacements: { nip: nipTrim }, type: sequelize.QueryTypes.SELECT, transaction: t }
      );
      if (existNipAdmin?.length) {
        await t.rollback();
        return res.status(409).json({ success: false, message: 'NIP sudah digunakan oleh pengguna lain.' });
      }
      const existNipKbu = await sequelize.query(
        `SELECT 1 FROM kabupaten_kota_user WHERE nip = :nip LIMIT 1`,
        { replacements: { nip: nipTrim }, type: sequelize.QueryTypes.SELECT, transaction: t }
      );
      if (existNipKbu?.length) {
        await t.rollback();
        return res.status(409).json({ success: false, message: 'NIP sudah digunakan oleh pengguna lain.' });
      }
    }

    let kodeProv = kode_prov;
    if (!kodeProv && kode_kab) {
      const [kab] = await sequelize.query(
        `SELECT kode_prov FROM kabupaten_kota WHERE kode_kab = :kode_kab LIMIT 1`,
        { replacements: { kode_kab }, type: sequelize.QueryTypes.SELECT, transaction: t }
      );
      kodeProv = kab?.kode_prov;
    }
    if (!kodeProv) {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'kode_prov atau kode_kab wajib diisi' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const noHpVal        = (no_hp || '').toString().trim() || '-';

    await sequelize.query(
      `INSERT INTO "user" (nik, kode_prov, nama, email, no_hp, password, role_type, status_akun, tanggal_terdaftar)
       VALUES (:nik, :kode_prov, :nama, :email, :no_hp, :password, :role_type, TRUE, NOW())`,
      { replacements: { nik, kode_prov: kodeProv, nama, email: email.toLowerCase(), no_hp: noHpVal, password: hashedPassword, role_type }, transaction: t }
    );

    if (role_type === 'admin') {
      await sequelize.query(
        `INSERT INTO admin (nik, kode_prov, nip) VALUES (:nik, :kode_prov, :nip)`,
        { replacements: { nik, kode_prov: kodeProv, nip: nipTrim || null }, transaction: t }
      );
    } else if (role_type === 'kabkota') {
      if (!kode_kab) { await t.rollback(); return res.status(400).json({ success: false, message: 'kode_kab wajib untuk kabkota' }); }
      const jabatanVal = ['kepala', 'operator'].includes(jabatan) ? jabatan : 'operator';
      const existKabJabatan = await sequelize.query(
        `SELECT 1 FROM kabupaten_kota_user k JOIN "user" u ON u.nik = k.nik WHERE k.kode_kab = :kode_kab AND k.jabatan = :jabatan AND u.status_akun = true LIMIT 1`,
        { replacements: { kode_kab, jabatan: jabatanVal }, type: sequelize.QueryTypes.SELECT, transaction: t }
      );
      if (existKabJabatan?.length) {
        await t.rollback();
        const jabatanLabel = jabatanVal === 'kepala' ? 'Kepala' : 'Operator';
        return res.status(409).json({ success: false, message: `Kabupaten/kota ini sudah memiliki ${jabatanLabel}. Hanya boleh 1 ${jabatanLabel} per kabupaten/kota.` });
      }
      await sequelize.query(
        `INSERT INTO kabupaten_kota_user (nik, kode_kab, nip, jabatan) VALUES (:nik, :kode_kab, :nip, :jabatan)`,
        { replacements: { nik, kode_kab, nip: nipTrim || null, jabatan: jabatanVal }, transaction: t }
      );
    } else if (role_type === 'fkdm') {
      if (!kode_kab) { await t.rollback(); return res.status(400).json({ success: false, message: 'kode_kab wajib untuk fkdm' }); }
      await sequelize.query(
        `INSERT INTO fkdm (nik, kode_kab) VALUES (:nik, :kode_kab)`,
        { replacements: { nik, kode_kab }, transaction: t }
      );
    }

    await t.commit();
    const newUser = await getUserFull(nik);
    emitToAll('user_baru', {});
      return res.status(201).json({ success: true, message: 'User berhasil dibuat', data: newUser });
  } catch (err) {
    try { await t.rollback(); } catch {}
    console.error('createUser error:', err);
    const dupMsg = handleDuplicateError(err);
    if (dupMsg) return res.status(409).json({ success: false, message: dupMsg });
    return res.status(500).json({ success: false, message: 'Gagal membuat user', error: process.env.NODE_ENV === 'development' ? err.message : undefined });
  }
};

// ─── UPDATE USER ──────────────────────────────────────────────────────────────
exports.updateUser = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { nik } = req.params;
    const { nama, email, status_akun, password, nip, jabatan, kode_kab, kode_prov, no_hp } = req.body;

    const [user] = await sequelize.query(
      `SELECT nik, role_type FROM "user" WHERE nik = :nik`,
      { replacements: { nik }, type: sequelize.QueryTypes.SELECT, transaction: t }
    );
    if (!user) { await t.rollback(); return res.status(404).json({ success: false, message: 'User tidak ditemukan' }); }

    const userUpdates = [];
    const userRepl    = { nik };
    if (nama !== undefined)        { userUpdates.push('nama = :nama');               userRepl.nama        = nama; }
    if (email !== undefined)       { userUpdates.push('email = :email');             userRepl.email       = email.toLowerCase(); }
    if (no_hp !== undefined)       { userUpdates.push('no_hp = :no_hp');             userRepl.no_hp       = (no_hp || '').toString().trim() || null; }
    if (status_akun !== undefined) { userUpdates.push('status_akun = :status_akun'); userRepl.status_akun = status_akun; }
    if (password)                  { userUpdates.push('password = :password');       userRepl.password    = await bcrypt.hash(password, 10); }

    if (userUpdates.length) {
      await sequelize.query(
        `UPDATE "user" SET ${userUpdates.join(', ')} WHERE nik = :nik`,
        { replacements: userRepl, transaction: t }
      );
    }

    const role = user.role_type;
    if (role === 'admin') {
      const af = []; const ar = { nik };
      if (nip !== undefined)       { af.push('nip = :nip');             ar.nip       = nip; }
      if (kode_prov !== undefined) { af.push('kode_prov = :kode_prov'); ar.kode_prov = kode_prov; }
      if (af.length) await sequelize.query(`UPDATE admin SET ${af.join(', ')} WHERE nik = :nik`, { replacements: ar, transaction: t });
    } else if (role === 'kabkota') {
      const kf = []; const kr = { nik };
      if (nip !== undefined)      { kf.push('nip = :nip');           kr.nip      = nip; }
      if (jabatan !== undefined)  { kf.push('jabatan = :jabatan');   kr.jabatan  = jabatan; }
      if (kode_kab !== undefined) { kf.push('kode_kab = :kode_kab'); kr.kode_kab = kode_kab; }
      // Cek konflik jabatan+kode_kab
      const checkJabatan = jabatan !== undefined ? jabatan : (await sequelize.query('SELECT jabatan FROM kabupaten_kota_user WHERE nik = :nik', { replacements: { nik }, type: sequelize.QueryTypes.SELECT, transaction: t }))[0]?.jabatan;
      const checkKodeKab = kode_kab !== undefined ? kode_kab : (await sequelize.query('SELECT kode_kab FROM kabupaten_kota_user WHERE nik = :nik', { replacements: { nik }, type: sequelize.QueryTypes.SELECT, transaction: t }))[0]?.kode_kab;
      if (checkJabatan && checkKodeKab) {
        const [conflict] = await sequelize.query('SELECT 1 FROM kabupaten_kota_user k JOIN "user" u ON u.nik = k.nik WHERE k.kode_kab = :kode_kab AND k.jabatan = :jabatan AND k.nik != :nik AND u.status_akun = true LIMIT 1', { replacements: { kode_kab: checkKodeKab, jabatan: checkJabatan, nik }, type: sequelize.QueryTypes.SELECT, transaction: t });
        if (conflict) { await t.rollback(); return res.status(409).json({ success: false, message: `Kabupaten/kota ini sudah memiliki ${checkJabatan}. Tidak bisa memindahkan pengguna ke posisi yang sudah terisi.` }); }
      }
      if (kf.length) await sequelize.query(`UPDATE kabupaten_kota_user SET ${kf.join(', ')} WHERE nik = :nik`, { replacements: kr, transaction: t });
    } else if (role === 'fkdm' && kode_kab !== undefined) {
      const [fkdmRows] = await sequelize.query('SELECT COUNT(*) AS total FROM fkdm f JOIN "user" u ON u.nik = f.nik WHERE f.kode_kab = :kode_kab AND u.status_akun = true AND f.nik != :nik', { replacements: { kode_kab, nik }, type: sequelize.QueryTypes.SELECT, transaction: t });
      if (parseInt(fkdmRows?.total||0) >= 5) { await t.rollback(); return res.status(409).json({ success: false, message: 'Kabupaten/kota ini sudah memiliki 5 anggota FKDM aktif.' }); }
      await sequelize.query('UPDATE fkdm SET kode_kab = :kode_kab WHERE nik = :nik', { replacements: { kode_kab, nik }, transaction: t });
    }

    await t.commit();
    const updated = await getUserFull(nik);
    return res.json({ success: true, message: 'User berhasil diupdate', data: updated });
  } catch (err) {
    try { await t.rollback(); } catch {}
    console.error('updateUser error:', err);
    const dupMsg = handleDuplicateError(err);
    if (dupMsg) return res.status(409).json({ success: false, message: dupMsg });
    return res.status(500).json({ success: false, message: 'Gagal mengupdate user', error: process.env.NODE_ENV === 'development' ? err.message : undefined });
  }
};

// ─── TOGGLE ACTIVE ────────────────────────────────────────────────────────────
// Untuk kabkota: wajib sudah punya jabatan & kode_kab sebelum bisa diaktifkan
exports.toggleActive = async (req, res) => {
  try {
    const { nik } = req.params;
    const [user] = await sequelize.query(
      `SELECT nik, role_type, status_akun FROM "user" WHERE nik = :nik`,
      { replacements: { nik }, type: sequelize.QueryTypes.SELECT }
    );
    if (!user) return res.status(404).json({ success: false, message: 'User tidak ditemukan' });

    const willActivate = !user.status_akun;

    // Validasi khusus saat MENGAKTIFKAN akun kabkota
    if (willActivate && user.role_type === 'kabkota') {
      const [kbu] = await sequelize.query(
        `SELECT jabatan, kode_kab FROM kabupaten_kota_user WHERE nik = :nik LIMIT 1`,
        { replacements: { nik }, type: sequelize.QueryTypes.SELECT }
      );
      if (!kbu) {
        return res.status(400).json({
          success: false,
          message: 'Akun belum memiliki data wilayah. Assign kabupaten/kota dan jabatan terlebih dahulu.',
        });
      }
      if (!kbu.kode_kab) {
        return res.status(400).json({
          success: false,
          message: 'Kabupaten/kota belum di-assign. Tentukan wilayah sebelum mengaktifkan akun ini.',
        });
      }
      if (!kbu.jabatan || !['kepala', 'operator'].includes(kbu.jabatan)) {
        return res.status(400).json({
          success: false,
          message: 'Jabatan belum di-assign. Tentukan jabatan (kepala/operator) sebelum mengaktifkan akun ini.',
        });
      }
      // Cek apakah daerah sudah ada operator/kepala aktif lain
      const [conflict] = await sequelize.query(
        `SELECT 1 FROM kabupaten_kota_user k JOIN "user" u ON u.nik = k.nik
         WHERE k.kode_kab = :kode_kab AND k.jabatan = :jabatan AND u.status_akun = true AND k.nik != :nik LIMIT 1`,
        { replacements: { kode_kab: kbu.kode_kab, jabatan: kbu.jabatan, nik }, type: sequelize.QueryTypes.SELECT }
      );
      if (conflict) {
        return res.status(409).json({
          success: false,
          message: `Kabupaten/kota ini sudah memiliki ${kbu.jabatan} aktif. Nonaktifkan atau pindahkan terlebih dahulu.`,
        });
      }
    } else if (willActivate && user.role_type === 'fkdm') {
      const [fkdmRow] = await sequelize.query('SELECT f.kode_kab FROM fkdm f WHERE f.nik = :nik LIMIT 1', { replacements: { nik }, type: sequelize.QueryTypes.SELECT });
      if (fkdmRow && fkdmRow.kode_kab) {
        const [countRow] = await sequelize.query('SELECT COUNT(*) AS total FROM fkdm f JOIN "user" u ON u.nik = f.nik WHERE f.kode_kab = :kode_kab AND u.status_akun = true AND f.nik != :nik', { replacements: { kode_kab: fkdmRow.kode_kab, nik }, type: sequelize.QueryTypes.SELECT });
        if (parseInt((countRow && countRow.total) || 0) >= 5) return res.status(409).json({ success: false, message: 'Kabupaten/kota ini sudah memiliki 5 anggota FKDM aktif.' });
      }
    }


    await sequelize.query(
      `UPDATE "user" SET status_akun = :status WHERE nik = :nik`,
      { replacements: { status: willActivate, nik } }
    );

    return res.json({
      success: true,
      message: `User berhasil ${willActivate ? 'diaktifkan' : 'dinonaktifkan'}`,
      data: { nik, status_akun: willActivate },
    });
  } catch (err) {
    console.error('toggleActive error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengubah status user' });
  }
};

// ─── DELETE USER ──────────────────────────────────────────────────────────────
exports.deleteUser = async (req, res) => {
  try {
    const { nik } = req.params;
    const [user] = await sequelize.query(
      `SELECT nik FROM "user" WHERE nik = :nik`,
      { replacements: { nik }, type: sequelize.QueryTypes.SELECT }
    );
    if (!user) return res.status(404).json({ success: false, message: 'User tidak ditemukan' });
    await sequelize.query('DELETE FROM notifikasi WHERE nik = :nik', { replacements: { nik } });
    await sequelize.query('DELETE FROM instruksi_tindaklanjut WHERE nik = :nik', { replacements: { nik } });
    await sequelize.query('DELETE FROM file_tindak_lanjut WHERE nik = :nik', { replacements: { nik } });
    await sequelize.query('DELETE FROM fkdm WHERE nik = :nik', { replacements: { nik } });
    await sequelize.query('DELETE FROM kabupaten_kota_user WHERE nik = :nik', { replacements: { nik } });
    await sequelize.query('DELETE FROM admin WHERE nik = :nik', { replacements: { nik } });
    await sequelize.query('DELETE FROM "user" WHERE nik = :nik', { replacements: { nik } });
    return res.json({ success: true, message: 'User berhasil dihapus' });
  } catch (err) {
    console.error('deleteUser error:', err);
    return res.status(500).json({ success: false, message: 'Gagal menghapus user' });
  }
};

// ─── RESET PASSWORD (by admin) ────────────────────────────────────────────────
exports.resetPassword = async (req, res) => {
  try {
    const { nik } = req.params;
    const { new_password } = req.body;

    if (!new_password || new_password.length < 8) {
      return res.status(400).json({ success: false, message: 'Password minimal 8 karakter' });
    }

    const [user] = await sequelize.query(
      `SELECT nik FROM "user" WHERE nik = :nik`,
      { replacements: { nik }, type: sequelize.QueryTypes.SELECT }
    );
    if (!user) return res.status(404).json({ success: false, message: 'User tidak ditemukan' });

    const hashed = await bcrypt.hash(new_password, 10);
    await sequelize.query(
      `UPDATE "user" SET password = :password WHERE nik = :nik`,
      { replacements: { password: hashed, nik } }
    );

    return res.json({ success: true, message: 'Password berhasil direset' });
  } catch (err) {
    console.error('resetPassword error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mereset password' });
  }
};
exports.checkKuota = async (req, res) => {
  try {
    const { kode_kab } = req.query;
    if (!kode_kab) {
      return res.status(400).json({ success: false, message: 'kode_kab query param wajib diisi' });
    }

    const [fkdmRows] = await sequelize.query(
      `SELECT COUNT(*) AS total
       FROM fkdm f
       JOIN "user" u ON u.nik = f.nik
       WHERE f.kode_kab = :kode_kab AND u.status_akun = true`,
      { replacements: { kode_kab } }
    );
    const fkdmCount = parseInt(fkdmRows[0].total, 10);

    const [operatorRows] = await sequelize.query(
      `SELECT 1 FROM kabupaten_kota_user k
       JOIN "user" u ON u.nik = k.nik
       WHERE k.kode_kab = :kode_kab AND k.jabatan = 'operator' AND u.status_akun = true
       LIMIT 1`,
      { replacements: { kode_kab } }
    );

    const [kepalaRows] = await sequelize.query(
      `SELECT 1 FROM kabupaten_kota_user k
       JOIN "user" u ON u.nik = k.nik
       WHERE k.kode_kab = :kode_kab AND k.jabatan = 'kepala' AND u.status_akun = true
       LIMIT 1`,
      { replacements: { kode_kab } }
    );

    return res.json({
      success: true,
      data: {
        fkdm:     { terpakai: fkdmCount,              maksimal: 5, tersedia: Math.max(0, 5 - fkdmCount) },
        operator: { terpakai: operatorRows.length > 0 ? 1 : 0, maksimal: 1, tersedia: operatorRows.length > 0 ? 0 : 1 },
        kepala:   { terpakai: kepalaRows.length > 0   ? 1 : 0, maksimal: 1, tersedia: kepalaRows.length > 0   ? 0 : 1 }
      }
    });
  } catch (err) {
    console.error('[adminUsersController] checkKuota error:', err);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};



