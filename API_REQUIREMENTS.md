# 📡 API Requirements untuk Backend

## Endpoint Authentication yang Diperlukan

Frontend sudah siap dan membutuhkan backend menyediakan endpoint berikut:

### 1. Login
```
POST /api/auth/login
```

**Request Body:**
```json
{
  "email": "user@example.com",  // bisa juga NIP atau NIK
  "password": "password123"
}
```

**Response Success (200):**
```json
{
  "success": true,
  "token": "jwt_token_here",
  "user": {
    "id": "user_id",
    "name": "Nama User",
    "email": "user@example.com",
    "role": "kementerian_provinsi", // atau "kecamatan_kabupaten" atau "fkdm"
    "nip": "123456789",
    "instansi": "Nama Instansi"
  }
}
```

**Response Error (401):**
```json
{
  "success": false,
  "message": "Email atau password salah"
}
```

---

### 2. Forgot Password
```
POST /api/auth/forgot-password
```

**Request Body:**
```json
{
  "email": "user@example.com"
}
```

**Response Success (200):**
```json
{
  "success": true,
  "message": "Link reset password telah dikirim ke email Anda"
}
```

**Response Error (404):**
```json
{
  "success": false,
  "message": "Email tidak ditemukan"
}
```

---

### 3. Reset Password
```
POST /api/auth/reset-password
```

**Request Body:**
```json
{
  "token": "reset_token_from_email",
  "password": "new_password123"
}
```

**Response Success (200):**
```json
{
  "success": true,
  "message": "Password berhasil direset"
}
```

**Response Error (400):**
```json
{
  "success": false,
  "message": "Token tidak valid atau sudah kadaluarsa"
}
```

---

## 👥 Role-based Access

Sistem memiliki 3 role utama:

1. **kementerian_provinsi** (Admin/Pengelola)
   - Akses penuh ke semua fitur
   - Validasi laporan
   - Monitoring konflik
   - Manajemen data master

2. **kecamatan_kabupaten** (Pelapor)
   - Buat laporan situasi daerah
   - Lihat laporan sendiri
   - Update laporan yang belum divalidasi

3. **fkdm** (Forum Kewaspadaan Dini Masyarakat)
   - Buat laporan potensi konflik
   - Lihat laporan sendiri
   - Update laporan yang belum divalidasi

---

## 🔒 Authentication Flow

1. User login → Backend validasi → Return JWT token
2. Frontend simpan token di localStorage
3. Setiap request ke API protected endpoint, kirim token di header:
   ```
   Authorization: Bearer <token>
   ```
4. Backend verify token → Return data

---

## 📊 Database Schema (Saran)

### Table: users
```sql
- id (PK)
- name
- email (unique)
- password (hashed)
- role (enum: 'kementerian_provinsi', 'kecamatan_kabupaten', 'fkdm')
- nip (nullable)
- nik (nullable)
- instansi
- phone
- created_at
- updated_at
```

### Table: password_resets
```sql
- id (PK)
- email
- token
- expires_at
- created_at
```

---

## 🛠️ Teknologi yang Disarankan

- **Express.js** - Web framework
- **bcrypt** - Password hashing
- **jsonwebtoken** - JWT authentication
- **nodemailer** - Kirim email reset password
- **express-validator** - Validasi input
- **mysql2** atau **pg** - Database driver (MySQL/PostgreSQL)
- **sequelize** atau **prisma** - ORM (optional)

---

## 📝 Catatan

- Password harus di-hash menggunakan bcrypt sebelum disimpan
- Token reset password harus expire dalam 1 jam
- JWT token disarankan expire dalam 24 jam
- Implementasikan rate limiting untuk endpoint login (max 5 attempts per 15 menit)
