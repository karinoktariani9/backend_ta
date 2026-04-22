'use strict';

const path = require('path');
const { Laporan, InstruksiTindakLanjut, FileTindakLanjut, sequelize } = require('../models');

const VALID_TINDAK_LANJUT = ['Gubernur/Forkopimda', 'Kominda', 'Instansi Terkait', 'Bupati/Walikota', 'Lainnya'];

// POST /api/admin/laporan/:id/instruksi
exports.uploadInstruksiLaporan = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { id } = req.params;
    const {
      tindak_lanjut,
      tindak_lanjut_custom = null,
      deskripsi_tindakan = null,
    } = req.body;

    if (!tindak_lanjut || !VALID_TINDAK_LANJUT.includes(tindak_lanjut)) {
      await t.rollback();
      return res.status(400).json({
        success: false,
        message: `tindak_lanjut wajib diisi. Nilai valid: ${VALID_TINDAK_LANJUT.join(', ')}`
      });
    }

    const laporan = await Laporan.findByPk(id, { transaction: t });
    if (!laporan) {
      await t.rollback();
      return res.status(404).json({ success: false, message: 'Laporan tidak ditemukan' });
    }
    if (laporan.jenis_laporan !== 'potensi_konflik') {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'Instruksi hanya untuk laporan potensi konflik' });
    }
    if (laporan.status_validasi !== 'diterima') {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'Instruksi hanya bisa ditambahkan pada laporan yang sudah diterima' });
    }

    const nik = req.user?.nik;
    if (!nik) {
      await t.rollback();
      return res.status(401).json({ success: false, message: 'Tidak terautentikasi' });
    }

    const instruksi = await InstruksiTindakLanjut.create({
      laporan_id: id,
      nik,
      tindak_lanjut,
      tindak_lanjut_custom: tindak_lanjut === 'Lainnya' ? tindak_lanjut_custom : null,
      deskripsi_tindakan,
    }, { transaction: t });

    const files = Array.isArray(req.files) ? req.files : [];
    let created = [];
    if (files.length) {
      created = await Promise.all(files.map((f) =>
        FileTindakLanjut.create({
          instruksi_id: instruksi.instruksi_id,
          nik,
          jenis_dokumen: null,
          nama_file: f.originalname || f.filename,
          path_file: f.path,
          tipe_file: f.mimetype || null,
          ukuran_file: typeof f.size === 'number' ? f.size : null,
        }, { transaction: t })
      ));
    }

    await t.commit();

    const filePayload = created.map((x) => {
      const obj = x.toJSON();
      let url = null;
      try {
        const rel = path.relative(path.join(__dirname, '..'), obj.path_file || '');
        url = '/' + rel.replace(/\\/g, '/');
      } catch {}
      return { ...obj, url };
    });

    return res.status(201).json({
      success: true,
      message: 'Instruksi tindak lanjut berhasil dibuat',
      data: { instruksi, files: filePayload },
    });
  } catch (error) {
    try { await t.rollback(); } catch {}
    console.error('uploadInstruksiLaporan error:', error);
    return res.status(500).json({
      success: false,
      message: 'Gagal membuat instruksi',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined,
    });
  }
};