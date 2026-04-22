const { sequelize } = require('./models');

async function debug() {
  const laporan = await sequelize.query(
    `SELECT DISTINCT ON (l.laporan_id)
       l.laporan_id, l.judul_laporan,
       i.instruksi_id, i.nik AS nik_admin,
       dl.created_by_nik AS nik_operator,
       EXTRACT(EPOCH FROM (NOW() - i.created_at)) / 86400 AS hari_sejak_instruksi
     FROM laporan l
     JOIN instruksi_tindaklanjut i ON i.laporan_id = l.laporan_id
     LEFT JOIN detail_laporan_pk dl ON dl.laporan_id = l.laporan_id
     WHERE l.status_penanganan = 'dalam_proses'
       AND l.jenis_laporan = 'potensi_konflik'
     ORDER BY l.laporan_id, i.created_at DESC`,
    { type: sequelize.QueryTypes.SELECT }
  );

  for (const row of laporan) {
    const hari = parseFloat(row.hari_sejak_instruksi);
    console.log(`[${row.judul_laporan.substring(0,40)}] hari=${hari} type=${typeof hari} >=30? ${hari >= 30} >=60? ${hari >= 60}`);
  }
  process.exit();
}

debug().catch(e => { console.error(e); process.exit(1); });
