'use strict';
const { sequelize } = require('../models');

exports.getProvinsi = async (req, res) => {
  try {
    const kodeProvRaw = (req.query.kode_prov || '').toString().trim();
    let rows;
    if (kodeProvRaw) {
      const kodeProv = kodeProvRaw.padStart(2, '0');
      rows = await sequelize.query(`SELECT kode_prov, nama_provinsi FROM provinsi WHERE kode_prov = :kode_prov ORDER BY nama_provinsi ASC`, { replacements: { kode_prov: kodeProv }, type: sequelize.QueryTypes.SELECT });
    } else {
      rows = await sequelize.query(`SELECT kode_prov, nama_provinsi FROM provinsi ORDER BY nama_provinsi ASC`, { type: sequelize.QueryTypes.SELECT });
    }
    return res.json({ success: true, data: rows });
  } catch (err) { return res.status(500).json({ success: false, message: 'Gagal mengambil data provinsi' }); }
};

exports.getKabupaten = async (req, res) => {
  try {
    const kodeProv = (req.query.kode_prov || '13').toString().trim().padStart(2, '0');
    const rows = await sequelize.query(`SELECT kode_kab, kode_prov, nama_kabkota FROM kabupaten_kota WHERE kode_prov = :kode_prov ORDER BY nama_kabkota ASC`, { replacements: { kode_prov: kodeProv }, type: sequelize.QueryTypes.SELECT });
    return res.json({ success: true, data: rows });
  } catch (err) { return res.status(500).json({ success: false, message: 'Gagal mengambil data kabupaten/kota' }); }
};

exports.getKecamatan = async (req, res) => {
  try {
    const kodeKab = (req.query.kode_kab || '').toString().trim();
    if (!kodeKab) return res.status(400).json({ success: false, message: 'Parameter kode_kab wajib diisi' });
    const rows = await sequelize.query(`SELECT kode_kec, kode_kab, kode_prov, nama_kecamatan, latitude, longitude FROM kecamatan WHERE TRIM(kode_kab) = :kode_kab ORDER BY nama_kecamatan ASC`, { replacements: { kode_kab: kodeKab }, type: sequelize.QueryTypes.SELECT });
    return res.json({ success: true, data: rows });
  } catch (err) { return res.status(500).json({ success: false, message: 'Gagal mengambil data kecamatan' }); }
};

exports.getNagari = async (req, res) => {
  try {
    const kodeKec = (req.query.kode_kec || '').toString().trim();
    if (!kodeKec) return res.status(400).json({ success: false, message: 'Parameter kode_kec wajib diisi' });
    const rows = await sequelize.query(`SELECT kode_nag, kode_kec, kode_kab, kode_prov, nama_nagari, latitude, longitude FROM nagari WHERE TRIM(kode_kec) = :kode_kec ORDER BY nama_nagari ASC`, { replacements: { kode_kec: kodeKec }, type: sequelize.QueryTypes.SELECT });
    return res.json({ success: true, data: rows });
  } catch (err) { return res.status(500).json({ success: false, message: 'Gagal mengambil data nagari' }); }
};

exports.getNagariByKode = async (req, res) => {
  try {
    const kodeNag = (req.params.kode_nag || '').toString().trim();
    if (!kodeNag) return res.status(400).json({ success: false, message: 'kode_nag wajib diisi' });
    const [nagari] = await sequelize.query(`SELECT kode_nag, kode_kec, kode_kab, kode_prov, nama_nagari, latitude, longitude FROM nagari WHERE kode_nag = :kode_nag LIMIT 1`, { replacements: { kode_nag: kodeNag }, type: sequelize.QueryTypes.SELECT });
    if (!nagari) return res.status(404).json({ success: false, message: 'Nagari tidak ditemukan' });
    return res.json({ success: true, data: nagari });
  } catch (err) { return res.status(500).json({ success: false, message: 'Gagal mengambil data nagari' }); }
};

exports.createProvinsi = async (req, res) => {
  try {
    const kode = (req.body.kode_prov || '').toString().trim();
    const nama = (req.body.nama_provinsi || '').toString().trim();
    if (!kode || !nama) return res.status(400).json({ success: false, message: 'kode_prov dan nama_provinsi wajib diisi' });
    if (!/^\d{2}$/.test(kode)) return res.status(400).json({ success: false, message: 'kode_prov harus tepat 2 digit angka.' });
    const existing = await sequelize.query(`SELECT kode_prov FROM provinsi WHERE kode_prov = :kode LIMIT 1`, { replacements: { kode }, type: sequelize.QueryTypes.SELECT });
    if (existing.length > 0) return res.status(409).json({ success: false, message: `Kode provinsi ${kode} sudah digunakan.` });
    await sequelize.query(`INSERT INTO provinsi (kode_prov, nama_provinsi) VALUES (:kode, :nama)`, { replacements: { kode, nama } });
    return res.status(201).json({ success: true, message: 'Provinsi berhasil disimpan' });
  } catch (err) { return res.status(500).json({ success: false, message: 'Gagal menyimpan provinsi' }); }
};

exports.updateProvinsi = async (req, res) => {
  try {
    const kode = (req.query.kode_prov || '').toString().trim();
    if (!kode) return res.status(400).json({ success: false, message: 'Parameter kode_prov wajib diisi' });
    const nama = (req.body.nama_provinsi || '').toString().trim();
    if (!nama) return res.status(400).json({ success: false, message: 'nama_provinsi wajib diisi' });
    const [, meta] = await sequelize.query(`UPDATE provinsi SET nama_provinsi = :nama WHERE kode_prov = :kode`, { replacements: { nama, kode } });
    if (!meta.rowCount) return res.status(404).json({ success: false, message: 'Provinsi tidak ditemukan' });
    return res.json({ success: true, message: 'Provinsi berhasil diperbarui' });
  } catch (err) { return res.status(500).json({ success: false, message: 'Gagal memperbarui provinsi' }); }
};

exports.deleteProvinsi = async (req, res) => {
  try {
    const kode = (req.query.kode_prov || '').toString().trim();
    if (!kode) return res.status(400).json({ success: false, message: 'Parameter kode_prov wajib diisi' });
    const kabRows = await sequelize.query(`SELECT COUNT(*) AS total FROM kabupaten_kota WHERE kode_prov = :kode`, { replacements: { kode }, type: sequelize.QueryTypes.SELECT });
    const kecRows = await sequelize.query(`SELECT COUNT(*) AS total FROM kecamatan WHERE kode_prov = :kode`, { replacements: { kode }, type: sequelize.QueryTypes.SELECT });
    const nagRows = await sequelize.query(`SELECT COUNT(*) AS total FROM nagari WHERE kode_prov = :kode`, { replacements: { kode }, type: sequelize.QueryTypes.SELECT });
    const nKab = parseInt(kabRows[0]?.total || 0), nKec = parseInt(kecRows[0]?.total || 0), nNag = parseInt(nagRows[0]?.total || 0);
    if ((nKab > 0 || nKec > 0 || nNag > 0) && req.query.confirm !== 'cascade')
      return res.status(200).json({ success: false, requireConfirm: true, message: 'Provinsi ini masih memiliki data turunan', detail: { kabupaten: nKab, kecamatan: nKec, nagari: nNag } });
    await sequelize.query(`DELETE FROM nagari WHERE kode_prov = :kode`, { replacements: { kode } });
    await sequelize.query(`DELETE FROM kecamatan WHERE kode_prov = :kode`, { replacements: { kode } });
    await sequelize.query(`DELETE FROM kabupaten_kota WHERE kode_prov = :kode`, { replacements: { kode } });
    const [, meta] = await sequelize.query(`DELETE FROM provinsi WHERE kode_prov = :kode`, { replacements: { kode } });
    if (!meta?.rowCount) return res.status(404).json({ success: false, message: 'Provinsi tidak ditemukan' });
    return res.json({ success: true, message: 'Provinsi dan semua data turunannya berhasil dihapus' });
  } catch (err) { return res.status(500).json({ success: false, message: 'Gagal menghapus provinsi' }); }
};

exports.createKabupaten = async (req, res) => {
  try {
    const kk = (req.body.kode_kab || '').toString().trim(), kp = (req.body.kode_prov || '').toString().trim(), nama = (req.body.nama_kabkota || '').toString().trim();
    if (!kk || !kp || !nama) return res.status(400).json({ success: false, message: 'kode_kab, kode_prov, dan nama_kabkota wajib diisi' });
    if (!/^\d{4}$/.test(kk)) return res.status(400).json({ success: false, message: 'kode_kab harus tepat 4 digit angka.' });
    if (kk.substring(0, 2) !== kp) return res.status(400).json({ success: false, message: `2 digit pertama kode_kab harus sama dengan kode_prov (${kp}).` });
    const existing = await sequelize.query(`SELECT kode_kab FROM kabupaten_kota WHERE kode_kab = :kk LIMIT 1`, { replacements: { kk }, type: sequelize.QueryTypes.SELECT });
    if (existing.length > 0) return res.status(409).json({ success: false, message: `Kode kabupaten/kota ${kk} sudah digunakan.` });
    await sequelize.query(`INSERT INTO kabupaten_kota (kode_kab, kode_prov, nama_kabkota) VALUES (:kk, :kp, :nama)`, { replacements: { kk, kp, nama } });
    return res.status(201).json({ success: true, message: 'Kabupaten/kota berhasil disimpan' });
  } catch (err) { return res.status(500).json({ success: false, message: 'Gagal menyimpan kabupaten/kota' }); }
};

exports.updateKabupaten = async (req, res) => {
  try {
    const kode = (req.query.kode_kab || '').toString().trim();
    if (!kode) return res.status(400).json({ success: false, message: 'Parameter kode_kab wajib diisi' });
    const nama = (req.body.nama_kabkota || '').toString().trim();
    if (!nama) return res.status(400).json({ success: false, message: 'nama_kabkota wajib diisi' });
    const [, meta] = await sequelize.query(`UPDATE kabupaten_kota SET nama_kabkota = :nama WHERE kode_kab = :kode`, { replacements: { nama, kode } });
    if (!meta.rowCount) return res.status(404).json({ success: false, message: 'Kabupaten/kota tidak ditemukan' });
    return res.json({ success: true, message: 'Kabupaten/kota berhasil diperbarui' });
  } catch (err) { return res.status(500).json({ success: false, message: 'Gagal memperbarui kabupaten/kota' }); }
};

exports.deleteKabupaten = async (req, res) => {
  try {
    const kode = (req.query.kode_kab || '').toString().trim();
    if (!kode) return res.status(400).json({ success: false, message: 'Parameter kode_kab wajib diisi' });
    const kecRows = await sequelize.query(`SELECT COUNT(*) AS total FROM kecamatan WHERE kode_kab = :kode`, { replacements: { kode }, type: sequelize.QueryTypes.SELECT });
    const nagRows = await sequelize.query(`SELECT COUNT(*) AS total FROM nagari WHERE kode_kab = :kode`, { replacements: { kode }, type: sequelize.QueryTypes.SELECT });
    const nKec = parseInt(kecRows[0]?.total || 0), nNag = parseInt(nagRows[0]?.total || 0);
    if ((nKec > 0 || nNag > 0) && req.query.confirm !== 'cascade')
      return res.status(200).json({ success: false, requireConfirm: true, message: 'Kabupaten/kota ini masih memiliki data turunan', detail: { kecamatan: nKec, nagari: nNag } });
    await sequelize.query(`DELETE FROM nagari WHERE kode_kab = :kode`, { replacements: { kode } });
    await sequelize.query(`DELETE FROM kecamatan WHERE kode_kab = :kode`, { replacements: { kode } });
    const [, meta] = await sequelize.query(`DELETE FROM kabupaten_kota WHERE kode_kab = :kode`, { replacements: { kode } });
    if (!meta?.rowCount) return res.status(404).json({ success: false, message: 'Kabupaten/kota tidak ditemukan' });
    return res.json({ success: true, message: 'Kabupaten/kota dan semua data turunannya berhasil dihapus' });
  } catch (err) { return res.status(500).json({ success: false, message: 'Gagal menghapus kabupaten/kota' }); }
};

exports.createKecamatan = async (req, res) => {
  try {
    const kc = (req.body.kode_kec || '').toString().trim(), kk = (req.body.kode_kab || '').toString().trim(), kp = (req.body.kode_prov || '').toString().trim(), nama = (req.body.nama_kecamatan || '').toString().trim();
    if (!kc || !kk || !kp || !nama) return res.status(400).json({ success: false, message: 'kode_kec, kode_kab, kode_prov, dan nama_kecamatan wajib diisi' });
    if (!/^\d{6}$/.test(kc)) return res.status(400).json({ success: false, message: 'kode_kec harus tepat 6 digit angka.' });
    if (kc.substring(0, 4) !== kk) return res.status(400).json({ success: false, message: `4 digit pertama kode_kec harus sama dengan kode_kab (${kk}).` });
    const existing = await sequelize.query(`SELECT kode_kec FROM kecamatan WHERE kode_kec = :kc LIMIT 1`, { replacements: { kc }, type: sequelize.QueryTypes.SELECT });
    if (existing.length > 0) return res.status(409).json({ success: false, message: `Kode kecamatan ${kc} sudah digunakan.` });
    await sequelize.query(`INSERT INTO kecamatan (kode_kec, kode_kab, kode_prov, nama_kecamatan) VALUES (:kc, :kk, :kp, :nama)`, { replacements: { kc, kk, kp, nama } });
    return res.status(201).json({ success: true, message: 'Kecamatan berhasil disimpan' });
  } catch (err) { return res.status(500).json({ success: false, message: 'Gagal menyimpan kecamatan' }); }
};

exports.updateKecamatan = async (req, res) => {
  try {
    const kode = (req.query.kode_kec || '').toString().trim();
    if (!kode) return res.status(400).json({ success: false, message: 'Parameter kode_kec wajib diisi' });
    const nama = (req.body.nama_kecamatan || '').toString().trim();
    if (!nama) return res.status(400).json({ success: false, message: 'nama_kecamatan wajib diisi' });
    const [, meta] = await sequelize.query(`UPDATE kecamatan SET nama_kecamatan = :nama WHERE kode_kec = :kode`, { replacements: { nama, kode } });
    if (!meta.rowCount) return res.status(404).json({ success: false, message: 'Kecamatan tidak ditemukan' });
    return res.json({ success: true, message: 'Kecamatan berhasil diperbarui' });
  } catch (err) { return res.status(500).json({ success: false, message: 'Gagal memperbarui kecamatan' }); }
};

exports.deleteKecamatan = async (req, res) => {
  try {
    const kode = (req.query.kode_kec || '').toString().trim();
    if (!kode) return res.status(400).json({ success: false, message: 'Parameter kode_kec wajib diisi' });
    const nagRows = await sequelize.query(`SELECT COUNT(*) AS total FROM nagari WHERE kode_kec = :kode`, { replacements: { kode }, type: sequelize.QueryTypes.SELECT });
    const nNag = parseInt(nagRows[0]?.total || 0);
    if (nNag > 0 && req.query.confirm !== 'cascade')
      return res.status(200).json({ success: false, requireConfirm: true, message: 'Kecamatan ini masih memiliki data turunan', detail: { nagari: nNag } });
    await sequelize.query(`DELETE FROM nagari WHERE kode_kec = :kode`, { replacements: { kode } });
    const [, meta] = await sequelize.query(`DELETE FROM kecamatan WHERE kode_kec = :kode`, { replacements: { kode } });
    if (!meta?.rowCount) return res.status(404).json({ success: false, message: 'Kecamatan tidak ditemukan' });
    return res.json({ success: true, message: 'Kecamatan dan semua nagari di dalamnya berhasil dihapus' });
  } catch (err) { return res.status(500).json({ success: false, message: 'Gagal menghapus kecamatan' }); }
};

exports.createNagari = async (req, res) => {
  try {
    const kn = (req.body.kode_nag || '').toString().trim(), kc = (req.body.kode_kec || '').toString().trim(), kk = (req.body.kode_kab || '').toString().trim(), kp = (req.body.kode_prov || '').toString().trim(), nama = (req.body.nama_nagari || '').toString().trim();
    const lat = req.body.latitude != null ? parseFloat(req.body.latitude) : null;
    const lng = req.body.longitude != null ? parseFloat(req.body.longitude) : null;
    if (!kn || !kc || !kk || !kp || !nama) return res.status(400).json({ success: false, message: 'kode_nag, kode_kec, kode_kab, kode_prov, dan nama_nagari wajib diisi' });
    if (!/^\d{10}$/.test(kn)) return res.status(400).json({ success: false, message: 'kode_nag harus tepat 10 digit angka.' });
    if (kn.substring(0, 6) !== kc) return res.status(400).json({ success: false, message: `6 digit pertama kode_nag harus sama dengan kode_kec (${kc}).` });
    const existing = await sequelize.query(`SELECT kode_nag FROM nagari WHERE kode_nag = :kn LIMIT 1`, { replacements: { kn }, type: sequelize.QueryTypes.SELECT });
    if (existing.length > 0) return res.status(409).json({ success: false, message: `Kode nagari ${kn} sudah digunakan.` });
    await sequelize.query(`INSERT INTO nagari (kode_nag, kode_kec, kode_kab, kode_prov, nama_nagari, latitude, longitude) VALUES (:kn, :kc, :kk, :kp, :nama, :lat, :lng)`, { replacements: { kn, kc, kk, kp, nama, lat, lng } });
    return res.status(201).json({ success: true, message: 'Nagari berhasil disimpan' });
  } catch (err) { return res.status(500).json({ success: false, message: 'Gagal menyimpan nagari' }); }
};

exports.updateNagari = async (req, res) => {
  try {
    const kode = (req.query.kode_nag || '').toString().trim();
    if (!kode) return res.status(400).json({ success: false, message: 'Parameter kode_nag wajib diisi' });
    const nama = (req.body.nama_nagari || '').toString().trim();
    if (!nama) return res.status(400).json({ success: false, message: 'nama_nagari wajib diisi' });
    const lat = req.body.latitude != null ? parseFloat(req.body.latitude) : null;
    const lng = req.body.longitude != null ? parseFloat(req.body.longitude) : null;
    const [, meta] = await sequelize.query(`UPDATE nagari SET nama_nagari = :nama, latitude = :lat, longitude = :lng WHERE kode_nag = :kode`, { replacements: { nama, lat, lng, kode } });
    if (!meta.rowCount) return res.status(404).json({ success: false, message: 'Nagari tidak ditemukan' });
    return res.json({ success: true, message: 'Nagari berhasil diperbarui' });
  } catch (err) { return res.status(500).json({ success: false, message: 'Gagal memperbarui nagari' }); }
};

exports.deleteNagari = async (req, res) => {
  try {
    const kode = (req.query.kode_nag || '').toString().trim();
    if (!kode) return res.status(400).json({ success: false, message: 'Parameter kode_nag wajib diisi' });
    const [, meta] = await sequelize.query(`DELETE FROM nagari WHERE kode_nag = :kode`, { replacements: { kode } });
    if (!meta?.rowCount) return res.status(404).json({ success: false, message: 'Nagari tidak ditemukan' });
    return res.json({ success: true, message: 'Nagari berhasil dihapus' });
  } catch (err) { return res.status(500).json({ success: false, message: 'Gagal menghapus nagari' }); }
};

exports.getNearestNagari = async (req, res) => {
  try {
    const { lat, lng } = req.query;
    if (!lat || !lng) return res.status(400).json({ success: false, message: 'lat dan lng wajib diisi' });
    const rows = await sequelize.query(`SELECT kode_nag, kode_kec, kode_kab, nama_nagari, latitude, longitude, (6371 * acos(LEAST(1, cos(radians(:lat)) * cos(radians(latitude::float)) * cos(radians(longitude::float) - radians(:lng)) + sin(radians(:lat)) * sin(radians(latitude::float))))) AS distance FROM nagari WHERE latitude IS NOT NULL AND longitude IS NOT NULL ORDER BY distance ASC LIMIT 1`, { replacements: { lat: parseFloat(lat), lng: parseFloat(lng) }, type: sequelize.QueryTypes.SELECT });
    if (!rows.length) return res.status(404).json({ success: false, message: 'Nagari tidak ditemukan' });
    return res.json({ success: true, data: rows[0] });
  } catch (err) { return res.status(500).json({ success: false, message: 'Gagal mencari nagari terdekat' }); }
};

exports.getBoundsByKab = async (req, res) => {
  try {
    const kode_kab = (req.query.kode_kab || '').trim();
    if (!kode_kab) return res.status(400).json({ success: false, message: 'kode_kab wajib diisi' });
    const [row] = await sequelize.query(`SELECT MIN(latitude::float) AS lat_min, MAX(latitude::float) AS lat_max, MIN(longitude::float) AS lng_min, MAX(longitude::float) AS lng_max FROM nagari WHERE kode_kab = :kode_kab AND latitude IS NOT NULL AND longitude IS NOT NULL`, { replacements: { kode_kab }, type: sequelize.QueryTypes.SELECT });
    if (!row || row.lat_min == null) return res.status(404).json({ success: false, message: 'Tidak ada data koordinat untuk kabupaten ini' });
    return res.json({ success: true, data: { lat_min: parseFloat(row.lat_min) - 0.02, lat_max: parseFloat(row.lat_max) + 0.02, lng_min: parseFloat(row.lng_min) - 0.02, lng_max: parseFloat(row.lng_max) + 0.02 } });
  } catch (err) { return res.status(500).json({ success: false, message: 'Gagal mengambil batas wilayah' }); }
};

exports.getKabupatenTersedia = async (req, res) => {
  try {
    const role = (req.query.role || '').toString().trim().toLowerCase();
    const kodeProv = (req.query.kode_prov || '13').toString().trim().padStart(2, '0');
    const validRoles = ['fkdm', 'operator', 'kepala'];
    if (!validRoles.includes(role)) return res.status(400).json({ success: false, message: 'role harus salah satu dari: fkdm, operator, kepala' });
    const allKab = await sequelize.query(`SELECT kode_kab, kode_prov, nama_kabkota FROM kabupaten_kota WHERE kode_prov = :kode_prov ORDER BY nama_kabkota ASC`, { replacements: { kode_prov: kodeProv }, type: sequelize.QueryTypes.SELECT });
    const tersedia = [];
    for (const kab of allKab) {
      const kode_kab = kab.kode_kab;
      if (role === 'fkdm') {
        const rows = await sequelize.query(`SELECT COUNT(*) AS total FROM fkdm f JOIN "user" u ON u.nik = f.nik WHERE f.kode_kab = :kode_kab AND u.status_akun = true`, { replacements: { kode_kab }, type: sequelize.QueryTypes.SELECT });
        if (parseInt(rows[0].total, 10) < 5) tersedia.push(kab);
      } else {
        const rows = await sequelize.query(`SELECT 1 FROM kabupaten_kota_user k JOIN "user" u ON u.nik = k.nik WHERE k.kode_kab = :kode_kab AND k.jabatan = :jabatan AND u.status_akun = true LIMIT 1`, { replacements: { kode_kab, jabatan: role }, type: sequelize.QueryTypes.SELECT });
        if (rows.length === 0) tersedia.push(kab);
      }
    }
    return res.json({ success: true, data: tersedia });
  } catch (err) { return res.status(500).json({ success: false, message: 'Gagal mengambil data kabupaten tersedia' }); }
};