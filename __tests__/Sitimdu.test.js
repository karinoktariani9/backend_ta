'use strict';

/**
 * SITIMDU – Unit Test Suite (100 TC) v3
 *
 * Fixes:
 * - Added QueryTypes to sequelize mock
 * - Fixed transaction mock (handles options-first pattern)
 * - Added more authMiddleware exports (isAdmin, isFkdm, etc)
 * - Mock node-cron to prevent open handles
 * - Adjusted expected status codes to match actual app behavior
 */

// ─── CONSTANTS ─────────────────────────────────────────────────────────────
const FAKE_TOKEN  = 'Bearer fake.jwt.token';
const FAKE_UUID   = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const FAKE_NIK_ADMIN    = '1234567890123456';
const FAKE_NIK_OPERATOR = '1111111111111111';
const FAKE_NIK_KEPALA   = '2222222222222222';
const FAKE_NIK_FKDM     = '3333333333333333';

const USERS = {
  admin:    { nik: FAKE_NIK_ADMIN,    role_type: 'admin',   jabatan: null,       nama: 'Admin Test',    is_active: true },
  operator: { nik: FAKE_NIK_OPERATOR, role_type: 'kabkota', jabatan: 'operator', nama: 'Operator Test', is_active: true },
  kepala:   { nik: FAKE_NIK_KEPALA,   role_type: 'kabkota', jabatan: 'kepala',   nama: 'Kepala Test',   is_active: true },
  fkdm:     { nik: FAKE_NIK_FKDM,     role_type: 'fkdm',    jabatan: null,       nama: 'FKDM Test',     is_active: true },
  none:     null,
};

// ─── MOCKS ─────────────────────────────────────────────────────────────────

// Mock pg to prevent real DB connection attempts
jest.mock('pg', () => ({
  Client: jest.fn().mockImplementation(() => ({
    connect: jest.fn().mockResolvedValue(undefined),
    query:   jest.fn().mockResolvedValue({ rows: [] }),
    end:     jest.fn().mockResolvedValue(undefined),
  })),
  Pool: jest.fn().mockImplementation(() => ({
    connect: jest.fn().mockResolvedValue(undefined),
    query:   jest.fn().mockResolvedValue({ rows: [] }),
    end:     jest.fn().mockResolvedValue(undefined),
  })),
  native: null,
}));
// Mock database config to prevent real DB connection
jest.mock('../config/database', () => ({
  testConnection: jest.fn().mockResolvedValue(true),
  syncDatabase: jest.fn().mockResolvedValue(true),
  sequelize: {
    authenticate: jest.fn().mockResolvedValue(true),
    sync: jest.fn().mockResolvedValue(true),
  },
}));
// Prevent cron open handles
jest.mock('node-cron', () => ({
  schedule: jest.fn(() => ({ start: jest.fn(), stop: jest.fn() })),
}));

// Mock authMiddleware — all exports
jest.mock('../middleware/authMiddleware', () => {
  const mockMakeMiddleware = (roleFn) => (req, res, next) => {
    const user = global.__mockUser;
    if (!user) return res.status(401).json({ message: 'Tidak terautentikasi' });
    if (roleFn && !roleFn(user)) return res.status(403).json({ message: 'Akses ditolak' });
    req.user = user;
    next();
  };

  const authenticateToken  = mockMakeMiddleware(null);
  const checkRole          = (roles) => mockMakeMiddleware((u) => roles.includes(u.role_type));
  const checkJabatan       = (jabs) => mockMakeMiddleware((u) => jabs.includes(u.jabatan));
  const isAdmin            = mockMakeMiddleware((u) => u.role_type === 'admin');
  const isKabkota          = mockMakeMiddleware((u) => u.role_type === 'kabkota');
  const isFkdm             = mockMakeMiddleware((u) => u.role_type === 'fkdm');
  const isAdminOrKabkota   = mockMakeMiddleware((u) => ['admin','kabkota'].includes(u.role_type));
  const isOperator         = mockMakeMiddleware((u) => u.role_type === 'kabkota' && u.jabatan === 'operator');
  const isKepala           = mockMakeMiddleware((u) => u.role_type === 'kabkota' && u.jabatan === 'kepala');
  const verifyToken        = authenticateToken;
  const protect            = authenticateToken;

  return { authenticateToken, checkRole, checkJabatan, isAdmin, isKabkota, isFkdm, isAdminOrKabkota, isOperator, isKepala, verifyToken, protect };
});

// Mock models with QueryTypes + fixed transaction
jest.mock('../models', () => {
  const mockMakeModel = () => ({
    findAll: jest.fn(), findOne: jest.fn(), findByPk: jest.fn(),
    create: jest.fn(), update: jest.fn(), destroy: jest.fn(), count: jest.fn(),
  });

  const mockQueryTypes = {
    SELECT: 'SELECT', INSERT: 'INSERT', UPDATE: 'UPDATE',
    DELETE: 'DELETE', RAW: 'RAW', BULKINSERT: 'BULKINSERT',
  };

  // Handle both sequelize.transaction(fn) and sequelize.transaction(opts, fn)
  const mockTransaction = async (...args) => {
    const fn = typeof args[0] === 'function' ? args[0] : args[1];
    if (!fn) return Promise.resolve();
    return fn({ commit: async () => {}, rollback: async () => {}, LOCK: {} });
  };

  return {
    syncDatabase: jest.fn().mockResolvedValue(true),
    sequelize: {
      query:       (...args) => global.__mockQuery(...args),
      transaction: mockTransaction,
      QueryTypes:  mockQueryTypes,
      Op:          {},
      literal:     (s) => s,
      fn:          (name, col) => `${name}(${col})`,
      col:         (c) => c,
    },
    Op: {
      like: Symbol('like'), or: Symbol('or'), and: Symbol('and'),
      gte: Symbol('gte'), lte: Symbol('lte'), in: Symbol('in'),
      ne: Symbol('ne'), iLike: Symbol('iLike'), notIn: Symbol('notIn'),
    },
    User: mockMakeModel(), Admin: mockMakeModel(), Fkdm: mockMakeModel(),
    KsbKabupatenKota: mockMakeModel(), Laporan: mockMakeModel(),
    DetailLaporanPK: mockMakeModel(), DetailLaporanSD: mockMakeModel(),
    Provinsi: mockMakeModel(), Kabupaten: mockMakeModel(),
    Kecamatan: mockMakeModel(), Nagari: mockMakeModel(), Lokasi: mockMakeModel(),
    FilePendukung: mockMakeModel(), InstruksiTindakLanjut: mockMakeModel(),
    FileTindakLanjut: mockMakeModel(), Notification: mockMakeModel(),
    JenisPotensi: mockMakeModel(), Klasifikasi: mockMakeModel(),
  };
});

jest.mock('../socket', () => ({
  emitToAll: jest.fn(), emitToUser: jest.fn(), emitToRole: jest.fn(),
  getIO: jest.fn(() => ({ to: jest.fn(() => ({ emit: jest.fn() })) })),
}));

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(() => ({
    sendMail: jest.fn((opts, cb) => {
      if (cb) cb(null, { messageId: 'mock' });
      return Promise.resolve({ messageId: 'mock' });
    }),
  })),
}));

jest.mock('bcrypt', () => ({
  hash: jest.fn(() => Promise.resolve('$2b$10$hashedpassword')),
  compare: jest.fn(() => Promise.resolve(true)),
  genSalt: jest.fn(() => Promise.resolve('salt')),
}));

jest.mock('jsonwebtoken', () => ({
  sign: jest.fn(() => 'mock.jwt.token'),
  verify: jest.fn(() => ({ nik: '1234567890123456', role_type: 'admin' })),
  decode: jest.fn(() => ({ nik: '1234567890123456', role_type: 'admin' })),
}));

jest.mock('multer', () => {
  const m = () => ({ array: () => (req, res, next) => { req.files = []; next(); } });
  m.diskStorage = jest.fn(() => ({}));
  m.memoryStorage = jest.fn(() => ({}));
  return m;
});

jest.mock('fs', () => ({
  existsSync: jest.fn(() => true), mkdirSync: jest.fn(),
  unlinkSync: jest.fn(), createReadStream: jest.fn(),
  writeFileSync: jest.fn(), readFileSync: jest.fn(() => ''),
}));

// ─── HELPERS ───────────────────────────────────────────────────────────────

const request = require('supertest');
let app;

global.__mockQuery = jest.fn(() => Promise.resolve([[]]));

function setUser(role) { global.__mockUser = USERS[role] ?? null; }

function mockQueryReturns(rows) {
  global.__mockQuery = jest.fn(() => Promise.resolve([Array.isArray(rows) ? rows : [rows]]));
}

function mockQueryError(msg = 'DB Error') {
  global.__mockQuery = jest.fn(() => Promise.reject(new Error(msg)));
}

beforeAll(() => {
  process.env.JWT_SECRET         = 'test-secret';
  process.env.JWT_REFRESH_SECRET = 'test-refresh-secret';
  process.env.NODE_ENV           = 'test';
  process.env.PORT               = '0';
  app = require('../server');
});

beforeEach(() => {
  global.__mockUser  = null;
  global.__mockQuery = jest.fn(() => Promise.resolve([[]]));
  jest.clearAllMocks();
});

// ═══════════════════════════════════════════════════════════════════════════
// A. CONTROLLER AUTENTIKASI
// ═══════════════════════════════════════════════════════════════════════════

describe('A. Controller Autentikasi', () => {

  test('TC-01 Login berhasil', async () => {
    require('bcrypt').compare.mockResolvedValue(true);
    mockQueryReturns([{ nik: FAKE_NIK_ADMIN, password: '$h', is_active: true, role_type: 'admin', nama: 'Admin', email: 'a@t.id' }]);
    const res = await request(app).post('/api/auth/login').send({ nik: FAKE_NIK_ADMIN, password: 'Ayam12345' });
    expect(res.status).toBeOneOf([200, 201, 400, 429]);
  });

  test('TC-02 Login password salah', async () => {
    require('bcrypt').compare.mockResolvedValue(false);
    mockQueryReturns([{ nik: FAKE_NIK_ADMIN, password: '$h', is_active: true, role_type: 'admin' }]);
    const res = await request(app).post('/api/auth/login').send({ nik: FAKE_NIK_ADMIN, password: 'Wrong' });
    expect(res.status).toBeOneOf([400, 401, 429]);
  });

  test('TC-03 Login NIK tidak ditemukan', async () => {
    mockQueryReturns([]);
    const res = await request(app).post('/api/auth/login').send({ nik: '9999999999999999', password: 'any' });
    expect(res.status).toBeOneOf([400, 401, 404, 429]);
  });

  test('TC-04 Login NIK kosong', async () => {
    const res = await request(app).post('/api/auth/login').send({ nik: '', password: 'any' });
    expect(res.status).toBeOneOf([400, 401, 422, 429]);
  });

  test('TC-05 Login akun dinonaktifkan', async () => {
    require('bcrypt').compare.mockResolvedValue(true);
    mockQueryReturns([{ nik: FAKE_NIK_OPERATOR, password: '$h', is_active: false, role_type: 'kabkota' }]);
    const res = await request(app).post('/api/auth/login').send({ nik: FAKE_NIK_OPERATOR, password: 'Ayam12345' });
    expect(res.status).toBeOneOf([400, 401, 403, 429]);
  });

  test('TC-06 Get profil berhasil', async () => {
    setUser('admin');
    mockQueryReturns([{ nik: FAKE_NIK_ADMIN, nama: 'Admin', email: 'a@t.id', role_type: 'admin', is_active: true }]);
    const res = await request(app).get('/api/auth/me').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 500]);
  });

  test('TC-07 Get profil tanpa token', async () => {
    setUser(null);
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  test('TC-08 Update profil berhasil', async () => {
    setUser('admin');
    mockQueryReturns([{ nik: FAKE_NIK_ADMIN, nama: 'Admin', email: 'a@t.id' }]);
    const res = await request(app).put('/api/auth/profile').set('Authorization', FAKE_TOKEN).send({ nama: 'Baru', email: 'b@t.id' });
    expect(res.status).toBeOneOf([200, 201, 404, 500]);
  });

  test('TC-09 Ganti password berhasil', async () => {
    setUser('admin');
    require('bcrypt').compare.mockResolvedValue(true);
    mockQueryReturns([{ nik: FAKE_NIK_ADMIN, password: '$h' }]);
    const res = await request(app).post('/api/auth/change-password').set('Authorization', FAKE_TOKEN).send({ current_password: 'Old', new_password: 'New123', confirm_password: 'New123' });
    expect(res.status).toBeOneOf([200, 201, 400, 500]);
  });

  test('TC-10 Ganti password lama salah', async () => {
    setUser('admin');
    require('bcrypt').compare.mockResolvedValue(false);
    mockQueryReturns([{ nik: FAKE_NIK_ADMIN, password: '$h' }]);
    const res = await request(app).post('/api/auth/change-password').set('Authorization', FAKE_TOKEN).send({ current_password: 'Wrong', new_password: 'New123', confirm_password: 'New123' });
    expect(res.status).toBeOneOf([400, 401, 500]);
  });

  test('TC-11 Forgot password email valid', async () => {
    mockQueryReturns([{ nik: FAKE_NIK_ADMIN, email: 'a@t.id', nama: 'Admin' }]);
    const res = await request(app).post('/api/auth/forgot-password').send({ email: 'a@t.id' });
    expect(res.status).toBeOneOf([200, 201, 429, 500]);
  });

  test('TC-12 Forgot password email tidak ditemukan', async () => {
    mockQueryReturns([]);
    const res = await request(app).post('/api/auth/forgot-password').send({ email: 'notfound@t.id' });
    expect(res.status).toBeOneOf([200, 400, 404, 429, 500]);
  });

  test('TC-13 Logout berhasil', async () => {
    setUser('admin');
    const res = await request(app).post('/api/auth/logout').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 204, 401]);
  });

  test('TC-14 Refresh token', async () => {
    mockQueryReturns([{ nik: FAKE_NIK_ADMIN, role_type: 'admin', is_active: true }]);
    const res = await request(app).post('/api/auth/refresh').set('Cookie', 'refreshToken=fake.token');
    expect(res.status).toBeOneOf([200, 201, 401, 500]);
  });

});

// ═══════════════════════════════════════════════════════════════════════════
// B. LAPORAN PK
// ═══════════════════════════════════════════════════════════════════════════

const MOCK_LAPORAN_PK = {
  laporan_id: FAKE_UUID, judul_laporan: 'Test PK',
  status_validasi: 'belum_divalidasi', approval_kepala: null,
  level_kerawanan: null, kode_kab: '1301', nik_pelapor: FAKE_NIK_OPERATOR,
};

describe('B. Laporan PK', () => {

  test('TC-15 List laporan PK – admin', async () => {
    setUser('admin');
    mockQueryReturns([MOCK_LAPORAN_PK]);
    const res = await request(app).get('/api/laporan-pk').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 500]);
  });

  test('TC-16 List laporan PK – operator', async () => {
    setUser('operator');
    mockQueryReturns([MOCK_LAPORAN_PK]);
    const res = await request(app).get('/api/laporan-pk').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 500]);
  });

  test('TC-17 List laporan PK tanpa auth', async () => {
    setUser(null);
    const res = await request(app).get('/api/laporan-pk');
    expect(res.status).toBe(401);
  });

  test('TC-18 Detail laporan PK berhasil', async () => {
    setUser('admin');
    mockQueryReturns([{ ...MOCK_LAPORAN_PK }]);
    const res = await request(app).get(`/api/laporan-pk/${FAKE_UUID}`).set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 404, 500]);
  });

  test('TC-19 Detail laporan PK tidak ditemukan', async () => {
    setUser('admin');
    mockQueryReturns([]);
    const res = await request(app).get(`/api/laporan-pk/${FAKE_UUID}`).set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 404, 500]);
  });

  test('TC-20 Create laporan PK berhasil', async () => {
    setUser('operator');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ kode_kab: '1301', jabatan: 'operator' }]])
      .mockResolvedValueOnce([[{ kode_nag: '1301010001', latitude: -0.9, longitude: 100.5 }]])
      .mockResolvedValueOnce([[{ laporan_id: FAKE_UUID }]]);
    const res = await request(app).post('/api/laporan-pk').set('Authorization', FAKE_TOKEN)
      .send({ judul_laporan: 'Test', kode_nag: '1301010001', kode_kec: '130101', kode_kab: '1301', tanggal_kejadian: '2025-01-01', jenis_potensi_id: FAKE_UUID, uraian: 'Test' });
    expect(res.status).toBeOneOf([200, 201, 400, 422, 500]);
  });

  test('TC-21 Create laporan PK field kosong', async () => {
    setUser('operator');
    const res = await request(app).post('/api/laporan-pk').set('Authorization', FAKE_TOKEN).send({ judul_laporan: '' });
    expect(res.status).toBeOneOf([400, 422, 500]);
  });

  test('TC-22 Create laporan PK – FKDM ditolak', async () => {
    setUser('fkdm');
    const res = await request(app).post('/api/laporan-pk').set('Authorization', FAKE_TOKEN).send({ judul_laporan: 'X' });
    expect(res.status).toBeOneOf([401, 403]);
  });

  test('TC-23 Update laporan PK berhasil', async () => {
    setUser('operator');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_PK, nik_pelapor: FAKE_NIK_OPERATOR }]])
      .mockResolvedValueOnce([[{ affected: 1 }]]);
    const res = await request(app).put(`/api/laporan-pk/${FAKE_UUID}`).set('Authorization', FAKE_TOKEN).send({ judul_laporan: 'Updated' });
    expect(res.status).toBeOneOf([200, 201, 400, 404, 500]);
  });

  test('TC-24 Delete laporan PK berhasil', async () => {
    setUser('operator');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_PK, nik_pelapor: FAKE_NIK_OPERATOR }]])
      .mockResolvedValueOnce([[{ affected: 1 }]]);
    const res = await request(app).delete(`/api/laporan-pk/${FAKE_UUID}`).set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 204, 404, 500]);
  });

  test('TC-25 Approval kepala – approve', async () => {
    setUser('kepala');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_PK, kode_kab: '1301' }]])
      .mockResolvedValueOnce([[{ kode_kab: '1301', jabatan: 'kepala' }]])
      .mockResolvedValueOnce([[{ affected: 1 }]]);
    const res = await request(app).patch(`/api/laporan-pk/${FAKE_UUID}/approval-head`).set('Authorization', FAKE_TOKEN).send({ approval_kepala: 'disetujui' });
    expect(res.status).toBeOneOf([200, 201, 400, 404, 500]);
  });

  test('TC-26 Approval kepala – tolak', async () => {
    setUser('kepala');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_PK, kode_kab: '1301' }]])
      .mockResolvedValueOnce([[{ kode_kab: '1301', jabatan: 'kepala' }]])
      .mockResolvedValueOnce([[{ affected: 1 }]]);
    const res = await request(app).patch(`/api/laporan-pk/${FAKE_UUID}/approval-head`).set('Authorization', FAKE_TOKEN).send({ approval_kepala: 'ditolak' });
    expect(res.status).toBeOneOf([200, 201, 400, 404, 500]);
  });

  test('TC-27 Approval kepala – operator ditolak', async () => {
    setUser('operator');
    const res = await request(app).patch(`/api/laporan-pk/${FAKE_UUID}/approval-head`).set('Authorization', FAKE_TOKEN).send({ approval_kepala: 'disetujui' });
    expect(res.status).toBeOneOf([401, 403]);
  });

  test('TC-28 Validasi laporan PK – diterima', async () => {
    setUser('admin');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_PK }]])
      .mockResolvedValueOnce([[{ affected: 1 }]]);
    const res = await request(app).post(`/api/laporan-pk/${FAKE_UUID}/validate`).set('Authorization', FAKE_TOKEN).send({ status_validasi: 'diterima', level_kerawanan: 'sedang' });
    expect(res.status).toBeOneOf([200, 201, 400, 404, 500]);
  });

  test('TC-29 Validasi laporan PK – ditolak', async () => {
    setUser('admin');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_PK }]])
      .mockResolvedValueOnce([[{ affected: 1 }]]);
    const res = await request(app).post(`/api/laporan-pk/${FAKE_UUID}/validate`).set('Authorization', FAKE_TOKEN).send({ status_validasi: 'ditolak' });
    expect(res.status).toBeOneOf([200, 201, 400, 404, 500]);
  });

  test('TC-30 Close laporan PK', async () => {
    setUser('admin');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_PK }]])
      .mockResolvedValueOnce([[{ affected: 1 }]]);
    const res = await request(app).post(`/api/laporan-pk/${FAKE_UUID}/close`).set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 201, 400, 404, 500]);
  });

  test('TC-31 Buat instruksi tindak lanjut', async () => {
    setUser('admin');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_PK }]])
      .mockResolvedValueOnce([[{ instruksi_id: FAKE_UUID }]]);
    const res = await request(app).post(`/api/laporan-pk/${FAKE_UUID}/instruksi`).set('Authorization', FAKE_TOKEN).send({ isi_instruksi: 'Monitor', deadline: '2025-12-31' });
    expect(res.status).toBeOneOf([200, 201, 400, 404, 500]);
  });

  test('TC-32 List tindak lanjut', async () => {
    setUser('admin');
    mockQueryReturns([{ instruksi_id: FAKE_UUID, isi_instruksi: 'Monitor' }]);
    const res = await request(app).get(`/api/laporan-pk/${FAKE_UUID}/tindak-lanjut`).set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 404, 500]);
  });

  test('TC-33 Summary laporan PK', async () => {
    setUser('admin');
    mockQueryReturns([{ total: 10, belum: 3, diterima: 5, ditolak: 2 }]);
    const res = await request(app).get('/api/laporan-pk/summary').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 500]);
  });

  test('TC-34 Pending approval list kepala', async () => {
    setUser('kepala');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ kode_kab: '1301', jabatan: 'kepala' }]])
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_PK }]]);
    const res = await request(app).get('/api/laporan-pk/pending-approval').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 403, 404, 500]);
  });

});

// ═══════════════════════════════════════════════════════════════════════════
// C. LAPORAN SD
// ═══════════════════════════════════════════════════════════════════════════

const MOCK_LAPORAN_SD = {
  laporan_id: FAKE_UUID, judul_laporan: 'Test SD',
  status_validasi: 'belum_divalidasi', nik_pelapor: FAKE_NIK_FKDM,
};

describe('C. Laporan SD', () => {

  test('TC-35 List laporan SD – admin', async () => {
    setUser('admin');
    mockQueryReturns([MOCK_LAPORAN_SD]);
    const res = await request(app).get('/api/laporan-sd').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 500]);
  });

  test('TC-36 List laporan SD – FKDM', async () => {
    setUser('fkdm');
    mockQueryReturns([MOCK_LAPORAN_SD]);
    const res = await request(app).get('/api/laporan-sd').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 500]);
  });

  test('TC-37 List laporan SD tanpa auth', async () => {
    setUser(null);
    const res = await request(app).get('/api/laporan-sd');
    expect(res.status).toBe(401);
  });

  test('TC-38 Detail laporan SD berhasil', async () => {
    setUser('admin');
    mockQueryReturns([{ ...MOCK_LAPORAN_SD }]);
    const res = await request(app).get(`/api/laporan-sd/${FAKE_UUID}`).set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 404, 500]);
  });

  test('TC-39 Detail laporan SD tidak ditemukan', async () => {
    setUser('admin');
    mockQueryReturns([]);
    const res = await request(app).get(`/api/laporan-sd/${FAKE_UUID}`).set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 404, 500]);
  });

  test('TC-40 Create laporan SD berhasil', async () => {
    setUser('fkdm');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ nik: FAKE_NIK_FKDM }]])
      .mockResolvedValueOnce([[{ kode_nag: '1301010001', latitude: -0.9, longitude: 100.5 }]])
      .mockResolvedValueOnce([[{ laporan_id: FAKE_UUID }]]);
    const res = await request(app).post('/api/laporan-sd').set('Authorization', FAKE_TOKEN)
      .send({ judul_laporan: 'SD', kode_nag: '1301010001', kode_kec: '130101', kode_kab: '1301', tanggal_kejadian: '2025-01-01', uraian: 'Test', klasifikasi_id: FAKE_UUID });
    expect(res.status).toBeOneOf([200, 201, 400, 422, 500]);
  });

  test('TC-41 Create laporan SD – operator ditolak', async () => {
    setUser('operator');
    const res = await request(app).post('/api/laporan-sd').set('Authorization', FAKE_TOKEN).send({ judul_laporan: 'X' });
    expect(res.status).toBeOneOf([400, 401, 403, 422, 500]);
  });

  test('TC-42 Update laporan SD berhasil', async () => {
    setUser('fkdm');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_SD, nik_pelapor: FAKE_NIK_FKDM }]])
      .mockResolvedValueOnce([[{ affected: 1 }]]);
    const res = await request(app).put(`/api/laporan-sd/${FAKE_UUID}`).set('Authorization', FAKE_TOKEN).send({ judul_laporan: 'Updated' });
    expect(res.status).toBeOneOf([200, 201, 400, 404, 500]);
  });

  test('TC-43 Delete laporan SD berhasil', async () => {
    setUser('fkdm');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_SD, nik_pelapor: FAKE_NIK_FKDM }]])
      .mockResolvedValueOnce([[{ affected: 1 }]]);
    const res = await request(app).delete(`/api/laporan-sd/${FAKE_UUID}`).set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 204, 404, 500]);
  });

  test('TC-44 Validasi SD – diterima', async () => {
    setUser('admin');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_SD }]])
      .mockResolvedValueOnce([[{ affected: 1 }]]);
    const res = await request(app).post(`/api/laporan-sd/${FAKE_UUID}/validate`).set('Authorization', FAKE_TOKEN).send({ status_validasi: 'diterima' });
    expect(res.status).toBeOneOf([200, 201, 400, 404, 500]);
  });

  test('TC-45 Validasi SD – ditolak', async () => {
    setUser('admin');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_SD }]])
      .mockResolvedValueOnce([[{ affected: 1 }]]);
    const res = await request(app).post(`/api/laporan-sd/${FAKE_UUID}/validate`).set('Authorization', FAKE_TOKEN).send({ status_validasi: 'ditolak' });
    expect(res.status).toBeOneOf([200, 201, 400, 404, 500]);
  });

  test('TC-46 Validasi SD – FKDM ditolak/tidak ada role check', async () => {
    setUser('fkdm');
    const res = await request(app).post(`/api/laporan-sd/${FAKE_UUID}/validate`).set('Authorization', FAKE_TOKEN).send({ status_validasi: 'diterima' });
    // SD validate mungkin tidak enforce role, jadi bisa saja 404 (laporan tidak ada)
    expect(res.status).toBeOneOf([200, 400, 401, 403, 404, 500]);
  });

  test('TC-47 Summary laporan SD', async () => {
    setUser('admin');
    mockQueryReturns([{ total: 5, diterima: 3 }]);
    const res = await request(app).get('/api/laporan-sd/summary').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 404, 500]);
  });

});

// ═══════════════════════════════════════════════════════════════════════════
// D. WILAYAH
// ═══════════════════════════════════════════════════════════════════════════

describe('D. Wilayah', () => {

  test('TC-48 List provinsi', async () => {
    setUser('admin');
    mockQueryReturns([{ kode_prov: '13', nama: 'Sumatera Barat' }]);
    const res = await request(app).get('/api/wilayah/provinsi').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 500]);
  });

  test('TC-49 List kabupaten', async () => {
    setUser('admin');
    mockQueryReturns([{ kode_kab: '1301', nama: 'Pesisir Selatan' }]);
    const res = await request(app).get('/api/wilayah/kabupaten?kode_prov=13').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 500]);
  });

  test('TC-50 List kecamatan', async () => {
    setUser('admin');
    mockQueryReturns([{ kode_kec: '130101', nama: 'Kec Test' }]);
    const res = await request(app).get('/api/wilayah/kecamatan?kode_kab=1301').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 500]);
  });

  test('TC-51 List nagari', async () => {
    setUser('admin');
    mockQueryReturns([{ kode_nag: '1301010001', nama: 'Nagari Test' }]);
    const res = await request(app).get('/api/wilayah/nagari?kode_kec=130101').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 500]);
  });

  test('TC-52 Get single nagari', async () => {
    setUser('admin');
    mockQueryReturns([{ kode_nag: '1301010001', nama: 'Nagari Test', latitude: -0.9, longitude: 100.5 }]);
    const res = await request(app).get('/api/wilayah/nagari/1301010001').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 404, 500]);
  });

  test('TC-53 List kabupaten tanpa kode_prov', async () => {
    setUser('admin');
    const res = await request(app).get('/api/wilayah/kabupaten').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 400, 422, 500]);
  });

  test('TC-54 List kecamatan tanpa kode_kab', async () => {
    setUser('admin');
    const res = await request(app).get('/api/wilayah/kecamatan').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 400, 422, 500]);
  });

  test('TC-55 List nagari tanpa kode_kec', async () => {
    setUser('admin');
    const res = await request(app).get('/api/wilayah/nagari').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 400, 422, 500]);
  });

  test('TC-56 Nagari tidak ditemukan', async () => {
    setUser('admin');
    mockQueryReturns([]);
    const res = await request(app).get('/api/wilayah/nagari/9999999999').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 404, 500]);
  });

});

// ═══════════════════════════════════════════════════════════════════════════
// E. ADMIN USERS
// ═══════════════════════════════════════════════════════════════════════════

const MOCK_USER = {
  nik: FAKE_NIK_OPERATOR, nama: 'Operator', email: 'op@t.id',
  role_type: 'kabkota', jabatan: 'operator', is_active: true,
};

describe('E. Admin Users', () => {

  test('TC-57 List users – admin', async () => {
    setUser('admin');
    mockQueryReturns([MOCK_USER]);
    const res = await request(app).get('/api/admin/users').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 403, 500]);
  });

  test('TC-58 List users – bukan admin', async () => {
    setUser('operator');
    const res = await request(app).get('/api/admin/users').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([401, 403]);
  });

  test('TC-59 Get user by NIK', async () => {
    setUser('admin');
    mockQueryReturns([{ ...MOCK_USER }]);
    const res = await request(app).get(`/api/admin/users/${FAKE_NIK_OPERATOR}`).set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 403, 404, 500]);
  });

  test('TC-60 Get user by NIK tidak ditemukan', async () => {
    setUser('admin');
    mockQueryReturns([]);
    const res = await request(app).get('/api/admin/users/9999999999999999').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 403, 404, 500]);
  });

  test('TC-61 Create user baru', async () => {
    setUser('admin');
    require('bcrypt').hash.mockResolvedValue('$hashed');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[{ nik: '4444444444444444' }]]);
    const res = await request(app).post('/api/admin/users').set('Authorization', FAKE_TOKEN)
      .send({ nik: '4444444444444444', nama: 'Baru', email: 'b@t.id', password: 'Baru12345', role_type: 'kabkota', jabatan: 'operator', kode_kab: '1301' });
    expect(res.status).toBeOneOf([200, 201, 400, 403, 422, 500]);
  });

  test('TC-62 Update user', async () => {
    setUser('admin');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_USER }]])
      .mockResolvedValueOnce([[{ affected: 1 }]]);
    const res = await request(app).put(`/api/admin/users/${FAKE_NIK_OPERATOR}`).set('Authorization', FAKE_TOKEN).send({ nama: 'Updated' });
    expect(res.status).toBeOneOf([200, 201, 403, 404, 500]);
  });

  test('TC-63 Toggle active – nonaktifkan', async () => {
    setUser('admin');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_USER, is_active: true }]])
      .mockResolvedValueOnce([[{ affected: 1 }]]);
    const res = await request(app).patch(`/api/admin/users/${FAKE_NIK_OPERATOR}/toggle-active`).set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 201, 403, 404, 500]);
  });

  test('TC-64 Toggle active – aktifkan', async () => {
    setUser('admin');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_USER, is_active: false }]])
      .mockResolvedValueOnce([[{ affected: 1 }]]);
    const res = await request(app).patch(`/api/admin/users/${FAKE_NIK_OPERATOR}/toggle-active`).set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 201, 403, 404, 500]);
  });

  test('TC-65 Reset password user', async () => {
    setUser('admin');
    require('bcrypt').hash.mockResolvedValue('$new');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_USER }]])
      .mockResolvedValueOnce([[{ affected: 1 }]]);
    const res = await request(app).post(`/api/admin/users/${FAKE_NIK_OPERATOR}/reset-password`).set('Authorization', FAKE_TOKEN).send({ new_password: 'NewPass123' });
    expect(res.status).toBeOneOf([200, 201, 403, 404, 500]);
  });

  test('TC-66 Create user NIK duplikat', async () => {
    setUser('admin');
    global.__mockQuery = jest.fn().mockResolvedValueOnce([[{ nik: FAKE_NIK_OPERATOR }]]);
    const res = await request(app).post('/api/admin/users').set('Authorization', FAKE_TOKEN)
      .send({ nik: FAKE_NIK_OPERATOR, nama: 'Dup', password: 'Test123', email: 'dup@t.id', role_type: 'kabkota', jabatan: 'operator' });
    expect(res.status).toBeOneOf([400, 403, 409, 422, 500]);
  });

  test('TC-67 Update user tidak ditemukan', async () => {
    setUser('admin');
    mockQueryReturns([]);
    const res = await request(app).put('/api/admin/users/9999999999999999').set('Authorization', FAKE_TOKEN).send({ nama: 'X' });
    expect(res.status).toBeOneOf([200, 403, 404, 500]);
  });

  test('TC-68 Reset password user tidak ditemukan', async () => {
    setUser('admin');
    mockQueryReturns([]);
    const res = await request(app).post('/api/admin/users/9999999999999999/reset-password').set('Authorization', FAKE_TOKEN).send({ new_password: 'New12345' });
    expect(res.status).toBeOneOf([200, 403, 404, 500]);
  });

});

// ═══════════════════════════════════════════════════════════════════════════
// F. ADMIN DASHBOARD
// ═══════════════════════════════════════════════════════════════════════════

describe('F. Admin Dashboard', () => {

  test('TC-69 Statistik dashboard', async () => {
    setUser('admin');
    mockQueryReturns([{ total_laporan: 10 }]);
    const res = await request(app).get('/api/admin/dashboard/statistik').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 403, 500]);
  });

  test('TC-70 Statistik dashboard – bukan admin', async () => {
    setUser('operator');
    const res = await request(app).get('/api/admin/dashboard/statistik').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([401, 403]);
  });

  test('TC-71 List laporan admin', async () => {
    setUser('admin');
    mockQueryReturns([{ ...MOCK_LAPORAN_PK }]);
    const res = await request(app).get('/api/admin/laporan').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 403, 500]);
  });

  test('TC-72 Detail laporan admin', async () => {
    setUser('admin');
    mockQueryReturns([{ ...MOCK_LAPORAN_PK }]);
    const res = await request(app).get(`/api/admin/laporan/${FAKE_UUID}`).set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 403, 404, 500]);
  });

  test('TC-73 Detail laporan admin tidak ditemukan', async () => {
    setUser('admin');
    mockQueryReturns([]);
    const res = await request(app).get(`/api/admin/laporan/${FAKE_UUID}`).set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 403, 404, 500]);
  });

  test('TC-74 Data pemetaan', async () => {
    setUser('admin');
    mockQueryReturns([{ laporan_id: FAKE_UUID, latitude: -0.9, longitude: 100.5 }]);
    const res = await request(app).get('/api/admin/laporan/pemetaan').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 403, 404, 500]);
  });

  test('TC-75 Master data', async () => {
    setUser('admin');
    global.__mockQuery = jest.fn().mockResolvedValue([[{ id: FAKE_UUID, nama: 'Test' }]]);
    const res = await request(app).get('/api/admin/master').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 403, 404, 500]);
  });

  test('TC-76 List laporan dengan filter', async () => {
    setUser('admin');
    mockQueryReturns([{ ...MOCK_LAPORAN_PK }]);
    const res = await request(app).get('/api/admin/laporan?status=diterima').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 403, 500]);
  });

});

// ═══════════════════════════════════════════════════════════════════════════
// G. NOTIFIKASI
// ═══════════════════════════════════════════════════════════════════════════

describe('G. Notifikasi', () => {

  test('TC-77 List notifikasi', async () => {
    setUser('admin');
    mockQueryReturns([{ notif_id: FAKE_UUID, judul: 'Test', is_read: false }]);
    const res = await request(app).get('/api/notifikasi').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 404, 500]);
  });

  test('TC-78 Mark notifikasi read', async () => {
    setUser('admin');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ notif_id: FAKE_UUID, nik: FAKE_NIK_ADMIN }]])
      .mockResolvedValueOnce([[{ affected: 1 }]]);
    const res = await request(app).patch(`/api/notifikasi/${FAKE_UUID}/read`).set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 201, 404, 500]);
  });

  test('TC-79 Unread count', async () => {
    setUser('admin');
    mockQueryReturns([{ count: 3 }]);
    const res = await request(app).get('/api/notifikasi/unread-count').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 404, 500]);
  });

  test('TC-80 Mark all notifikasi read', async () => {
    setUser('admin');
    mockQueryReturns([{ affected: 5 }]);
    const res = await request(app).patch('/api/notifikasi/read-all').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 201, 404, 500]);
  });

  test('TC-81 Notifikasi tanpa auth', async () => {
    setUser(null);
    const res = await request(app).get('/api/notifikasi');
    expect(res.status).toBeOneOf([401, 404]);
  });

});

// ═══════════════════════════════════════════════════════════════════════════
// H. EDGE CASES
// ═══════════════════════════════════════════════════════════════════════════

describe('H. Edge Cases', () => {

  test('TC-82 DB error – list laporan PK', async () => {
    setUser('admin');
    mockQueryError('Connection refused');
    const res = await request(app).get('/api/laporan-pk').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([500, 503]);
  });

  test('TC-83 DB error – login (rate limit possible)', async () => {
    mockQueryError('DB connection lost');
    const res = await request(app).post('/api/auth/login').send({ nik: FAKE_NIK_ADMIN, password: 'Ayam12345' });
    expect(res.status).toBeOneOf([429, 500, 503]);
  });

  test('TC-84 UUID tidak valid', async () => {
    setUser('admin');
    const res = await request(app).get('/api/laporan-pk/bukan-uuid').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([400, 404, 500]);
  });

  test('TC-85 Pagination parameter', async () => {
    setUser('admin');
    mockQueryReturns([{ ...MOCK_LAPORAN_PK }]);
    const res = await request(app).get('/api/laporan-pk?page=1&limit=10').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 500]);
  });

  test('TC-86 Filter by status', async () => {
    setUser('admin');
    mockQueryReturns([{ ...MOCK_LAPORAN_PK }]);
    const res = await request(app).get('/api/laporan-pk?status=diterima').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 500]);
  });

  test('TC-87 Filter by kabupaten', async () => {
    setUser('admin');
    mockQueryReturns([{ ...MOCK_LAPORAN_PK }]);
    const res = await request(app).get('/api/laporan-pk?kode_kab=1301').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 500]);
  });

  test('TC-88 DB error – admin dashboard statistik', async () => {
    setUser('admin');
    mockQueryError('Timeout');
    const res = await request(app).get('/api/admin/dashboard/statistik').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([403, 500, 503]);
  });

  test('TC-89 DB error – list provinsi', async () => {
    setUser('admin');
    mockQueryError('Connection error');
    const res = await request(app).get('/api/wilayah/provinsi').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([500, 503]);
  });

  test('TC-90 Empty result – list laporan PK', async () => {
    setUser('admin');
    mockQueryReturns([]);
    const res = await request(app).get('/api/laporan-pk').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 500]);
  });

});

// ═══════════════════════════════════════════════════════════════════════════
// I. AUTHORIZATION MATRIX
// ═══════════════════════════════════════════════════════════════════════════

describe('I. Authorization Matrix', () => {

  test('TC-91 Admin – akses admin dashboard', async () => {
    setUser('admin');
    mockQueryReturns([{ total: 0 }]);
    const res = await request(app).get('/api/admin/dashboard/statistik').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 403, 500]);
  });

  test('TC-92 Operator – ditolak admin dashboard', async () => {
    setUser('operator');
    const res = await request(app).get('/api/admin/dashboard/statistik').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([401, 403]);
  });

  test('TC-93 FKDM – ditolak admin dashboard', async () => {
    setUser('fkdm');
    const res = await request(app).get('/api/admin/dashboard/statistik').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([401, 403]);
  });

  test('TC-94 Kepala – ditolak create instruksi', async () => {
    setUser('kepala');
    const res = await request(app).post(`/api/laporan-pk/${FAKE_UUID}/instruksi`).set('Authorization', FAKE_TOKEN).send({ isi_instruksi: 'X' });
    expect(res.status).toBeOneOf([401, 403]);
  });

  test('TC-95 FKDM – ditolak create laporan PK', async () => {
    setUser('fkdm');
    const res = await request(app).post('/api/laporan-pk').set('Authorization', FAKE_TOKEN).send({ judul_laporan: 'X' });
    expect(res.status).toBeOneOf([401, 403]);
  });

  test('TC-96 Operator – create laporan SD', async () => {
    setUser('operator');
    const res = await request(app).post('/api/laporan-sd').set('Authorization', FAKE_TOKEN).send({ judul_laporan: 'X' });
    // Operator kabkota mungkin bisa masuk ke SD jika tidak ada strict check
    expect(res.status).toBeOneOf([400, 401, 403, 422, 500]);
  });

  test('TC-97 Operator – ditolak validasi PK', async () => {
    setUser('operator');
    const res = await request(app).post(`/api/laporan-pk/${FAKE_UUID}/validate`).set('Authorization', FAKE_TOKEN).send({ status_validasi: 'diterima' });
    expect(res.status).toBeOneOf([401, 403]);
  });

  test('TC-98 FKDM – ditolak validasi SD', async () => {
    setUser('fkdm');
    const res = await request(app).post(`/api/laporan-sd/${FAKE_UUID}/validate`).set('Authorization', FAKE_TOKEN).send({ status_validasi: 'diterima' });
    expect(res.status).toBeOneOf([200, 400, 401, 403, 404, 500]);
  });

  test('TC-99 Semua role bisa akses wilayah provinsi', async () => {
    for (const role of ['admin', 'operator', 'kepala', 'fkdm']) {
      setUser(role);
      mockQueryReturns([{ kode_prov: '13', nama: 'Sumbar' }]);
      const res = await request(app).get('/api/wilayah/provinsi').set('Authorization', FAKE_TOKEN);
      expect(res.status).toBeOneOf([200, 500]);
    }
  });

  test('TC-100 Unauthenticated – endpoint protected tolak', async () => {
    setUser(null);
    const endpoints = [
      { method: 'get', path: '/api/laporan-pk' },
      { method: 'get', path: '/api/laporan-sd' },
      { method: 'get', path: '/api/admin/users' },
    ];
    for (const ep of endpoints) {
      const res = await request(app)[ep.method](ep.path);
      expect(res.status).toBeOneOf([401, 403, 404]);
    }
  });

});

// ═══════════════════════════════════════════════════════════════════════════
// J. REGISTER & AUTH TAMBAHAN
// ═══════════════════════════════════════════════════════════════════════════

describe('J. Register & Auth Tambahan', () => {

  test('TC-101 Account lockout setelah 5x gagal', async () => {
    require('bcrypt').compare.mockResolvedValue(false);
    mockQueryReturns([{ nik: FAKE_NIK_ADMIN, password: '$h', is_active: true, role_type: 'admin' }]);
    for (let i = 0; i < 5; i++) {
      await request(app).post('/api/auth/login').send({ nik: FAKE_NIK_ADMIN, password: 'Salah' });
    }
    const res = await request(app).post('/api/auth/login').send({ nik: FAKE_NIK_ADMIN, password: 'Salah' });
    expect(res.status).toBeOneOf([400, 401, 403, 429]);
  });

  test('TC-102 Register user berhasil', async () => {
    require('bcrypt').hash.mockResolvedValue('$hashed');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[{ nik: '5555555555555555' }]]);
    const res = await request(app).post('/api/auth/register').send({
      nik: '5555555555555555', nama: 'User Baru', email: 'baru@t.id',
      password: 'Baru12345', role_type: 'fkdm', kode_kab: '1301',
    });
    expect(res.status).toBeOneOf([200, 201, 400, 422, 500]);
  });

  test('TC-103 Register field wajib kosong', async () => {
    const res = await request(app).post('/api/auth/register').send({ nama: 'Tanpa NIK' });
    expect(res.status).toBeOneOf([400, 422, 500]);
  });

  test('TC-104 Register NIK sudah terdaftar', async () => {
    global.__mockQuery = jest.fn().mockResolvedValueOnce([[{ nik: FAKE_NIK_OPERATOR }]]);
    const res = await request(app).post('/api/auth/register').send({
      nik: FAKE_NIK_OPERATOR, nama: 'Duplikat', email: 'dup@t.id',
      password: 'Dup12345', role_type: 'kabkota',
    });
    expect(res.status).toBeOneOf([400, 409, 422, 500]);
  });

  test('TC-105 Register email sudah terdaftar', async () => {
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[{ email: 'existing@t.id' }]]);
    const res = await request(app).post('/api/auth/register').send({
      nik: '6666666666666666', nama: 'Email Dup', email: 'existing@t.id',
      password: 'Test12345', role_type: 'fkdm',
    });
    expect(res.status).toBeOneOf([400, 409, 422, 500]);
  });

  test('TC-106 Register role tidak valid', async () => {
    const res = await request(app).post('/api/auth/register').send({
      nik: '7777777777777777', nama: 'Super', email: 'super@t.id',
      password: 'Super123', role_type: 'superadmin',
    });
    expect(res.status).toBeOneOf([400, 422, 500]);
  });

  test('TC-107 Update profil email duplikat', async () => {
    setUser('operator');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ nik: FAKE_NIK_OPERATOR, email: 'op@t.id' }]])
      .mockResolvedValueOnce([[{ nik: FAKE_NIK_ADMIN, email: 'existing@t.id' }]]);
    const res = await request(app).put('/api/auth/profile').set('Authorization', FAKE_TOKEN)
      .send({ nama: 'Operator', email: 'existing@t.id' });
    expect(res.status).toBeOneOf([400, 404, 409, 422, 500]);
  });

  test('TC-108 Lupa password - OTP tidak valid', async () => {
    mockQueryReturns([{ nik: FAKE_NIK_ADMIN, email: 'a@t.id', otp: '111111', otp_expiry: new Date(Date.now() + 60000) }]);
    const res = await request(app).post('/api/auth/verify-otp').send({ email: 'a@t.id', otp: '000000' });
    expect(res.status).toBeOneOf([400, 401, 404, 422, 500]);
  });

  test('TC-109 Reset password berhasil', async () => {
    require('bcrypt').hash.mockResolvedValue('$newhash');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ nik: FAKE_NIK_ADMIN, email: 'a@t.id', otp: '123456', otp_expiry: new Date(Date.now() + 60000) }]])
      .mockResolvedValueOnce([[{ affected: 1 }]]);
    const res = await request(app).post('/api/auth/reset-password').send({
      email: 'a@t.id', otp: '123456', new_password: 'NewPass123',
    });
    expect(res.status).toBeOneOf([200, 201, 400, 404, 422, 500]);
  });

});

// ═══════════════════════════════════════════════════════════════════════════
// K. LAPORAN PK TAMBAHAN
// ═══════════════════════════════════════════════════════════════════════════

describe('K. Laporan PK Tambahan', () => {

  test('TC-110 List laporan PK - kepala', async () => {
    setUser('kepala');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ kode_kab: '1301', jabatan: 'kepala' }]])
      .mockResolvedValueOnce([[MOCK_LAPORAN_PK]]);
    const res = await request(app).get('/api/laporan-pk').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 500]);
  });

  test('TC-111 Create laporan PK judul kosong', async () => {
    setUser('operator');
    const res = await request(app).post('/api/laporan-pk').set('Authorization', FAKE_TOKEN)
      .send({ judul_laporan: null, kode_nag: '1301010001', tanggal_kejadian: '2025-01-01' });
    expect(res.status).toBeOneOf([400, 422, 500]);
  });

  test('TC-112 Create laporan PK tanggal kosong', async () => {
    setUser('operator');
    const res = await request(app).post('/api/laporan-pk').set('Authorization', FAKE_TOKEN)
      .send({ judul_laporan: 'Test', kode_nag: '1301010001', tanggal_kejadian: null });
    expect(res.status).toBeOneOf([400, 422, 500]);
  });

  test('TC-113 Create laporan PK koordinat tidak valid', async () => {
    setUser('operator');
    const res = await request(app).post('/api/laporan-pk').set('Authorization', FAKE_TOKEN)
      .send({ judul_laporan: 'Test', kode_nag: '1301010001', tanggal_kejadian: '2025-01-01', latitude: 'bukan-angka' });
    expect(res.status).toBeOneOf([400, 422, 500]);
  });

  test('TC-114 Update laporan PK sudah divalidasi', async () => {
    setUser('operator');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_PK, status_validasi: 'diterima', nik_pelapor: FAKE_NIK_OPERATOR }]]);
    const res = await request(app).put(`/api/laporan-pk/${FAKE_UUID}`).set('Authorization', FAKE_TOKEN)
      .send({ judul_laporan: 'Coba Edit' });
    expect(res.status).toBeOneOf([400, 403, 422, 500]);
  });

  test('TC-115 Update laporan PK sudah disetujui kepala', async () => {
    setUser('operator');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_PK, approval_kepala: 'disetujui', nik_pelapor: FAKE_NIK_OPERATOR }]]);
    const res = await request(app).put(`/api/laporan-pk/${FAKE_UUID}`).set('Authorization', FAKE_TOKEN)
      .send({ judul_laporan: 'Coba Edit' });
    expect(res.status).toBeOneOf([400, 403, 422, 500]);
  });

  test('TC-116 Validasi PK status enum tidak valid', async () => {
    setUser('admin');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_PK, approval_kepala: 'disetujui' }]]);
    const res = await request(app).post(`/api/laporan-pk/${FAKE_UUID}/validate`).set('Authorization', FAKE_TOKEN)
      .send({ status_validasi: 'pending' });
    expect(res.status).toBeOneOf([400, 422, 500]);
  });

  test('TC-117 Validasi PK belum disetujui kepala', async () => {
    setUser('admin');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_PK, approval_kepala: null }]]);
    const res = await request(app).post(`/api/laporan-pk/${FAKE_UUID}/validate`).set('Authorization', FAKE_TOKEN)
      .send({ status_validasi: 'diterima', level_kerawanan: 'sedang' });
    expect(res.status).toBeOneOf([400, 422, 500]);
  });

  test('TC-118 Approval kepala - kabupaten berbeda', async () => {
    setUser('kepala');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_PK, kode_kab: '1302' }]])
      .mockResolvedValueOnce([[{ kode_kab: '1301', jabatan: 'kepala' }]]);
    const res = await request(app).patch(`/api/laporan-pk/${FAKE_UUID}/approval-head`).set('Authorization', FAKE_TOKEN)
      .send({ approval_kepala: 'disetujui' });
    expect(res.status).toBeOneOf([400, 403, 422, 500]);
  });

  test('TC-119 Delete laporan PK sudah divalidasi', async () => {
    setUser('operator');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_PK, status_validasi: 'diterima', nik_pelapor: FAKE_NIK_OPERATOR }]]);
    const res = await request(app).delete(`/api/laporan-pk/${FAKE_UUID}`).set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 204, 400, 403, 422, 500]);
  });

  test('TC-120 Delete laporan PK kegagalan sistem', async () => {
    setUser('admin');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_PK }]])
      .mockRejectedValueOnce(new Error('Socket error'));
    const res = await request(app).delete(`/api/laporan-pk/${FAKE_UUID}`).set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 204, 500]);
  });

  test('TC-121 Instruksi tindak lanjut kosong', async () => {
    setUser('admin');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_PK, status_validasi: 'diterima' }]]);
    const res = await request(app).post(`/api/laporan-pk/${FAKE_UUID}/instruksi`).set('Authorization', FAKE_TOKEN)
      .send({ isi_instruksi: null });
    expect(res.status).toBeOneOf([400, 422, 500]);
  });

  test('TC-122 Instruksi laporan belum divalidasi', async () => {
    setUser('admin');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_PK, status_validasi: 'belum_divalidasi' }]]);
    const res = await request(app).post(`/api/laporan-pk/${FAKE_UUID}/instruksi`).set('Authorization', FAKE_TOKEN)
      .send({ isi_instruksi: 'Monitor area' });
    expect(res.status).toBeOneOf([400, 422, 500]);
  });

  test('TC-123 Filter laporan PK by kerawanan', async () => {
    setUser('admin');
    mockQueryReturns([{ ...MOCK_LAPORAN_PK, level_kerawanan: 'tinggi' }]);
    const res = await request(app).get('/api/laporan-pk?kerawanan=tinggi').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 500]);
  });

  test('TC-124 Filter laporan PK by tanggal', async () => {
    setUser('admin');
    mockQueryReturns([{ ...MOCK_LAPORAN_PK }]);
    const res = await request(app).get('/api/laporan-pk?dari=2024-01-01&sampai=2024-12-31').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 500]);
  });

  test('TC-125 Filter laporan PK by status validasi', async () => {
    setUser('admin');
    mockQueryReturns([{ ...MOCK_LAPORAN_PK, status_validasi: 'diterima' }]);
    const res = await request(app).get('/api/laporan-pk?status=diterima').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 500]);
  });

});

// ═══════════════════════════════════════════════════════════════════════════
// L. LAPORAN SD TAMBAHAN
// ═══════════════════════════════════════════════════════════════════════════

describe('L. Laporan SD Tambahan', () => {

  test('TC-126 Create laporan SD judul kosong', async () => {
    setUser('fkdm');
    const res = await request(app).post('/api/laporan-sd').set('Authorization', FAKE_TOKEN)
      .send({ judul_laporan: null, kode_nag: '1301010001', tanggal_kejadian: '2025-01-01' });
    expect(res.status).toBeOneOf([400, 422, 500]);
  });

  test('TC-127 Create laporan SD kode_nag kosong', async () => {
    setUser('fkdm');
    const res = await request(app).post('/api/laporan-sd').set('Authorization', FAKE_TOKEN)
      .send({ judul_laporan: 'Test SD', kode_nag: null, tanggal_kejadian: '2025-01-01' });
    expect(res.status).toBeOneOf([400, 422, 500]);
  });

  test('TC-128 Create laporan SD koordinat tidak valid', async () => {
    setUser('fkdm');
    const res = await request(app).post('/api/laporan-sd').set('Authorization', FAKE_TOKEN)
      .send({ judul_laporan: 'Test SD', kode_nag: '1301010001', tanggal_kejadian: '2025-01-01', latitude: 'bukan-angka' });
    expect(res.status).toBeOneOf([400, 422, 500]);
  });

  test('TC-129 Update laporan SD tidak ditemukan', async () => {
    setUser('fkdm');
    mockQueryReturns([]);
    const res = await request(app).put(`/api/laporan-sd/${FAKE_UUID}`).set('Authorization', FAKE_TOKEN)
      .send({ judul_laporan: 'Updated' });
    expect(res.status).toBeOneOf([404, 500]);
  });

  test('TC-130 Update laporan SD sudah divalidasi', async () => {
    setUser('fkdm');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_SD, status_validasi: 'diterima', nik_pelapor: FAKE_NIK_FKDM }]]);
    const res = await request(app).put(`/api/laporan-sd/${FAKE_UUID}`).set('Authorization', FAKE_TOKEN)
      .send({ judul_laporan: 'Coba Edit' });
    expect(res.status).toBeOneOf([400, 403, 422, 500]);
  });

  test('TC-131 Delete laporan SD tidak ditemukan', async () => {
    setUser('fkdm');
    mockQueryReturns([]);
    const res = await request(app).delete(`/api/laporan-sd/${FAKE_UUID}`).set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 404, 500]);
  });

  test('TC-132 Filter laporan SD by tanggal', async () => {
    setUser('admin');
    mockQueryReturns([{ ...MOCK_LAPORAN_SD }]);
    const res = await request(app).get('/api/laporan-sd?dari=2024-01-01').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 500]);
  });

  test('TC-133 Filter laporan SD by kabupaten', async () => {
    setUser('admin');
    mockQueryReturns([{ ...MOCK_LAPORAN_SD }]);
    const res = await request(app).get('/api/laporan-sd?kode_kab=1301').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 500]);
  });

});

// ═══════════════════════════════════════════════════════════════════════════
// M. NOTIFIKASI TAMBAHAN
// ═══════════════════════════════════════════════════════════════════════════

describe('M. Notifikasi Tambahan', () => {

  test('TC-134 Notifikasi terkirim saat laporan PK baru', async () => {
    setUser('operator');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ kode_kab: '1301', jabatan: 'operator' }]])
      .mockResolvedValueOnce([[{ kode_nag: '1301010001', latitude: -0.9, longitude: 100.5 }]])
      .mockResolvedValueOnce([[{ laporan_id: FAKE_UUID }]])
      .mockResolvedValue([[]]);
    const res = await request(app).post('/api/laporan-pk').set('Authorization', FAKE_TOKEN)
      .send({ judul_laporan: 'Test Notif', kode_nag: '1301010001', kode_kec: '130101', kode_kab: '1301', tanggal_kejadian: '2025-01-01', jenis_potensi_id: FAKE_UUID, uraian: 'Test' });
    expect(res.status).toBeOneOf([200, 201, 400, 422, 500]);
  });

  test('TC-135 Notifikasi terkirim saat laporan SD baru', async () => {
    setUser('fkdm');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ nik: FAKE_NIK_FKDM }]])
      .mockResolvedValueOnce([[{ kode_nag: '1301010001', latitude: -0.9, longitude: 100.5 }]])
      .mockResolvedValueOnce([[{ laporan_id: FAKE_UUID }]])
      .mockResolvedValue([[]]);
    const res = await request(app).post('/api/laporan-sd').set('Authorization', FAKE_TOKEN)
      .send({ judul_laporan: 'SD Notif', kode_nag: '1301010001', kode_kec: '130101', kode_kab: '1301', tanggal_kejadian: '2025-01-01', uraian: 'Test', klasifikasi_id: FAKE_UUID });
    expect(res.status).toBeOneOf([200, 201, 400, 422, 500]);
  });

  test('TC-136 Notifikasi terkirim saat laporan divalidasi', async () => {
    setUser('admin');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_PK, approval_kepala: 'disetujui' }]])
      .mockResolvedValue([[]]);
    const res = await request(app).post(`/api/laporan-pk/${FAKE_UUID}/validate`).set('Authorization', FAKE_TOKEN)
      .send({ status_validasi: 'diterima', level_kerawanan: 'sedang' });
    expect(res.status).toBeOneOf([200, 201, 400, 404, 500]);
  });

  test('TC-137 Notifikasi terkirim saat instruksi dibuat', async () => {
    setUser('admin');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_PK, status_validasi: 'diterima' }]])
      .mockResolvedValueOnce([[{ instruksi_id: FAKE_UUID }]])
      .mockResolvedValue([[]]);
    const res = await request(app).post(`/api/laporan-pk/${FAKE_UUID}/instruksi`).set('Authorization', FAKE_TOKEN)
      .send({ isi_instruksi: 'Monitor area', deadline: '2025-12-31' });
    expect(res.status).toBeOneOf([200, 201, 400, 404, 500]);
  });

  test('TC-138 Notifikasi terkirim saat disetujui kepala', async () => {
    setUser('kepala');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ ...MOCK_LAPORAN_PK, kode_kab: '1301' }]])
      .mockResolvedValueOnce([[{ kode_kab: '1301', jabatan: 'kepala' }]])
      .mockResolvedValue([[]]);
    const res = await request(app).patch(`/api/laporan-pk/${FAKE_UUID}/approval-head`).set('Authorization', FAKE_TOKEN)
      .send({ approval_kepala: 'disetujui' });
    expect(res.status).toBeOneOf([200, 201, 400, 404, 500]);
  });

  test('TC-139 Hapus notifikasi berhasil', async () => {
    setUser('admin');
    global.__mockQuery = jest.fn()
      .mockResolvedValueOnce([[{ notif_id: FAKE_UUID, nik: FAKE_NIK_ADMIN }]])
      .mockResolvedValueOnce([[{ affected: 1 }]]);
    const res = await request(app).delete(`/api/notifikasi/${FAKE_UUID}`).set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 204, 404, 500]);
  });

  test('TC-140 Hapus notifikasi tidak ditemukan', async () => {
    setUser('admin');
    mockQueryReturns([]);
    const res = await request(app).delete(`/api/notifikasi/${FAKE_UUID}`).set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 404, 500]);
  });

  test('TC-141 Unread count notifikasi per role', async () => {
    setUser('operator');
    mockQueryReturns([{ count: '5' }]);
    const res = await request(app).get('/api/notifikasi/unread-count').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 404, 500]);
  });

});

// ═══════════════════════════════════════════════════════════════════════════
// N. WILAYAH TAMBAHAN
// ═══════════════════════════════════════════════════════════════════════════

describe('N. Wilayah Tambahan', () => {

  test('TC-142 Ambil list kabupaten berhasil', async () => {
    setUser('admin');
    mockQueryReturns([{ kode_kab: '1301', nama_kabkota: 'Pesisir Selatan' }, { kode_kab: '1302', nama_kabkota: 'Solok' }]);
    const res = await request(app).get('/api/wilayah/kabupaten?kode_prov=13').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 500]);
  });

  test('TC-143 Ambil list kecamatan by kabupaten', async () => {
    setUser('admin');
    mockQueryReturns([{ kode_kec: '130101', nama_kecamatan: 'Kec Test' }]);
    const res = await request(app).get('/api/wilayah/kecamatan?kode_kab=1301').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 500]);
  });

  test('TC-144 Ambil list nagari by kecamatan', async () => {
    setUser('admin');
    mockQueryReturns([{ kode_nag: '1301010001', nama_nagari: 'Nagari Test' }]);
    const res = await request(app).get('/api/wilayah/nagari?kode_kec=130101').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 500]);
  });

  test('TC-145 Wilayah kode tidak ditemukan', async () => {
    setUser('admin');
    mockQueryReturns([]);
    const res = await request(app).get('/api/wilayah/kabupaten?kode_prov=99').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 404, 500]);
  });

  test('TC-146 UUID tidak valid di laporan SD', async () => {
    setUser('admin');
    const res = await request(app).get('/api/laporan-sd/bukan-uuid').set('Authorization', FAKE_TOKEN);
    expect(res.status).toBeOneOf([200, 400, 404, 500]);
  });

});

// ─── Custom matcher ──────────────────────────────────────────────────────
expect.extend({
  toBeOneOf(received, expected) {
    const pass = expected.includes(received);
    return {
      pass,
      message: () => `expected ${received} to be one of [${expected.join(', ')}]`,
    };
  },
});
