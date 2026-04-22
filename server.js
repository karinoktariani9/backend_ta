const cron = require('node-cron');
require('dotenv').config();
const express = require('express');
const http = require('http');
const path = require('path');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { testConnection } = require('./config/database');
const { syncDatabase, sequelize } = require('./models');
const laporanPkRoutes = require('./routes/laporanPkRoutes');
const laporanSdRoutes = require('./routes/laporanSdRoutes');
const adminRoutes = require('./routes/adminRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const wilayahRoutes = require('./routes/wilayahRoutes');
const categoriesRoutes = require('./routes/categoriesRoutes');

const app = express();
const server = http.createServer(app);
const { initSocket } = require('./socket');
require('./scheduler');
const PORT = process.env.PORT || 5001;
const HOST = process.env.HOST || '127.0.0.1';

// Middleware
// Trust proxy diperlukan agar cookie Secure berfungsi di lingkungan reverse proxy (mis. Vercel/NGINX)
app.set('trust proxy', 1);
// CORS: izinkan origin dari env + fallback dev ports (3000 & 5173)
const allowedOrigins = [
  process.env.FRONTEND_URL,
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173'
].filter(Boolean);

app.use(cors({
  credentials: true,
  origin: function (origin, callback) {
    // Allow non-browser tools and same-origin
    if (!origin) return callback(null, true);
    // In development, be more permissive: allow localhost/127.0.0.1 any port and 192.168.x.x (LAN)
    const isDev = (process.env.NODE_ENV || 'development') !== 'production';
    if (isDev) {
      const ok = /^(http:\/\/|https:\/\/)(localhost|127\.0\.0\.1|192\.168\.[0-9]{1,3}\.[0-9]{1,3})(:\d+)?$/.test(origin);
      if (ok) return callback(null, true);
    }
    if (allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error('Not allowed by CORS: ' + origin));
  }
}));
app.use(helmet());
// Global rate limiter (optional). Default: disabled to avoid blocking heavy read endpoints (e.g., print lists)
// Enable by setting ENABLE_GLOBAL_RATE_LIMIT=true
const enableGlobalLimiter = process.env.ENABLE_GLOBAL_RATE_LIMIT === 'true';
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 menit
  // When enabled in production, keep conservative cap; when disabled, set a very high cap so it's effectively off
  max: enableGlobalLimiter ? 600 : 100000,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  // Skip static and heavy read endpoints to prevent false positives when enabled
  skip: (req) => {
    const p = req.path || '';
    return (
      p.startsWith('/uploads') ||
      p.startsWith('/api/admin/laporan') ||
      p.startsWith('/api/laporan-pk') ||
      p.startsWith('/api/laporan-sd')
    );
  },
});
if (enableGlobalLimiter) {
  app.use(globalLimiter);
}
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Static files for uploads
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Routes
app.get('/api/ping', (req, res) => res.json({ message: 'pong', timestamp: new Date() }));

// Version endpoint for observability
try {
  const pkg = require('./package.json');
  app.get('/api/version', (req, res) => {
    return res.json({
      name: pkg.name,
      version: pkg.version,
      env: process.env.NODE_ENV || 'development',
      commit: process.env.GIT_COMMIT || null,
      build: process.env.BUILD_ID || null,
      time: new Date()
    });
  });
} catch {}

// Health & readiness check
app.get('/api/health', async (req, res) => {
  const time = new Date();
  try {
    await sequelize.authenticate();
    return res.json({ status: 'ok', db: 'up', time });
  } catch (err) {
    return res.status(503).json({ status: 'degraded', db: 'down', time, error: process.env.NODE_ENV === 'development' ? err.message : undefined });
  }
});

// Auth routes
app.use('/api/auth', require('./routes/authRoutes'));

// Admin routes
app.use('/api/admin', adminRoutes);
// Notification routes
app.use('/api/notifications', notificationRoutes);


// Laporan PK routes
app.use('/api/laporan-pk', laporanPkRoutes);

// Laporan SD routes
app.use('/api/laporan-sd', laporanSdRoutes);

app.use('/api/categories', require('./routes/categoriesRoutes'));

// Master wilayah routes (kode_prov, kode_kab, kode_kec, kode_nag)
app.use('/api/wilayah', wilayahRoutes);

// Master kategori (jenis potensi & klasifikasi)
app.use('/api/categories', categoriesRoutes);

// Error handler middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({
    success: false,
    message: 'Terjadi kesalahan pada server',
    error: process.env.NODE_ENV === 'development' ? err.message : undefined
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route tidak ditemukan'
  });
});

// Start server
(async () => {
  try {
    // Test database connection - throw error if fails
    try {
      await testConnection();
    } catch (dbError) {
      console.error('❌ Database connection failed. Server will not start.');
      console.error('Please check your database configuration in .env file');
      process.exit(1);
    }
    
    // Sync database models
    await syncDatabase();

    // Seed minimal Kabupaten Sumatera Barat jika tabel legacy "kabupaten" tersedia
    async function ensureSumbarKabupaten() {
      try {
        const qi = sequelize.getQueryInterface();
        await qi.describeTable('kabupaten'); // throw jika tidak ada
        const { Kabupaten } = require('./models');
        const listKab = [
          'Kab. Agam',
          'Kab. Dharmasraya',
          'Kab. Kepulauan Mentawai',
          'Kab. Lima Puluh Kota',
          'Kab. Padang Pariaman',
          'Kab. Pasaman',
          'Kab. Pasaman Barat',
          'Kab. Pesisir Selatan',
          'Kab. Sijunjung',
          'Kab. Solok',
          'Kab. Solok Selatan',
          'Kab. Tanah Datar',
          'Kota Bukittinggi',
          'Kota Padang',
          'Kota Padang Panjang',
          'Kota Pariaman',
          'Kota Payakumbuh',
          'Kota Sawahlunto',
          'Kota Solok',
          'Kota Sungai Penuh'
        ];
        for (const nama of listKab) {
          const exists = await Kabupaten.findOne({ where: { nama_kabupaten: nama } });
          if (!exists) {
            await Kabupaten.create({ nama_kabupaten: nama });
          }
        }
      } catch (e) {
        console.log('ℹ️ Skipping legacy kabupaten seeding (table not found).');
      }
    }
    await ensureSumbarKabupaten();
    
    // Init Socket.IO
    try { initSocket(server); } catch (e) { console.warn('Socket init failed:', e?.message); }


    // ─── CRON JOB: SLA Check setiap hari jam 07.00 ───────────────────────────
    const { Op } = require('sequelize');
    cron.schedule('0 7 * * *', async () => {
      console.log('[CRON] Running daily SLA check...');
      try {
        const [rows] = await sequelize.query(
          `SELECT laporan_id FROM detail_laporan_pk WHERE selesai_at IS NULL`,
          { type: sequelize.QueryTypes.SELECT }
        );
        for (const row of rows) {
          await checkAndEnforceSLA(row.laporan_id);
        }
        console.log(`[CRON] SLA check selesai, ${rows.length} laporan dicek.`);
      } catch(e) { console.error('[CRON] SLA check error:', e.message); }
    }, { timezone: "Asia/Jakarta" });
    console.log('[CRON] SLA scheduler aktif (setiap hari 07:00 WIB)');

    // ─── ONE-TIME SLA Check saat server start ────────────────────────────────
    (async () => {
      try {
        const { checkAndEnforceSLA } = require('./controllers/laporanPkController');
        const rows = await sequelize.query(
          `SELECT laporan_id FROM detail_laporan_pk WHERE selesai_at IS NULL`,
          { type: sequelize.QueryTypes.SELECT }
        );
        for (const row of rows) {
          await checkAndEnforceSLA(row.laporan_id);
        }
        console.log(`[SLA] Startup check selesai, ${rows.length} laporan dicek.`);
      } catch(e) { console.error('[SLA] Startup check error:', e.message); }
    })();


    // Start server
    server.listen(PORT, HOST, () => {
      console.log(`🚀 Server running on http://${HOST}:${PORT}`);
      console.log(`📝 Environment: ${process.env.NODE_ENV || 'development'}`);
    });
  } catch (err) {
    console.error('❌ Failed to start server:', err);
    process.exit(1);
  }
})();

module.exports = app;
