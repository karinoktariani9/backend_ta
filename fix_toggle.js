const fs = require('fs');
const file = 'C:\\Users\\sekut\\tugas-skripsi\\backend\\controllers\\adminUsersController.js';
let content = fs.readFileSync(file, 'utf8');

// Fix 1: tambah } penutup blok konflik kabkota sebelum UPDATE
content = content.replace(
  '      if (conflict) {\n        return res.status(409).json({\n          success: false,\n          message: `Kabupaten/kota ini sudah memiliki ${kbu.jabatan} aktif. Nonaktifkan atau pindahkan terlebih dahulu sebelum mengaktifkan akun ini.`,\n        });\n      }\n\n    await sequelize',
  '      if (conflict) {\n        return res.status(409).json({\n          success: false,\n          message: `Kabupaten/kota ini sudah memiliki ${kbu.jabatan} aktif. Nonaktifkan atau pindahkan terlebih dahulu sebelum mengaktifkan akun ini.`,\n        });\n      }\n    } else if (willActivate && user.role_type === \'fkdm\') {\n      const [fkdmRow] = await sequelize.query(\n        \'SELECT f.kode_kab FROM fkdm f WHERE f.nik = :nik LIMIT 1\',\n        { replacements: { nik }, type: sequelize.QueryTypes.SELECT }\n      );\n      if (fkdmRow && fkdmRow.kode_kab) {\n        const [countRow] = await sequelize.query(\n          \'SELECT COUNT(*) AS total FROM fkdm f JOIN "user" u ON u.nik = f.nik WHERE f.kode_kab = :kode_kab AND u.status_akun = true AND f.nik != :nik\',\n          { replacements: { kode_kab: fkdmRow.kode_kab, nik }, type: sequelize.QueryTypes.SELECT }\n        );\n        if (parseInt(countRow && countRow.total || 0) >= 5) {\n          return res.status(409).json({ success: false, message: \'Kabupaten/kota ini sudah memiliki 5 anggota FKDM aktif. Tidak bisa mengaktifkan akun ini.\' });\n        }\n      }\n    }\n\n    await sequelize'
);

fs.writeFileSync(file, content, 'utf8');
console.log('done');
