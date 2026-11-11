import { connect } from './db.js';
import db from './db.js';
import { ensureDefaultUsers } from './auth.js';
import { CUPS_ODONTOLOGIA } from './data/cups.js';

await connect();
await ensureDefaultUsers();

const countEsp = (await db.prepare('SELECT COUNT(*) AS c FROM especialistas').get()).c;
if (countEsp === 0) {
  const ins = db.prepare(
    'INSERT INTO especialistas (nombres, apellidos, especialidad, registro_medico) VALUES (?,?,?,?)'
  );
  await ins.run('Ana María', 'Restrepo', 'Odontología general', 'RO-1001');
  await ins.run('Carlos', 'Mejía', 'Endodoncia', 'RO-1002');
  await ins.run('Laura', 'Gómez', 'Odontopediatría', 'RO-1003');
  console.log('Especialistas de ejemplo creados');
} else {
  console.log('Base de datos ya tiene especialistas');
}

const countCups = (await db.prepare('SELECT COUNT(*) AS c FROM cups_tarifas').get()).c;
if (countCups === 0) {
  const ins = db.prepare(
    'INSERT INTO cups_tarifas (codigo, nombre, tipo, valor, activo) VALUES (?,?,?,?,1)'
  );
  const tx = db.transaction(async () => {
    for (const c of CUPS_ODONTOLOGIA) await ins.run(c.codigo, c.nombre, c.tipo, c.valor);
  });
  await tx();
  console.log(`${CUPS_ODONTOLOGIA.length} tarifas CUPS cargadas`);
} else {
  console.log('Tarifas CUPS ya existentes');
}

console.log('Seed OK');
process.exit(0);
