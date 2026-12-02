import mysql from 'mysql2/promise';
import fs from 'fs';
import path from 'path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { CUPS_ODONTOLOGIA } from './data/cups.js';
import { CIE10 } from './data/cie10.js';
import { ESPECIALIDADES } from './catalogs.js';
import { syncCupsFromExcel, seedMedicamentos } from './importCatalogs.js';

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
  ['factura_consecutivo', '1'],
  ['agenda_duracion_valoracion', '30'],
  ['agenda_duracion_control', '20'],
  ['agenda_duracion_procedimiento', '60'],
  ['agenda_duracion_urgencia', '45'],
  ['agenda_duracion_cirugia', '90']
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
  await applyMigrations();
}

async function columnExists(table, column) {
  const rows = await query(
    `SELECT COUNT(*) AS c
     FROM information_schema.columns
     WHERE table_schema = ? AND table_name = ? AND column_name = ?`,
    [MYSQL_DATABASE, table, column]
  );
  return Number(rows[0]?.c || 0) > 0;
}

async function applyMigrations() {
  const adds = [
    ['citas', 'fecha_recordatorio', 'fecha_recordatorio DATE NULL'],
    ['citas', 'recordatorio_enviado', 'recordatorio_enviado TINYINT(1) NOT NULL DEFAULT 0'],
    ['historias_clinicas', 'anamnesis', 'anamnesis LONGTEXT NULL'],
    ['historias_clinicas', 'diagnostico', 'diagnostico TEXT NULL'],
    ['historias_clinicas', 'diagnostico_cie', 'diagnostico_cie VARCHAR(16) NULL'],
    ['historias_clinicas', 'numero_autorizacion', 'numero_autorizacion VARCHAR(64) NULL'],
    ['historias_clinicas', 'estado', "estado VARCHAR(16) NOT NULL DEFAULT 'abierta'"],
    ['historias_clinicas', 'fecha_cierre', 'fecha_cierre DATETIME NULL'],
    ['historias_clinicas', 'cerrada_por', 'cerrada_por INT NULL'],
    ['historias_clinicas', 'firma_paciente_hc', 'firma_paciente_hc LONGTEXT NULL'],
    ['historias_clinicas', 'firma_paciente_token', 'firma_paciente_token VARCHAR(64) NULL'],
    ['historias_clinicas', 'firma_paciente_fecha', 'firma_paciente_fecha DATETIME NULL'],
    ['consentimientos', 'especialidad', 'especialidad VARCHAR(120) NULL'],
    ['medicamentos', 'posologia_sugerida', 'posologia_sugerida VARCHAR(255) NULL'],
    ['medicamentos', 'cantidad_sugerida', 'cantidad_sugerida INT NULL'],
    ['ordenes_laboratorio', 'lectura', 'lectura LONGTEXT NULL'],
    ['ordenes_laboratorio', 'impresion_diagnostica', 'impresion_diagnostica LONGTEXT NULL'],
    ['agenda_slots', 'hora_fin', 'hora_fin CHAR(5) NULL'],
    ['agenda_slots', 'tipo_atencion', "tipo_atencion VARCHAR(32) NOT NULL DEFAULT 'consulta'"],
    ['agenda_slots', 'duracion_min', 'duracion_min INT NOT NULL DEFAULT 30'],
    ['citas', 'tipo_atencion', 'tipo_atencion VARCHAR(32) NULL'],
    ['citas', 'duracion_min', 'duracion_min INT NULL'],
    ['sesion_procedimientos', 'numero_autorizacion', 'numero_autorizacion VARCHAR(64) NULL'],
    ['rips_exportaciones', 'estado', "estado VARCHAR(16) NOT NULL DEFAULT 'generado'"],
    ['especialidades', 'codigo', 'codigo VARCHAR(16) NULL']
  ];
  for (const [table, column, ddl] of adds) {
    if (!(await columnExists(table, column))) {
      await exec(`ALTER TABLE \`${table}\` ADD COLUMN ${ddl}`);
    }
  }

  const tables = await listTables();
  if (!tables.includes('contrareferencias')) {
    await exec(`
      CREATE TABLE contrareferencias (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        historia_id INT NOT NULL,
        referencia_id INT NULL,
        fecha DATE NOT NULL,
        especialidad_origen VARCHAR(120) NOT NULL,
        resumen_atencion TEXT NOT NULL,
        diagnostico TEXT NULL,
        diagnostico_cie VARCHAR(16) NULL,
        tratamiento_realizado TEXT NULL,
        recomendaciones TEXT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_contra_historia FOREIGN KEY (historia_id) REFERENCES historias_clinicas(id) ON DELETE CASCADE,
        CONSTRAINT fk_contra_referencia FOREIGN KEY (referencia_id) REFERENCES remisiones(id) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  }

  if (!tables.includes('medicamentos')) {
    await exec(`
      CREATE TABLE medicamentos (
        codigo VARCHAR(32) NOT NULL PRIMARY KEY,
        nombre VARCHAR(255) NOT NULL,
        presentacion VARCHAR(160) NOT NULL,
        posologia_sugerida VARCHAR(255) NULL,
        cantidad_sugerida INT NULL,
        activo TINYINT(1) NOT NULL DEFAULT 1,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  }

  await seedEspecialidades();
  await ensureCheckTipoOdontograma();
  await ensureCitaEstados();
}

async function seedEspecialidades() {
  const tables = new Set((await listTables()).map((t) => String(t).toLowerCase()));
  if (!tables.has('especialidades')) {
    await exec(`
      CREATE TABLE especialidades (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        nombre VARCHAR(120) NOT NULL,
        codigo VARCHAR(16) NULL,
        activo TINYINT(1) NOT NULL DEFAULT 1,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_especialidades_nombre (nombre)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  }
  const ins = statement('INSERT IGNORE INTO especialidades (nombre, activo) VALUES (?, 1)');
  for (const nombre of ESPECIALIDADES) {
    await ins.run(nombre);
  }
  const copias = [
    ['especialistas', 'especialidad'],
    ['remisiones', 'especialidad_destino'],
    ['contrareferencias', 'especialidad_origen'],
    ['consentimientos', 'especialidad']
  ];
  const actuales = new Set((await listTables()).map((t) => String(t).toLowerCase()));
  for (const [table, column] of copias) {
    if (!actuales.has(table)) continue;
    await exec(
      `INSERT IGNORE INTO especialidades (nombre)
       SELECT DISTINCT TRIM(\`${column}\`) FROM \`${table}\`
       WHERE \`${column}\` IS NOT NULL AND TRIM(\`${column}\`) <> ''`
    );
  }
}

async function ensureCheckTipoOdontograma() {
  const rows = await query(
    `SELECT CHECK_CLAUSE AS clause
     FROM information_schema.CHECK_CONSTRAINTS
     WHERE CONSTRAINT_SCHEMA = ? AND CONSTRAINT_NAME = 'chk_tipo_odontograma'`,
    [MYSQL_DATABASE]
  );
  const clause = String(rows[0]?.clause || rows[0]?.CHECK_CLAUSE || '');
  if (clause.includes('adolescente')) return;
  if (rows.length) {
    await exec('ALTER TABLE historias_clinicas DROP CHECK chk_tipo_odontograma');
  }
  await exec(
    `ALTER TABLE historias_clinicas
     ADD CONSTRAINT chk_tipo_odontograma
     CHECK (tipo_odontograma IN ('adulto','nino','adolescente'))`
  );
}

async function ensureCitaEstados() {
  await exec(`UPDATE citas SET estado = 'completada' WHERE estado = 'cumplida'`);
  const rows = await query(
    `SELECT CHECK_CLAUSE AS clause
     FROM information_schema.CHECK_CONSTRAINTS
     WHERE CONSTRAINT_SCHEMA = ? AND CONSTRAINT_NAME = 'chk_cita_estado'`,
    [MYSQL_DATABASE]
  );
  const clause = String(rows[0]?.clause || rows[0]?.CHECK_CLAUSE || '');
  if (clause.includes('sala_espera') && clause.includes('reprogramada') && clause.includes('en_consultorio')) {
    return;
  }
  if (rows.length) {
    await exec('ALTER TABLE citas DROP CHECK chk_cita_estado');
  }
  await exec(
    `ALTER TABLE citas
     ADD CONSTRAINT chk_cita_estado
     CHECK (estado IN (
       'programada','confirmada','sala_espera','en_consultorio',
       'completada','cancelada','reprogramada','no_asistio'
     ))`
  );
}

async function seedDefaults() {
  const upsertCfg = statement(
    'INSERT IGNORE INTO configuracion (clave, valor) VALUES (?, ?)'
  );
  for (const [k, v] of CONFIG_DEFAULTS) {
    await upsertCfg.run(k, v);
  }

  const dbApi = { prepare: statement };
  await syncCupsFromExcel(dbApi, { fallback: true });
  await seedMedicamentos(dbApi);

  const tablasCie = [
    'historias_clinicas',
    'odontograma_dientes',
    'ordenes_laboratorio',
    'incapacidades',
    'remisiones',
    'contrareferencias'
  ];
  for (const tabla of tablasCie) {
    await statement(
      `UPDATE ${tabla} SET diagnostico_cie = REPLACE(diagnostico_cie, '.', '') WHERE diagnostico_cie LIKE '%.%'`
    ).run();
  }
  await statement(`DELETE FROM cie10 WHERE codigo LIKE '%.%'`).run();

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
