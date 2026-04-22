# Backend SITIMDU - Dokumentasi Singkat

## Entry Point
- Gunakan `server.js` sebagai satu-satunya entry point server.
- File `app.js` dianggap deprecated dan tidak dipakai lagi.

## Konfigurasi Environment
- FRONTEND_URL: URL frontend (dev: http://localhost:3000, prod: https://domain-anda)
- JWT_SECRET: rahasia JWT
- NODE_ENV: development | production
- PORT: default 5001

## Keamanan
- CORS ketat ke FRONTEND_URL + credentials
- Cookie auth:
  - Production: Secure; SameSite=None; HttpOnly
  - Non-prod: SameSite=Lax
- Helmet diaktifkan
- Rate Limit:
  - Global: 100 req/15 menit/IP
  - Auth: login 5/min; forgot-password 3/min

## Endpoint Autentikasi
- POST /api/auth/login
  - body: { email, password }
  - response: { token, user }
  - Set-Cookie: token=...

- GET /api/auth/me (Auth)
  - header: Authorization: Bearer <token>
  - response: { user }

- POST /api/auth/forgot-password
  - body: { email }
  - response: pesan status

- POST /api/auth/reset-password
  - body: { token, password }
  - response: pesan status

- POST /api/auth/logout
  - action: clear cookie `token`
  - response: { success: true, message: 'Logged out' }

## Contoh cURL Logout
```
curl -X POST \
  -H "Content-Type: application/json" \
  --cookie "token=YOUR_JWT" \
  http://localhost:5001/api/auth/logout
```

## Menjalankan Server
- Dev: `npm run dev` (menjalankan `server.js`)
- Prod: `NODE_ENV=production npm start`
