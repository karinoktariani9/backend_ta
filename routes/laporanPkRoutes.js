'use strict';

const express = require('express');
const router = express.Router();

const path = require('path');
const fs = require('fs');
const multer = require('multer');

const {
  getKsbSummary,
  getAllLaporanPk,
  getLaporanPkById,
  createLaporanPk,
  updateLaporanPk,
  deleteLaporanPk,
  validateLaporanPk,
  updateApprovalByHead,
  getPendingApprovalForHead,
  uploadFilePendukung,
  createInstruksiTindakLanjut,
  uploadFileTindakLanjut,
  listTindakLanjut,
  closeLaporanPk,
  deleteFileTindakLanjut, updateInstruksiTindakLanjut, updateKerawanan, updateStatusPenanganan,
} = require('../controllers/laporanPkController');

const {
  authenticateToken,
  checkRole,
  checkJabatan,
} = require('../middleware/authMiddleware');

// ─── Shorthand middleware combos ──────────────────────────────────────────────

const isAdmin         = [authenticateToken, checkRole(['admin'])];
const isOperator      = [authenticateToken, checkRole(['kabkota']), checkJabatan(['operator'])];
const isKepala        = [authenticateToken, checkRole(['kabkota']), checkJabatan(['kepala'])];
const isKabkota       = [authenticateToken, checkRole(['kabkota'])];           // operator + kepala
const isAdminOrKabkota = [authenticateToken, checkRole(['admin', 'kabkota'])]; // admin + semua kabkota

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

// ─── Multer: file tindak lanjut ───────────────────────────────────────────────

const tindakLanjutDir = path.join(__dirname, '..', 'uploads', 'tindak-lanjut');
if (!fs.existsSync(tindakLanjutDir)) fs.mkdirSync(tindakLanjutDir, { recursive: true });

const storageTindakLanjut = multer.diskStorage({
  destination: (req, file, cb) => cb(null, tindakLanjutDir),
  filename: (req, file, cb) => {
    const ts = Date.now();
    const safe = (file.originalname || 'file').replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${ts}-${safe}`);
  },
});
const uploadTindakLanjut = multer({
  storage: storageTindakLanjut,
  limits: { fileSize: 2 * 1024 * 1024, files: 10 },
  fileFilter,
});

// ─── Routes tanpa parameter dinamis ──────────────────────────────────────────

// Summary KSB — admin & kabkota boleh lihat
router.get('/summary', isAdminOrKabkota, getKsbSummary);

// List laporan PK — admin & kabkota (kepala + operator)
router.get('/', isAdminOrKabkota, getAllLaporanPk);

// Pending approval untuk kepala kab/kota
router.get('/pending-approval', isKepala, getPendingApprovalForHead);

// Create laporan PK — hanya operator kabkota
router.post('/', isOperator, createLaporanPk);

// ─── Routes dengan /:id + sub-path SPESIFIK ───────────────────────────────────

// Close laporan — hanya admin
router.patch('/:id/close', isAdmin, closeLaporanPk);
router.patch('/:id/kerawanan', isAdmin, updateKerawanan);

// Update status penanganan — hanya admin
router.patch('/:id/status-penanganan', isAdmin, updateStatusPenanganan);

// Approval by kepala kab/kota
router.patch('/:id/approval-head', isKepala, updateApprovalByHead);

// Validasi laporan PK — hanya admin
router.post('/:id/validate', isAdmin, validateLaporanPk);

// Upload file pendukung — operator (pemilik laporan) atau admin
router.post(
  '/:id/files',
  isAdminOrKabkota,
      (req, res, next) => uploadPendukung.array('files', 10)(req, res, (err) => { if (err?.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ success: false, message: 'Ukuran file melebihi batas maksimum.' }); next(err); }), validateFileSize,
  uploadFilePendukung
);

// Buat instruksi tindak lanjut — hanya admin
router.post('/:id/instruksi', isAdmin, createInstruksiTindakLanjut);
router.put('/:id/instruksi/:instruksiId', isAdmin, updateInstruksiTindakLanjut);

// List tindak lanjut — admin & kabkota
router.get('/:id/tindak-lanjut', isAdminOrKabkota, listTindakLanjut);

// ✅ Upload file tindak lanjut — HANYA OPERATOR KABKOTA yang boleh
router.post(
  '/:id/instruksi/:instruksiId/files',
  isOperator,
  uploadTindakLanjut.array('files', 10), validateFileSize,
  uploadFileTindakLanjut
);

// Delete file tindak lanjut — hanya admin
router.delete('/:id/instruksi/:instruksiId/files/:fileId', isAdmin, deleteFileTindakLanjut);
router.delete('/tindak-lanjut/files/:fileId', isAdmin, deleteFileTindakLanjut);

// ─── Routes dengan /:id generic ───────────────────────────────────────────────

// Detail laporan — admin & kabkota
router.get('/:id', isAdminOrKabkota, getLaporanPkById);

// Update laporan — hanya operator (pemilik) atau admin
router.put('/:id',   isAdminOrKabkota, updateLaporanPk);
router.patch('/:id', isAdminOrKabkota, updateLaporanPk);

// Delete laporan — hanya operator (pemilik) atau admin
router.delete('/:id', isAdminOrKabkota, deleteLaporanPk);

module.exports = router;
