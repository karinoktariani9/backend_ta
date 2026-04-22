// backend/middleware/quotaValidation.js
const db = require('../models');

/**
 * FKDM: maksimal 5 akun aktif per kabupaten/kota
 */
async function validateFkdmQuota(req, res, next) {
  try {
    const { kode_kab } = req.body;
    if (!kode_kab) {
      return res.status(400).json({ success: false, message: 'kode_kab wajib diisi untuk akun FKDM' });
    }

    const count = await db.fkdm.count({
      include: [{
        model: db.user,
        as: 'user',
        where: { kode_kab, status_akun: true }
      }]
    });

    if (count >= 5) {
      return res.status(409).json({
        success: false,
        message: `Kuota FKDM untuk kabupaten/kota ini sudah penuh (${count}/5 akun aktif). Nonaktifkan akun lama terlebih dahulu.`
      });
    }

    next();
  } catch (err) {
    console.error('[quotaValidation] validateFkdmQuota error:', err);
    return res.status(500).json({ success: false, message: 'Server error saat validasi kuota FKDM' });
  }
}

/**
 * Operator / Kepala Kab-Kota: maksimal 1 per jabatan per kabupaten/kota
 */
async function validateKabKotaUserQuota(req, res, next) {
  try {
    const { kode_kab, jabatan } = req.body;

    if (!kode_kab) {
      return res.status(400).json({ success: false, message: 'kode_kab wajib diisi' });
    }
    if (!jabatan) {
      return res.status(400).json({ success: false, message: 'jabatan wajib diisi (operator / kepala)' });
    }

    const jabatanValid = ['operator', 'kepala'];
    if (!jabatanValid.includes(jabatan.toLowerCase())) {
      return res.status(400).json({
        success: false,
        message: `Jabatan tidak valid. Pilihan: ${jabatanValid.join(', ')}`
      });
    }

    const existing = await db.KsbKabupatenKota.findOne({
      include: [{
        model: db.user,
        as: 'user',
        where: { kode_kab, status_akun: true }
      }],
      where: { jabatan: jabatan.toLowerCase() }
    });

    if (existing) {
      const label = jabatan === 'kepala' ? 'Kepala Kab/Kota' : 'Operator Kab/Kota';
      return res.status(409).json({
        success: false,
        message: `Sudah ada akun ${label} aktif untuk kabupaten/kota ini. Hanya boleh 1 akun per jabatan per wilayah.`
      });
    }

    next();
  } catch (err) {
    console.error('[quotaValidation] validateKabKotaUserQuota error:', err);
    return res.status(500).json({ success: false, message: 'Server error saat validasi kuota Kab/Kota' });
  }
}

/**
 * Selector: pilih middleware berdasarkan role_type di body request
 */
function selectQuotaMiddleware(req, res, next) {
  const role = (req.body.role_type || '').toLowerCase();
  if (role === 'fkdm') return validateFkdmQuota(req, res, next);
  if (role === 'operator' || role === 'kepala') return validateKabKotaUserQuota(req, res, next);
  next(); // admin tidak perlu cek kuota
}

module.exports = { validateFkdmQuota, validateKabKotaUserQuota, selectQuotaMiddleware };