'use strict';

const express = require('express');
const router = express.Router();

const path = require('path');
const fs = require('fs');
const multer = require('multer');

const {
  getAllLaporanSd,
  getSummaryLaporanSd,
  getLaporanSdById,
  uploadFilePendukung,
  createLaporanSd,
  updateLaporanSd,
  deleteLaporanSd,
} = require('../controllers/laporanSdController');

const {
  authenticateToken,
  checkRole,
} = require('../middleware/authMiddleware');

// ─── Shorthand middleware combos ──────────────────────────────────────────────

const isAdmin        = [authenticateToken, checkRole(['admin'])];
const isFkdm         = [authenticateToken, checkRole(['fkdm'])];
const isAdminOrFkdm  = [authenticateToken, checkRole(['admin', 'fkdm'])];

// ─── Multer: file pendukung ───────────────────────────────────────────────────

const pendukungDir = path.join(__dirname, '..', 'uploads', 'pendukung');
if (!fs.existsSync(pendukungDir)) fs.mkdirSync(pendukungDir, { recursive: true });

const storagePendukung = multer.diskStorage({
  destination: (req, file, cb) => cb(null, pendukungDir),
  filename: (req, file, cb) => {
    const ts = Date.now();
    const safe = (file.originalname || 'file').replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${ts}-${safe}`);
  },
});
const allowedMimes = new Set(['image/jpeg', 'image/png', 'application/pdf']);
const FILE_SIZE_LIMITS = { 'image/jpeg': 2 * 1024 * 1024, 'image/png': 2 * 1024 * 1024, 'application/pdf': 5 * 1024 * 1024 };
const fileFilter = (req, file, cb) => {
  if (!allowedMimes.has(file.mimetype)) return cb(new Error('File tidak diizinkan. Hanya JPG/PNG/PDF.'));
  cb(null, true);
};
const validateFileSize = (req, res, next) => {
  if (!req.files?.length) return next();
  for (const f of req.files) {
    const limit = FILE_SIZE_LIMITS[f.mimetype];
    if (f.size > limit) {
      fs.unlink(f.path, () => {});
      const limitMB = limit / (1024 * 1024);
      return res.status(400).json({ success: false, message: `Ukuran file ${f.originalname} melebihi batas ${limitMB}MB untuk tipe ${f.mimetype.includes('pdf') ? 'PDF' : 'gambar'}.` });
    }
  }
  next();
};
const uploadPendukung = multer({
  storage: storagePendukung,
  limits: { fileSize: 2 * 1024 * 1024, files: 10 },
  fileFilter,
});

// ─── Routes tanpa parameter dinamis ──────────────────────────────────────────

// List laporan SD — admin lihat semua, fkdm lihat miliknya (filter di controller)
router.get('/', isAdminOrFkdm, getAllLaporanSd);

// Summary dashboard — fkdm & admin
router.get('/summary', isAdminOrFkdm, getSummaryLaporanSd);

// Create laporan SD — hanya fkdm
router.post('/', isFkdm, createLaporanSd);

// ─── Routes dengan /:id + sub-path SPESIFIK ───────────────────────────────────

// Upload file pendukung — fkdm (pemilik) atau admin
router.post(
  '/:id/files',
  isAdminOrFkdm,
      (req, res, next) => uploadPendukung.array('files', 10)(req, res, (err) => { if (err?.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ success: false, message: 'Ukuran file melebihi batas maksimum.' }); if (err) return res.status(400).json({ success: false, message: err.message }); next(); }), validateFileSize,
  uploadFilePendukung
);

// Validasi laporan SD — hanya admin

// ─── Routes dengan /:id generic ───────────────────────────────────────────────

// Detail laporan SD — admin & fkdm (pemilik)
router.get('/:id', isAdminOrFkdm, getLaporanSdById);

// Update laporan SD — fkdm (pemilik) atau admin
router.put('/:id',   isAdminOrFkdm, updateLaporanSd);
router.patch('/:id', isAdminOrFkdm, updateLaporanSd);

// Delete laporan SD — fkdm (pemilik) atau admin
router.delete('/:id', isAdminOrFkdm, deleteLaporanSd);

module.exports = router;
