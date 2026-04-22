const fs = require('fs');
const ctrl = 'C:/Users/sekut/tugas-skripsi/frontend-next/src/app/admin/laporan/[id]/page.jsx';
let c = fs.readFileSync(ctrl, 'utf8');

// 1. Tambah state successMsg setelah state savingVal
c = c.replace(
  `const [savingVal, setSavingVal]     = useState(false);`,
  `const [savingVal, setSavingVal]     = useState(false);\n  const [successMsg, setSuccessMsg]   = useState("");`
);

// 2. Ganti alert("Validasi berhasil disimpan") -> setSuccessMsg + auto clear
c = c.replace(
  `alert("Validasi berhasil disimpan");`,
  `setSuccessMsg("Validasi berhasil disimpan!"); setTimeout(() => setSuccessMsg(""), 4000);`
);

// 3. Tambah banner sukses di atas/bawah tombol Simpan Validasi
c = c.replace(
  `<button type="button" className="det-btn det-btn-primary" onClick={doValidate} disabled={savingVal || (laporanType === "PK" && (approvalStatus || "") !== "disetujui")} style={{ width: "100%", justifyContent: "center" }}>`,
  `{successMsg && (
                    <div style={{ marginBottom: 12, padding: "12px 16px", background: "#dcfce7", border: "1px solid #86efac", borderRadius: 8, fontSize: 13, color: "#166534", display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
                      <span style={{ fontSize: 16 }}>✓</span> {successMsg}
                    </div>
                  )}
                  <button type="button" className="det-btn det-btn-primary" onClick={doValidate} disabled={savingVal || (laporanType === "PK" && (approvalStatus || "") !== "disetujui")} style={{ width: "100%", justifyContent: "center" }}>`
);

fs.writeFileSync(ctrl, c, 'utf8');
console.log('Done!');
