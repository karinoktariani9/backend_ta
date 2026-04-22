const fs = require('fs');
const lines = fs.readFileSync('./controllers/adminController.js', 'utf8').split('\n');
for(let i=0;i<lines.length;i++){
  if(lines[i].includes('EXISTS (SELECT 1 FROM instruksi_tindaklanjut')){
    lines[i] = "    conditions.push(`EXISTS (SELECT 1 FROM instruksi_tindaklanjut it JOIN file_tindak_lanjut ftl ON ftl.instruksi_id = it.instruksi_id WHERE it.laporan_id = ${alias}.laporan_id AND ftl.jenis_dokumen = 'surat_damai')`);";
    break;
  }
}
fs.writeFileSync('./controllers/adminController.js', lines.join('\n'), 'utf8');
console.log('done');
