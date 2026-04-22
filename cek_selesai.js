const { sequelize } = require('./models');
const sql = `
  SELECT l.laporan_id, l.judul_laporan, l.status_validasi, dpk.selesai_at,
    (SELECT COUNT(*) FROM instruksi_tindaklanjut it 
     JOIN file_tindak_lanjut ftl ON ftl.instruksi_id = it.instruksi_id
     WHERE it.laporan_id = l.laporan_id AND ftl.jenis_dokumen = 'surat_damai') AS jml_surat_damai,
    (SELECT MAX(it.created_at) FROM instruksi_tindaklanjut it WHERE it.laporan_id = l.laporan_id) AS last_instruksi,
    EXTRACT(EPOCH FROM (NOW() - (SELECT MAX(it.created_at) FROM instruksi_tindaklanjut it WHERE it.laporan_id = l.laporan_id))) / 86400 AS hari_sejak_instruksi
  FROM laporan l
  JOIN detail_laporan_pk dpk ON dpk.laporan_id = l.laporan_id
  WHERE l.status_validasi = 'diterima'
  ORDER BY l.created_at DESC
`;
sequelize.query(sql, { type: sequelize.QueryTypes.SELECT })
.then(r => r.forEach(x => console.log(JSON.stringify(x))))
.catch(e => console.error(e))
.finally(() => sequelize.close());