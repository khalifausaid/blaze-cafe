import type { Server as HttpServer } from 'node:http';
import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';

type Owner = (orderId: string) => Promise<string | undefined>;
let publish: ((id: string, kind: string) => Promise<void>) | undefined;

export function orderChanged(id: string, kind: 'status' | 'location' = 'status') {
  void publish?.(id, kind).catch(() => console.warn('Order event unavailable.'));
}

export function attachOrderEvents(server: HttpServer, secret: string, owner: Owner) {
  const io = new Server(server, {
    path: '/api/socket.io',
    cors: { origin: 'http://localhost:5173' },
    maxHttpBufferSize: 16384,
  });
  io.use((socket, next) => {
    try {
      const claims = jwt.verify(socket.handshake.auth.token, secret, { algorithms: ['HS256'] });
      if (typeof claims !== 'string' && claims.role === 'CUSTOMER' &&
          typeof claims.userId === 'string' && claims.userId && claims.exp) {
        socket.data.customer = claims.userId;
        socket.data.expires = claims.exp * 1000;
        return next();
      }
    } catch {
      // Invalid or expired session.
    }
    next(new Error('Customer sign-in required.'));
  });
  io.on('connection', socket => {
    void socket.join('customer:' + socket.data.customer);
    const timer = setTimeout(() => socket.disconnect(true), socket.data.expires - Date.now());
    timer.unref();
    socket.once('disconnect', () => clearTimeout(timer));
  });
  publish = async (orderId, kind) => {
    if (!io.engine.clientsCount) return;
    const customer = await owner(orderId);
    if (customer) io.to('customer:' + customer).emit('order:changed', { orderId, kind });
  };
  return io;
}
