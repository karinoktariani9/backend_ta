'use strict';
const express = require('express');
const router = express.Router();
const { authenticateToken, checkRole } = require('../middleware/authMiddleware')
const requireAdmin = checkRole(['admin']);;
const multer = require('multer');
const path = require('path');
const upload = multer({
  dest: path.join(__dirname, '../uploads/'),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['.jpg', '.jpeg', '.png', '.pdf'];
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, allowed.includes(ext));
  },
});

const {
  getStatistik, listLaporan, getLaporanDetail, validasiLaporan,
  approvalLaporanPK, getPemetaan, getStatistikPerKab,
  getRiwayatTindakLanjut, updateKerawanan,
} = require('../controllers/adminController');

const adminUsersCtrl = require('../controllers/adminUsersController');
const { listUsers, getUserByNik, createUser, updateUser, toggleActive, deleteUser, resetPassword, checkKuota } = adminUsersCtrl;

const { getDashboardStatistik } = require('../controllers/adminDashboardController');

const { uploadInstruksiLaporan } = require('../controllers/adminInstruksiController');

// ── Dashboard ──────────────────────────────────────────────────────────────
router.get('/dashboard/statistik', authenticateToken, requireAdmin, getStatistik);
router.get('/statistik-per-kab',   authenticateToken, requireAdmin, getStatistikPerKab);
router.get('/pemetaan',            authenticateToken, requireAdmin, getPemetaan);

// ── Laporan ────────────────────────────────────────────────────────────────
router.get('/laporan',             authenticateToken, requireAdmin, listLaporan);
router.get('/laporan/:id',         authenticateToken, requireAdmin, getLaporanDetail);
router.patch('/laporan/:id/validasi',   authenticateToken, requireAdmin, validasiLaporan);
router.post('/laporan/:id/approval',   authenticateToken, requireAdmin, approvalLaporanPK);
router.patch('/laporan/:id/kerawanan', authenticateToken, requireAdmin, updateKerawanan);
router.patch('/laporan/:id/status-penanganan', authenticateToken, requireAdmin, updateKerawanan);
router.get('/laporan/:id/riwayat-tindak-lanjut', authenticateToken, requireAdmin, getRiwayatTindakLanjut);

// ── Users ──────────────────────────────────────────────────────────────────
router.get('/users',                    authenticateToken, requireAdmin, listUsers);
router.get('/users/:nik',               authenticateToken, requireAdmin, getUserByNik);
router.post('/users',                   authenticateToken, requireAdmin, createUser);
router.put('/users/:nik',               authenticateToken, requireAdmin, updateUser);
router.patch('/users/:nik/toggle-active', authenticateToken, requireAdmin, toggleActive);
router.delete('/users/:nik',            authenticateToken, requireAdmin, deleteUser);
router.post('/users/:nik/reset-password', authenticateToken, requireAdmin, resetPassword);
router.get('/kuota',                    authenticateToken, requireAdmin, checkKuota);

// ── Instruksi ──────────────────────────────────────────────────────────────
router.post('/laporan/:id/instruksi', authenticateToken, requireAdmin, upload.array('files', 5), uploadInstruksiLaporan);

module.exports = router;