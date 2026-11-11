import mysql from 'mysql2/promise';
import fs from 'fs';
import path from 'path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { CUPS_ODONTOLOGIA } from './data/cups.js';
import { CIE10 } from './data/cie10.js';
import { ESPECIALIDADES } from './catalogs.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '../.env') });
dotenv.config({ path: path.join(__dirname, '../../.env') });

const MYSQL_HOST = process.env.MYSQL_HOST || 'localhost';
const MYSQL_PORT = Number(process.env.MYSQL_PORT || 3306);
const MYSQL_USER = process.env.MYSQL_USER || 'root';
const MYSQL_PASSWORD = process.env.MYSQL_PASSWORD || '';
const MYSQL_DATABASE = process.env.MYSQL_DATABASE || 'odonto_art';

const schemaPath = path.join(__dirname, 'schema.sql');
const txStore = new AsyncLocalStorage();

const CONSENT_TEMPLATE = `CONSENTIMIENTO INFORMADO PARA ATENCIÓN ODONTOLÓGICA

Yo, el(la) paciente identificado(a) en este documento (o su representante legal), declaro que he sido informado(a) de manera clara y comprensible sobre:

1. El diagnóstico y el procedimiento odontológico propuesto.
2. Los beneficios esperados, riesgos, complicaciones posibles y alternativas de tratamiento.
3. Que puedo hacer preguntas y resolver dudas antes de autorizar el procedimiento.
4. Que puedo revocar este consentimiento en cualquier momento antes de la intervención.

Autorizo al profesional tratante y al personal de la IPS a realizar el procedimiento indicado, conforme a la lex artis y a las normas vigentes en Colombia.

Declaro que firmo este documento de forma libre, consciente y voluntaria.`;

const CONFIG_DEFAULTS = [
  ['foto_obligatoria', 'false'],
  ['prestador_nit', '900000000'],
  ['prestador_nombre', 'IPS OdontoArt'],
  ['prestador_codigo', ''],
  ['prestador_direccion', ''],
  ['prestador_telefono', ''],
  ['prestador_logo', ''],
  ['rips_version', 'Res.948/2026'],
  ['factura_prefijo', 'FEV'],
  ['factura_consecutivo', '1']
];

export const mysqlConfig = {
  host: MYSQL_HOST,
  port: MYSQL_PORT,
  user: MYSQL_USER,
  password: MYSQL_PASSWORD,
  database: MYSQL_DATABASE
};

let pool;

function convertSql(sql) {
  return String(sql)
    .replace(/datetime\('now',\s*'localtime'\)/gi, 'NOW()')
    .replace(/INSERT OR IGNORE/gi, 'INSERT IGNORE')
    .replace(/ON CONFLICT\s*\([^)]+\)\s*DO UPDATE SET/gi, 'ON DUPLICATE KEY UPDATE')
    .replace(/\bexcluded\.(\w+)/gi, 'VALUES($1)')
    .replace(/(\w+)\.nombres \|\| ' ' \|\| \1\.apellidos/g, "CONCAT($1.nombres, ' ', $1.apellidos)");
}

function normalizeParams(params) {
  return params.map((p) => (p === undefined ? null : p));
}

function execTarget() {
  return txStore.getStore() || pool;
}

async function query(sql, params = []) {
  if (!pool) await connect();
  const target = execTarget();
  const converted = convertSql(sql);
  const [rows] = await target.execute(converted, normalizeParams(params));
  return rows;
}

function statement(sql) {
  return {
    get: async (...params) => {
      const rows = await query(sql, params);
      return Array.isArray(rows) ? rows[0] : undefined;
    },
    all: async (...params) => {
      const rows = await query(sql, params);
      return Array.isArray(rows) ? rows : [];
    },
    run: async (...params) => {
      const result = await query(sql, params);
      return {
        lastInsertRowid: Number(result.insertId || 0),
        changes: Number(result.affectedRows || 0)
      };
    }
  };
}

function transaction(fn) {
  return async (...args) => {
    if (!pool) await connect();
    const conn = await pool.getConnection();
    await conn.beginTransaction();
    try {
      const result = await txStore.run(conn, () => fn(...args));
      await conn.commit();
      return result;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  };
}

export function isUniqueError(err) {
  const msg = String(err?.message || '');
  return err?.code === 'ER_DUP_ENTRY' || /unique|duplicate/i.test(msg);
}

export async function exec(sql) {
  if (!pool) await connect();
  const target = execTarget();
  await target.query(convertSql(sql));
}

export async function listTables() {
  if (!pool) await connect();
  const rows = await query(
    `SELECT table_name AS name
     FROM information_schema.tables
     WHERE table_schema = ?
     ORDER BY table_name`,
    [MYSQL_DATABASE]
  );
  return rows.map((r) => r.name || r.NAME || r.table_name || r.TABLE_NAME);
}

export async function tableCount(name) {
  const row = await statement(`SELECT COUNT(*) AS c FROM \`${name}\``).get();
  return row?.c ?? 0;
}

async function ensureDatabase() {
  const conn = await mysql.createConnection({
    host: MYSQL_HOST,
    port: MYSQL_PORT,
    user: MYSQL_USER,
    password: MYSQL_PASSWORD,
    multipleStatements: true
  });
  try {
    await conn.query(
      `CREATE DATABASE IF NOT EXISTS \`${MYSQL_DATABASE}\`
       CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
  } finally {
    await conn.end();
  }
}

async function applySchema() {
  const schema = fs.readFileSync(schemaPath, 'utf8');
  const conn = await pool.getConnection();
  try {
    await conn.query(schema);
  } finally {
    conn.release();
  }
}

async function seedDefaults() {
  const upsertCfg = statement(
    'INSERT IGNORE INTO configuracion (clave, valor) VALUES (?, ?)'
  );
  for (const [k, v] of CONFIG_DEFAULTS) {
    await upsertCfg.run(k, v);
  }

  const upsertCups = statement(
    `INSERT INTO cups_tarifas (codigo, nombre, tipo, valor, activo)
     VALUES (?, ?, ?, ?, 1)
     ON DUPLICATE KEY UPDATE
       nombre = VALUES(nombre),
       tipo = VALUES(tipo)`
  );
  for (const c of CUPS_ODONTOLOGIA) {
    await upsertCups.run(c.codigo, c.nombre, c.tipo, c.valor);
  }

  const columnas = await statement(
    `SELECT COLUMN_NAME AS nombre
     FROM information_schema.columns
     WHERE table_schema = DATABASE() AND table_name = 'historias_clinicas'`
  ).all();
  const tiene = new Set(columnas.map((c) => String(c.nombre || c.COLUMN_NAME || '').toLowerCase()));
  if (!tiene.has('diagnostico')) {
    await statement('ALTER TABLE historias_clinicas ADD COLUMN diagnostico TEXT NULL').run();
  }
  if (!tiene.has('diagnostico_cie')) {
    await statement('ALTER TABLE historias_clinicas ADD COLUMN diagnostico_cie VARCHAR(16) NULL').run();
  }
  if (!tiene.has('numero_autorizacion')) {
    await statement('ALTER TABLE historias_clinicas ADD COLUMN numero_autorizacion VARCHAR(64) NULL').run();
  }

  const insCie = statement('INSERT IGNORE INTO cie10 (codigo, nombre, activo) VALUES (?, ?, 1)');
  for (const [codigo, nombre] of CIE10) {
    await insCie.run(codigo, nombre);
  }

  const consentTpl = await statement(
    'SELECT valor FROM configuracion WHERE clave = ?'
  ).get('consentimiento_plantilla');
  if (!consentTpl) {
    await statement('INSERT INTO configuracion (clave, valor) VALUES (?, ?)').run(
      'consentimiento_plantilla',
      CONSENT_TEMPLATE
    );
  }

  await seedEspecialidades();
}

async function seedEspecialidades() {
  await exec(`
    CREATE TABLE IF NOT EXISTS especialidades (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      nombre VARCHAR(120) NOT NULL,
      activo TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_especialidades_nombre (nombre)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  const ins = statement('INSERT IGNORE INTO especialidades (nombre, activo) VALUES (?, 1)');
  for (const nombre of ESPECIALIDADES) {
    await ins.run(nombre);
  }
  const tablas = await statement(
    `SELECT table_name AS nombre
     FROM information_schema.tables
     WHERE table_schema = DATABASE()`
  ).all();
  const actuales = new Set(tablas.map((t) => String(t.nombre || t.TABLE_NAME || '').toLowerCase()));
  const copias = [
    ['especialistas', 'especialidad'],
    ['remisiones', 'especialidad_destino'],
    ['contrareferencias', 'especialidad_origen'],
    ['consentimientos', 'especialidad']
  ];
  for (const [table, column] of copias) {
    if (!actuales.has(table)) continue;
    await exec(
      `INSERT IGNORE INTO especialidades (nombre)
       SELECT DISTINCT TRIM(\`${column}\`) FROM \`${table}\`
       WHERE \`${column}\` IS NOT NULL AND TRIM(\`${column}\`) <> ''`
    );
  }
}

export async function dropDatabase() {
  const conn = await mysql.createConnection({
    host: MYSQL_HOST,
    port: MYSQL_PORT,
    user: MYSQL_USER,
    password: MYSQL_PASSWORD
  });
  try {
    await conn.query(`DROP DATABASE IF EXISTS \`${MYSQL_DATABASE}\``);
    console.log(`Base MySQL \`${MYSQL_DATABASE}\` eliminada.`);
  } finally {
    await conn.end();
  }
}

let connectPromise;

async function bootstrap() {
  await ensureDatabase();
  pool = mysql.createPool({
    host: MYSQL_HOST,
    port: MYSQL_PORT,
    user: MYSQL_USER,
    password: MYSQL_PASSWORD,
    database: MYSQL_DATABASE,
    waitForConnections: true,
    connectionLimit: 10,
    namedPlaceholders: false,
    dateStrings: true,
    timezone: 'local',
    charset: 'utf8mb4',
    multipleStatements: true
  });
  await applySchema();
  await seedDefaults();
}

export async function connect({ fresh = false } = {}) {
  if (fresh) {
    if (pool) {
      await pool.end();
      pool = null;
    }
    connectPromise = null;
    await dropDatabase();
  }
  if (!connectPromise) {
    connectPromise = bootstrap().catch((err) => {
      connectPromise = null;
      console.error('No se pudo conectar a MySQL.');
      console.error(
        `Revise MYSQL_HOST=${MYSQL_HOST} MYSQL_PORT=${MYSQL_PORT} MYSQL_USER=${MYSQL_USER} MYSQL_DATABASE=${MYSQL_DATABASE}`
      );
      throw err;
    });
  }
  return connectPromise;
}

export const ready = {
  then: (resolve, reject) => connect().then(resolve, reject)
};

const db = {
  prepare: statement,
  transaction,
  exec,
  ready: connect
};

export default db;
