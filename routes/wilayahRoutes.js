'use strict';

const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middleware/authMiddleware');
const {
  getProvinsi, createProvinsi, updateProvinsi, deleteProvinsi,
  getKabupaten, createKabupaten, updateKabupaten, deleteKabupaten,
  getKecamatan, createKecamatan, updateKecamatan, deleteKecamatan,
  getNagari, getNagariByKode, createNagari, updateNagari, deleteNagari,
  getNearestNagari, getBoundsByKab, getKabupatenTersedia,
} = require('../controllers/wilayahController');

// ── PUBLIC (tanpa auth) ───────────────────────────────────────────────────────
// Dipakai di halaman register (user belum login)
router.get('/kabupaten/public', getKabupaten);
router.get('/kabupaten/tersedia', getKabupatenTersedia);

// ── AUTHENTICATED ─────────────────────────────────────────────────────────────
router.get('/provinsi',         authenticateToken, getProvinsi);
router.get('/kabupaten',        authenticateToken, getKabupaten);
router.get('/kecamatan',        authenticateToken, getKecamatan);
router.get('/nagari',           authenticateToken, getNagari);
router.get('/nagari/:kode_nag', authenticateToken, getNagariByKode);
router.get('/nearest', authenticateToken, getNearestNagari);
router.get('/bounds', authenticateToken, getBoundsByKab);

router.post('/provinsi',  authenticateToken, createProvinsi);
router.post('/kabupaten', authenticateToken, createKabupaten);
router.post('/kecamatan', authenticateToken, createKecamatan);
router.post('/nagari',    authenticateToken, createNagari);

router.put('/provinsi',  authenticateToken, updateProvinsi);
router.put('/kabupaten', authenticateToken, updateKabupaten);
router.put('/kecamatan', authenticateToken, updateKecamatan);
router.put('/nagari',    authenticateToken, updateNagari);

router.delete('/provinsi',  authenticateToken, deleteProvinsi);
router.delete('/kabupaten', authenticateToken, deleteKabupaten);
router.delete('/kecamatan', authenticateToken, deleteKecamatan);
router.delete('/nagari',    authenticateToken, deleteNagari);

module.exports = router;
