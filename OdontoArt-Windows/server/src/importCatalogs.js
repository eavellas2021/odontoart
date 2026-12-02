import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import XLSX from 'xlsx';
import { CUPS_ODONTOLOGIA } from './data/cups.js';
import { MEDICAMENTOS_CATALOGO } from './data/medicamentos.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '../data');
const CUPS_XLSX = path.join(DATA_DIR, 'cups_servicios.xlsx');

function inferCupsTipo(codigo) {
  const c = String(codigo);
  if (c.startsWith('8907') || c.startsWith('8902')) return 'consulta';
  if (c.startsWith('236')) return 'imagen';
  return 'procedimiento';
}

function normalizeCodigo(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  return s.replace(/\s/g, '');
}

function normalizeNombre(raw) {
  return String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ');
}

/** Lee filas del Excel CUPS: columnas COD CUPS + DESCRIPCION */
export function readCupsFromExcel(filePath = CUPS_XLSX) {
  if (!fs.existsSync(filePath)) return [];
  const wb = XLSX.readFile(filePath);
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
  const out = [];
  for (const row of rows) {
    const keys = Object.keys(row);
    const codKey =
      keys.find((k) => /cod.*cups|cups|codigo/i.test(k)) || keys[0];
    const descKey =
      keys.find((k) => /desc|nombre|servicio/i.test(k) && k !== codKey) || keys[1];
    const codigo = normalizeCodigo(row[codKey]);
    const nombre = normalizeNombre(row[descKey]);
    if (!codigo || !nombre) continue;
    out.push({ codigo, nombre, tipo: inferCupsTipo(codigo), valor: 0 });
  }
  return out;
}

export async function syncCupsFromExcel(db, { filePath = CUPS_XLSX, fallback = true } = {}) {
  let items = readCupsFromExcel(filePath);
  if (!items.length && fallback) {
    items = CUPS_ODONTOLOGIA.map((c) => ({ ...c }));
  }
  if (!items.length) return { imported: 0, source: 'none' };

  const upsert = db.prepare(
    `INSERT INTO cups_tarifas (codigo, nombre, tipo, valor, activo)
     VALUES (?, ?, ?, ?, 1)
     ON DUPLICATE KEY UPDATE
       nombre = VALUES(nombre),
       tipo = VALUES(tipo),
       activo = 1`
  );
  const existing = await db.prepare('SELECT codigo, valor FROM cups_tarifas').all();
  const valorMap = Object.fromEntries(existing.map((r) => [r.codigo, r.valor]));

  for (const c of items) {
    let valor = 0;
    if (valorMap[c.codigo] != null) valor = Number(valorMap[c.codigo]);
    else {
      const base = CUPS_ODONTOLOGIA.find((x) => x.codigo === c.codigo);
      if (base?.valor != null) valor = base.valor;
      else if (Number(c.valor)) valor = Number(c.valor);
    }
    await upsert.run(c.codigo, c.nombre, c.tipo, valor);
  }

  return {
    imported: items.length,
    source: fs.existsSync(filePath) ? path.basename(filePath) : 'fallback'
  };
}

export async function syncMedicamentosCatalog(db) {
  const upsert = db.prepare(
    `INSERT INTO medicamentos (codigo, nombre, presentacion, posologia_sugerida, cantidad_sugerida, activo)
     VALUES (?,?,?,?,?,1)
     ON DUPLICATE KEY UPDATE
       nombre = VALUES(nombre),
       presentacion = VALUES(presentacion),
       posologia_sugerida = VALUES(posologia_sugerida),
       cantidad_sugerida = VALUES(cantidad_sugerida),
       activo = 1`
  );
  for (const m of MEDICAMENTOS_CATALOGO) {
    await upsert.run(
      m.codigo,
      m.nombre,
      m.presentacion,
      m.posologia_sugerida || null,
      m.cantidad_sugerida ?? null
    );
  }
  return { synced: MEDICAMENTOS_CATALOGO.length };
}

export async function seedMedicamentos(db) {
  return syncMedicamentosCatalog(db);
}

export function readMedicamentosFromExcel(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const wb = XLSX.readFile(filePath);
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
  const out = [];
  for (const row of rows) {
    const keys = Object.keys(row);
    const codKey = keys.find((k) => /cod/i.test(k)) || keys[0];
    const nomKey = keys.find((k) => /nom|medic|producto/i.test(k) && k !== codKey) || keys[1];
    const presKey = keys.find((k) => /pres|forma|present/i.test(k)) || keys[2];
    const posKey = keys.find((k) => /posolog|dosis|indic/i.test(k)) || keys[3];
    const codigo = normalizeCodigo(row[codKey]);
    const nombre = normalizeNombre(row[nomKey]);
    const presentacion = normalizeNombre(row[presKey]);
    const posologia_sugerida = normalizeNombre(row[posKey]);
    if (!codigo || !nombre) continue;
    out.push({
      codigo,
      nombre,
      presentacion: presentacion || '—',
      posologia_sugerida: posologia_sugerida || null
    });
  }
  return out;
}

export async function syncMedicamentosFromExcel(db, filePath) {
  const items = readMedicamentosFromExcel(filePath);
  if (!items.length) return { imported: 0 };
  const upsert = db.prepare(
    `INSERT INTO medicamentos (codigo, nombre, presentacion, posologia_sugerida, activo)
     VALUES (?,?,?,?,1)
     ON DUPLICATE KEY UPDATE
       nombre = VALUES(nombre),
       presentacion = VALUES(presentacion),
       posologia_sugerida = COALESCE(VALUES(posologia_sugerida), posologia_sugerida),
       activo = 1`
  );
  for (const m of items) {
    await upsert.run(m.codigo, m.nombre, m.presentacion, m.posologia_sugerida || null);
  }
  return { imported: items.length };
}

export { CUPS_XLSX, DATA_DIR };
