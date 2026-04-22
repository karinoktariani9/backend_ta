const { Server } = require('socket.io');
let io = null;

function initSocket(httpServer) {
  io = new Server(httpServer, {
    transports: ['websocket', 'polling'],
    cors: {
      origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        try {
          const isDev = (process.env.NODE_ENV || 'development') !== 'production';
          if (isDev && /^(http:\/\/|https:\/\/)(localhost|127\.0\.0\.1|192\.168\.[0-9]{1,3}\.[0-9]{1,3})(:\d+)?$/.test(origin)) {
            return cb(null, true);
          }
          const allowed = (process.env.FRONTEND_URL || '').split(',').map(s => s.trim()).filter(Boolean);
          if (allowed.includes(origin)) return cb(null, true);
        } catch {}
        cb(new Error('Not allowed by CORS: ' + origin));
      },
      credentials: true
    }
  });

  io.on('connection', (socket) => {
    socket.on('register', (data) => {
      try {
        const userId = data && (data.userId || data.user_id);
        const role = data && data.role;
        console.log('[Socket] register:', userId, role);
        if (userId) socket.join(`user:${userId}`);
        if (role)   socket.join(`role:${String(role).toLowerCase()}`);
        socket.emit('registered', { userId, role });
      } catch {}
    });
    console.log('[Socket] new connection:', socket.id);
  });

  return io;
}

function getIO() { return io; }

function emitToUser(userId, event, payload) {
  if (!io || !userId) return;
  io.to(`user:${userId}`).emit(event, payload);
}

function emitToRole(role, event, payload) {
  if (!io || !role) return;
  io.to(`role:${String(role).toLowerCase()}`).emit(event, payload);
}

// Broadcast ke semua client yang terhubung
function emitToAll(event, payload) {
  if (!io) return;
  io.emit(event, payload);
}

module.exports = { initSocket, getIO, emitToUser, emitToRole, emitToAll };