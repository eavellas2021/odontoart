import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import db from './db.js';

const JWT_SECRET = process.env.ODONTO_JWT_SECRET || 'odontoart-local-secret-change-me';
const TOKEN_HOURS = 12;

export function hashPassword(password) {
  return bcrypt.hashSync(String(password), 10);
}

export function verifyPassword(password, hash) {
  return bcrypt.compareSync(String(password), hash);
}

export function signToken(user) {
  return jwt.sign(
    { id: user.id, usuario: user.usuario, rol: user.rol, nombres: user.nombres },
    JWT_SECRET,
    { expiresIn: `${TOKEN_HOURS}h` }
  );
}

export function authRequired(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'No autenticado' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Sesión inválida o expirada' });
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.rol)) {
      return res.status(403).json({ error: 'No autorizado para esta acción' });
    }
    next();
  };
}

export async function ensureDefaultUsers() {
  const count = (await db.prepare('SELECT COUNT(*) AS c FROM usuarios').get()).c;
  if (count > 0) return;
  const ins = db.prepare(
    `INSERT INTO usuarios (usuario, password_hash, nombres, apellidos, rol, activo)
     VALUES (?,?,?,?,?,1)`
  );
  await ins.run('admin', hashPassword('admin123'), 'Administrador', 'Sistema', 'admin');
  await ins.run('odontologo', hashPassword('odonto123'), 'Ana María', 'Restrepo', 'odontologo');
  console.log('Usuarios por defecto: admin/admin123 · odontologo/odonto123');
}
