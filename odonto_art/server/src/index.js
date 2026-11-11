import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { connect } from './db.js';
import db from './db.js';
import routes from './routes.js';
import { ensureDefaultUsers } from './auth.js';
import { CUPS_ODONTOLOGIA } from './data/cups.js';
import { lanHttpBases } from './lan.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '15mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, app: 'OdontoArt', version: '1.2.0', db: 'mysql' });
});

app.use('/api', routes);

const clientDist = path.join(__dirname, '../../client/dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: err.message || 'Error interno' });
});

async function start() {
  await connect();
  await ensureDefaultUsers();
  const cupsCount = (await db.prepare('SELECT COUNT(*) AS c FROM cups_tarifas').get()).c;
  if (cupsCount === 0) {
    const ins = db.prepare(
      'INSERT INTO cups_tarifas (codigo, nombre, tipo, valor, activo) VALUES (?,?,?,?,1)'
    );
    const tx = db.transaction(async () => {
      for (const c of CUPS_ODONTOLOGIA) await ins.run(c.codigo, c.nombre, c.tipo, c.valor);
    });
    await tx();
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OdontoArt API en http://localhost:${PORT} (MySQL)`);
    const lans = lanHttpBases(PORT);
    if (lans.length) {
      console.log('Firma Wi‑Fi (celular/tablet):');
      for (const u of lans) console.log(`  ${u}/firmar/<token>`);
    }
  });
}

start().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
