const { sequelize } = require('./models');
const sql = `
  SELECT DISTINCT l.laporan_id, l.judul_laporan, l.status_validasi
  FROM laporan l
  JOIN instruksi_tindaklanjut it ON it.laporan_id = l.laporan_id
  JOIN file_tindak_lanjut ftl ON ftl.instruksi_id = it.instruksi_id
  WHERE ftl.jenis_dokumen = 'surat_damai'
  AND l.jenis_laporan = 'potensi_konflik'
`;
sequelize.query(sql, { type: sequelize.QueryTypes.SELECT })
.then(r => r.forEach(x => console.log(JSON.stringify(x))))
.catch(e => console.error(e))
.finally(() => sequelize.close());