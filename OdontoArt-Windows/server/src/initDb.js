/**
 * Inicializa la base de datos OdontoArt en MySQL.
 * Uso:
 *   node src/initDb.js          → crea/actualiza tablas (conserva datos)
 *   node src/initDb.js --fresh  → borra la base y crea una nueva + seed de catálogos
 */
import {
  connect,
  listTables,
  tableCount,
  mysqlConfig
} from './db.js';
import db from './db.js';

const fresh = process.argv.includes('--fresh');

await connect({ fresh });

const tables = await listTables();
console.log(`MySQL ${mysqlConfig.user}@${mysqlConfig.host}:${mysqlConfig.port}/${mysqlConfig.database}`);
console.log(`Tablas (${tables.length}):`);
for (const t of tables) {
  const n = await tableCount(t);
  console.log(`  - ${t} (${n} filas)`);
}
const cups = await db.prepare('SELECT COUNT(*) AS c FROM cups_tarifas').get();
console.log(`Tarifas CUPS: ${cups.c}`);
console.log('Esquema MySQL aplicado correctamente.');
process.exit(0);
