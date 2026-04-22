const { body, validationResult } = require('express-validator');

// ─── VALIDATOR: CREATE laporan PK ────────────────────────────────────────────

const validateLaporanPk = [
  body('lokasi_id').optional({ nullable: true }).isString().withMessage('ID Lokasi tidak valid'),

  body('jenis_potensi').notEmpty().withMessage('Jenis potensi harus diisi'),

  body('judul_laporan').notEmpty().withMessage('Judul laporan harus diisi')
  .isLength({ min: 3, max: 255 }).withMessage('Judul laporan harus antara 3-255 karakter'),

  body('tanggal')
    .notEmpty().withMessage('Tanggal harus diisi')
    .isISO8601().withMessage('Format tanggal salah')
    .custom((value) => {
      const d = new Date(value);
      if (Number.isNaN(d.getTime())) throw new Error('Format tanggal salah');
      return true;
    }),

  body('kerawanan').notEmpty().withMessage('Tingkat kerawanan harus diisi')
    .isIn(['rendah', 'sedang', 'tinggi']).withMessage('Tingkat kerawanan harus salah satu dari: rendah, sedang, tinggi'),

  body('kronologis').notEmpty().withMessage('Kronologi harus diisi')
    .isLength({ min: 10 }).withMessage('Kronologi minimal 10 karakter'),

  body('pihak_berkonflik').optional({ nullable: true })
    .isLength({ min: 3 }).withMessage('Pihak yang berkonflik minimal 3 karakter jika diisi'),

  body('upaya_penyelesaian').optional({ nullable: true })
    .isLength({ min: 5 }).withMessage('Upaya penyelesaian minimal 5 karakter jika diisi'),

  (req, res, next) => {
    const errors = validationResult(req);

    const hasLokasiId = !!req.body?.lokasi_id;
    const hasLokasiInput = !!req.body?.lokasi_input && (
      req.body.lokasi_input.kode_nag ||
      req.body.lokasi_input.alamat_lengkap ||
      (req.body.lokasi_input.latitude != null && req.body.lokasi_input.longitude != null)
    );
    const hasLokasiFlat = req.body?.latitude != null && req.body?.longitude != null;

    const errArray = errors.array();

    if (!hasLokasiId && !hasLokasiInput && !hasLokasiFlat) {
      errArray.push({ msg: 'Harus menyertakan lokasi_id atau lokasi_input', param: 'lokasi', location: 'body' });
    }

    if (errArray.length > 0) {
      return res.status(400).json({ success: false, message: 'Validasi gagal', errors: errArray });
    }

    next();
  }
];

// ─── VALIDATOR: UPDATE laporan PK (semua field optional) ─────────────────────

const validateLaporanPkUpdate = [
  body('judul').optional()
    .isLength({ min: 3, max: 255 }).withMessage('Judul laporan harus antara 3-255 karakter'),

  body('tanggal').optional()
    .isISO8601().withMessage('Format tanggal salah')
    .custom((value) => {
      const d = new Date(value);
      if (Number.isNaN(d.getTime())) throw new Error('Format tanggal salah');
      return true;
    }),

  body('kerawanan').optional()
    .isIn(['rendah', 'sedang', 'tinggi']).withMessage('Tingkat kerawanan harus salah satu dari: rendah, sedang, tinggi'),

  body('kronologis').optional()
    .isLength({ min: 10 }).withMessage('Kronologi minimal 10 karakter'),

  body('pihak_berkonflik').optional({ nullable: true })
    .isLength({ min: 3 }).withMessage('Pihak yang berkonflik minimal 3 karakter jika diisi'),

  body('upaya_penyelesaian').optional({ nullable: true })
    .isLength({ min: 5 }).withMessage('Upaya penyelesaian minimal 5 karakter jika diisi'),

  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, message: 'Validasi gagal', errors: errors.array() });
    }
    next();
  }
];

// ─── VALIDATOR: VALIDASI laporan oleh admin ───────────────────────────────────

const validateLaporanValidation = [
  body('status_validasi')
    .notEmpty().withMessage('Status validasi harus diisi')
    .isIn(['diterima', 'ditolak']).withMessage('Status validasi harus diterima atau ditolak'),

  body('feedback_admin')
    .if((value, { req }) => req.body.status_validasi === 'ditolak')
    .notEmpty().withMessage('Feedback admin wajib diisi jika menolak laporan')
    .isLength({ min: 10 }).withMessage('Feedback minimal 10 karakter'),

  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, message: 'Validasi gagal', errors: errors.array() });
    }
    next();
  }
];

module.exports = {
  validateLaporanPk,
  validateLaporanPkUpdate,
  validateLaporanValidation,
};