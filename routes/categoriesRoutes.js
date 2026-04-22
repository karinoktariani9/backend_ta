'use strict';

const express = require('express');
const router = express.Router();
const { authenticateToken, checkRole } = require('../middleware/authMiddleware');
const {
  listCategories,
  adminListCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  restoreCategory,
} = require('../controllers/categoriesController');

// ─── Public (butuh login) — untuk dropdown form laporan ──────────────────────
// GET /api/categories?jenis=potensi_konflik
// GET /api/categories?jenis=situasi_daerah
// GET /api/categories  (return keduanya)
router.get('/', authenticateToken, listCategories);

// ─── Admin only ───────────────────────────────────────────────────────────────
// GET    /api/categories/admin?page=1&limit=20&search=&jenis=
// POST   /api/categories/admin          body: { nama_kategori, jenis_kategori }
// PUT    /api/categories/admin/:id      body: { nama_kategori, jenis_kategori }
// DELETE /api/categories/admin/:id?jenis_kategori=potensi_konflik
router.get('/admin',       authenticateToken, checkRole(['admin']), adminListCategories);
router.post('/admin',      authenticateToken, checkRole(['admin']), createCategory);
router.put('/admin/:id',   authenticateToken, checkRole(['admin']), updateCategory);
router.delete('/admin/:id', authenticateToken, checkRole(['admin']), deleteCategory);
router.patch('/admin/:id/restore', authenticateToken, checkRole(['admin']), restoreCategory);

module.exports = router;