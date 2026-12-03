import { randomUUID } from 'crypto';
import path from 'path';
import { createRouter } from './asyncRouter.js';
import db, { isUniqueError } from './db.js';
import {
  TIPOS_IDENTIFICACION,
  TIPOS_AFILIADO,
  RH_OPTIONS,
  ESTADOS_CIVILES,
  EPS_LIST,
  DEPARTAMENTOS,
  DIENTES_ADULTO,
  DIENTES_NINO,
  DIENTES_ADOLESCENTE,
  CONDICIONES_DIENTE,
  ESPECIALIDADES,
  CUPS_ODONTOLOGIA,
  calcularEdad,
  tipoOdontogramaPorEdad,
  mapTratamientoACups,
  nombreRegimen
} from './catalogs.js';
import { enriquecerPaciente, generarRips } from './rips.js';
import { generarFacturaCups } from './facturaCups.js';
import { libroRelacion, lineasServiciosJson } from './reporteAtenciones.js';
import {
  TIPOS_ATENCION,
  tipoAtencionByCodigo,
  duracionFromConfig,
  tiposAtencionConConfig,
  normalizeSlotInput,
  assertNoSlotOverlap,
  calcHoraFin,
  slotsOverlap
} from './data/agenda.js';
import {
  authRequired,
  requireRole,
  verifyPassword,
  signToken,
  hashPassword
} from './auth.js';
import { registerConsentimientoRoutes, guardarPlantillaConsentimiento, listarPlantillasConsentimiento, borrarPlantillaConsentimiento } from './consentRoutes.js';
import { registerHcSignatureRoutes } from './hcSignatureRoutes.js';

const router = createRouter();

async function assertHistoriaEditable(id) {
  const h = await db.prepare('SELECT id, estado FROM historias_clinicas WHERE id = ?').get(id);
  if (!h) return { ok: false, status: 404, error: 'Historia no encontrada' };
  if (h.estado === 'cerrada') {
    return { ok: false, status: 403, error: 'La historia clínica está cerrada y no admite modificaciones' };
  }
  return { ok: true };
}

router.post('/auth/login', async (req, res) => {
  const { usuario, password } = req.body || {};
  if (!usuario || !password) {
    return res.status(400).json({ error: 'Usuario y contraseña requeridos' });
  }
  const user = await db
    .prepare('SELECT * FROM usuarios WHERE usuario = ? AND activo = 1')
    .get(String(usuario).trim());
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'Credenciales inválidas' });
  }
  const token = signToken(user);
  res.json({
    token,
    user: {
      id: user.id,
      usuario: user.usuario,
      nombres: user.nombres,
      apellidos: user.apellidos,
      rol: user.rol,
      especialista_id: user.especialista_id
    }
  });
});

router.get('/auth/me', authRequired, async (req, res) => {
  const user = await db.prepare('SELECT id, usuario, nombres, apellidos, rol, especialista_id FROM usuarios WHERE id = ?').get(req.user.id);
  if (!user) return res.status(401).json({ error: 'Usuario no encontrado' });
  res.json(user);
});

router.get('/catalogos', async (_req, res) => {
  const tarifas = await db.prepare('SELECT codigo, nombre, tipo, valor FROM cups_tarifas WHERE activo = 1 ORDER BY codigo').all();
  const meds = await db
    .prepare(
      'SELECT codigo, nombre, presentacion, posologia_sugerida, cantidad_sugerida FROM medicamentos WHERE activo = 1 ORDER BY nombre'
    )
    .all();
  const cfgRows = await db.prepare('SELECT clave, valor FROM configuracion').all();
  const cfg = Object.fromEntries(cfgRows.map((r) => [r.clave, r.valor]));
  const especialidadesRows = await db
    .prepare('SELECT nombre FROM especialidades WHERE activo = 1 ORDER BY nombre')
    .all();
  res.json({
    tiposIdentificacion: TIPOS_IDENTIFICACION,
    tiposAfiliado: TIPOS_AFILIADO,
    rh: RH_OPTIONS,
    estadosCiviles: ESTADOS_CIVILES,
    eps: EPS_LIST,
    departamentos: DEPARTAMENTOS,
    dientesAdulto: DIENTES_ADULTO,
    dientesNino: DIENTES_NINO,
    dientesAdolescente: DIENTES_ADOLESCENTE,
    condicionesDiente: CONDICIONES_DIENTE,
    especialidades: especialidadesRows.length
      ? especialidadesRows.map((r) => r.nombre)
      : ESPECIALIDADES,
    tiposAtencionAgenda: tiposAtencionConConfig(cfg),
    medicamentos: meds,
    cups: tarifas.length ? tarifas : CUPS_ODONTOLOGIA
  });
});

// Consentimiento: rutas públicas de firma (tablet) antes del auth
registerConsentimientoRoutes(router);
registerHcSignatureRoutes(router);

router.use(authRequired);

router.get('/cie10', async (req, res) => {
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 40));
  const codigo = String(req.query.codigo || '').trim();
  if (codigo) {
    const compacto = codigo.replace(/[\s.]/g, '').toUpperCase();
    const row = await db
      .prepare(
        `SELECT codigo, nombre FROM cie10
         WHERE activo = 1 AND REPLACE(UPPER(codigo), '.', '') = ?
         LIMIT 1`
      )
      .get(compacto);
    return res.json(row ? [row] : []);
  }
  const q = String(req.query.q || '').trim().replace(/[%_\\]/g, '').slice(0, 80);
  if (!q) {
    const rows = await db
      .prepare(`SELECT codigo, nombre FROM cie10 WHERE activo = 1 ORDER BY codigo LIMIT ${limit}`)
      .all();
    return res.json(rows);
  }
  const like = `%${q}%`;
  const compacto = `%${q.replace(/[\s.]/g, '')}%`;
  const rows = await db
    .prepare(
      `SELECT codigo, nombre FROM cie10
       WHERE activo = 1
         AND (codigo LIKE ? OR nombre LIKE ? OR REPLACE(codigo, '.', '') LIKE ?)
       ORDER BY codigo
       LIMIT ${limit}`
    )
    .all(like, like, compacto);
  res.json(rows);
});

function codigoEspecialidad(valor) {
  const codigo = String(valor || '').trim();
  if (!codigo) return null;
  if (codigo.length > 16) return false;
  return codigo;
}

router.get('/especialidades', async (_req, res) => {
  const rows = await db
    .prepare('SELECT id, nombre, codigo, activo FROM especialidades ORDER BY nombre')
    .all();
  res.json(rows);
});

router.post('/especialidades', async (req, res) => {
  const nombre = String(req.body?.nombre || '').trim();
  const codigo = codigoEspecialidad(req.body?.codigo);
  if (!nombre) return res.status(400).json({ error: 'El nombre de la especialidad es obligatorio' });
  if (nombre.length > 120) return res.status(400).json({ error: 'El nombre supera 120 caracteres' });
  if (codigo === false) return res.status(400).json({ error: 'El código de la especialidad supera 16 caracteres' });
  try {
    const info = await db
      .prepare('INSERT INTO especialidades (nombre, codigo, activo) VALUES (?, ?, 1)')
      .run(nombre, codigo);
    const row = await db
      .prepare('SELECT id, nombre, codigo, activo FROM especialidades WHERE id = ?')
      .get(info.lastInsertRowid);
    res.status(201).json(row);
  } catch (e) {
    if (isUniqueError(e)) return res.status(400).json({ error: 'Esa especialidad ya existe' });
    throw e;
  }
});

router.put('/especialidades/:id', async (req, res) => {
  const actual = await db
    .prepare('SELECT id, nombre, codigo, activo FROM especialidades WHERE id = ?')
    .get(req.params.id);
  if (!actual) return res.status(404).json({ error: 'Especialidad no encontrada' });
  const nombre = String(req.body?.nombre ?? actual.nombre).trim();
  const codigo =
    req.body?.codigo === undefined ? actual.codigo || null : codigoEspecialidad(req.body.codigo);
  if (!nombre) return res.status(400).json({ error: 'El nombre de la especialidad es obligatorio' });
  if (nombre.length > 120) return res.status(400).json({ error: 'El nombre supera 120 caracteres' });
  if (codigo === false) return res.status(400).json({ error: 'El código de la especialidad supera 16 caracteres' });
  const activo =
    req.body?.activo === undefined || req.body?.activo === null
      ? actual.activo
      : req.body.activo === false || req.body.activo === 0 || req.body.activo === '0'
        ? 0
        : 1;
  try {
    await db
      .prepare('UPDATE especialidades SET nombre = ?, codigo = ?, activo = ? WHERE id = ?')
      .run(nombre, codigo, activo, actual.id);
  } catch (e) {
    if (isUniqueError(e)) return res.status(400).json({ error: 'Esa especialidad ya existe' });
    throw e;
  }
  if (nombre !== actual.nombre) {
    await db.prepare('UPDATE remisiones SET especialidad_destino = ? WHERE especialidad_destino = ?').run(nombre, actual.nombre);
    await db.prepare('UPDATE contrareferencias SET especialidad_origen = ? WHERE especialidad_origen = ?').run(nombre, actual.nombre);
    await db.prepare('UPDATE especialistas SET especialidad = ? WHERE especialidad = ?').run(nombre, actual.nombre);
    await db.prepare('UPDATE consentimientos SET especialidad = ? WHERE especialidad = ?').run(nombre, actual.nombre);
  }
  res.json(await db.prepare('SELECT id, nombre, codigo, activo FROM especialidades WHERE id = ?').get(actual.id));
});

router.get('/config', async (_req, res) => {
  const rows = await db.prepare('SELECT clave, valor FROM configuracion').all();
  const cfg = Object.fromEntries(rows.map((r) => [r.clave, r.valor]));
  res.json(cfg);
});

router.post('/config/plantilla-consentimiento', guardarPlantillaConsentimiento);
router.get('/config/plantilla-consentimiento', listarPlantillasConsentimiento);
router.post('/config/plantilla-consentimiento/borrar', borrarPlantillaConsentimiento);

router.put('/config', requireRole('admin'), async (req, res) => {
  const upd = await db.prepare(
    'INSERT INTO configuracion (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor'
  );
  const tx = db.transaction(async (entries) => {
    for (const [k, v] of Object.entries(entries)) await upd.run(k, String(v));
  });
  await tx(req.body || {});
  res.json({ ok: true });
});

router.get('/usuarios', requireRole('admin'), async (_req, res) => {
  res.json(
    await db
      .prepare(
        'SELECT id, usuario, nombres, apellidos, rol, especialista_id, activo FROM usuarios ORDER BY usuario'
      )
      .all()
  );
});

router.post('/usuarios', requireRole('admin'), async (req, res) => {
  const b = req.body || {};
  if (!b.usuario || !b.password || !b.nombres || !b.apellidos || !b.rol) {
    return res.status(400).json({ error: 'Datos incompletos' });
  }
  if (!['admin', 'odontologo'].includes(b.rol)) {
    return res.status(400).json({ error: 'Rol inválido' });
  }
  try {
    const info = await db
      .prepare(
        `INSERT INTO usuarios (usuario, password_hash, nombres, apellidos, rol, especialista_id)
         VALUES (?,?,?,?,?,?)`
      )
      .run(
        b.usuario,
        hashPassword(b.password),
        b.nombres,
        b.apellidos,
        b.rol,
        b.especialista_id || null
      );
    res.status(201).json(
      await db
        .prepare('SELECT id, usuario, nombres, apellidos, rol, especialista_id, activo FROM usuarios WHERE id = ?')
        .get(info.lastInsertRowid)
    );
  } catch (e) {
    if (isUniqueError(e)) {
      return res.status(409).json({ error: 'El usuario ya existe' });
    }
    throw e;
  }
});

async function getTarifaValor(codigo) {
  const row = await db.prepare('SELECT valor FROM cups_tarifas WHERE codigo = ? AND activo = 1').get(codigo);
  if (row) return row.valor;
  const fallback = CUPS_ODONTOLOGIA.find((c) => c.codigo === codigo);
  return fallback?.valor || 0;
}

async function loadTarifaFn() {
  const rows = await db.prepare('SELECT codigo, valor FROM cups_tarifas WHERE activo = 1').all();
  const map = Object.fromEntries(rows.map((r) => [r.codigo, r.valor]));
  return (codigo) => Number(map[codigo] ?? CUPS_ODONTOLOGIA.find((c) => c.codigo === codigo)?.valor ?? 0);
}

router.get('/cups', async (_req, res) => {
  const rows = await db
    .prepare('SELECT codigo, nombre, tipo, valor, activo FROM cups_tarifas ORDER BY codigo LIMIT 1000')
    .all();
  res.json(rows.length ? rows : CUPS_ODONTOLOGIA.map((c) => ({ ...c, activo: 1 })));
});

router.post('/cups', requireRole('admin'), async (req, res) => {
  const codigo = String(req.body?.codigo || '').trim();
  const nombre = String(req.body?.nombre || '').trim();
  const tipo = String(req.body?.tipo || '').trim().toLowerCase();
  const valor = Number(req.body?.valor);
  if (!codigo || codigo.length > 16 || /\s/.test(codigo)) {
    return res.status(400).json({ error: 'Indique un código CUPS de hasta 16 caracteres, sin espacios' });
  }
  if (!nombre || nombre.length > 255) {
    return res.status(400).json({ error: 'Indique el nombre del CUPS' });
  }
  if (tipo !== 'consulta' && tipo !== 'procedimiento') {
    return res.status(400).json({ error: 'El tipo debe ser consulta o procedimiento' });
  }
  if (!Number.isInteger(valor) || valor < 0) {
    return res.status(400).json({ error: 'Indique un valor entero mayor o igual a cero' });
  }
  const existing = await db.prepare('SELECT codigo FROM cups_tarifas WHERE codigo = ?').get(codigo);
  if (existing) return res.status(400).json({ error: 'Ese código CUPS ya existe' });
  try {
    await db
      .prepare('INSERT INTO cups_tarifas (codigo, nombre, tipo, valor, activo) VALUES (?,?,?,?,1)')
      .run(codigo, nombre, tipo, valor);
  } catch (e) {
    if (isUniqueError(e)) return res.status(400).json({ error: 'Ese código CUPS ya existe' });
    throw e;
  }
  res.status(201).json(await db.prepare('SELECT * FROM cups_tarifas WHERE codigo = ?').get(codigo));
});

router.put('/cups/:codigo', requireRole('admin'), async (req, res) => {
  const { valor, nombre, activo } = req.body || {};
  let nombreGuardar = null;
  if (nombre != null) {
    nombreGuardar = String(nombre).trim();
    if (!nombreGuardar) return res.status(400).json({ error: 'Indique el nombre del CUPS' });
    if (nombreGuardar.length > 255) return res.status(400).json({ error: 'El nombre del CUPS es demasiado largo' });
  }
  const existing = await db.prepare('SELECT * FROM cups_tarifas WHERE codigo = ?').get(req.params.codigo);
  if (!existing) {
    const base = CUPS_ODONTOLOGIA.find((c) => c.codigo === req.params.codigo);
    if (!base) return res.status(404).json({ error: 'CUPS no encontrado' });
    await db.prepare(
      `INSERT INTO cups_tarifas (codigo, nombre, tipo, valor, activo) VALUES (?,?,?,?,?)`
    ).run(base.codigo, nombreGuardar || base.nombre, base.tipo, Number(valor ?? base.valor), activo == null ? 1 : Number(activo));
  } else {
    await db.prepare(
      `UPDATE cups_tarifas SET valor = ?, nombre = COALESCE(?, nombre), activo = COALESCE(?, activo),
       updated_at = datetime('now','localtime') WHERE codigo = ?`
    ).run(Number(valor ?? existing.valor), nombreGuardar, activo == null ? null : Number(activo), req.params.codigo);
  }
  res.json(await db.prepare('SELECT * FROM cups_tarifas WHERE codigo = ?').get(req.params.codigo));
});

/* ---------- Medicamentos (fórmulas) ---------- */
router.get('/medicamentos', async (req, res) => {
  const q = (req.query.q || '').trim();
  const todos = String(req.query.todos || '') === '1';
  const like = `%${q}%`;
  let rows;
  if (q && todos) {
    rows = await db
      .prepare(
        `SELECT codigo, nombre, presentacion, posologia_sugerida, cantidad_sugerida, activo FROM medicamentos
         WHERE codigo LIKE ? OR nombre LIKE ? OR presentacion LIKE ?
         ORDER BY nombre LIMIT 5000`
      )
      .all(like, like, like);
  } else if (q) {
    rows = await db
      .prepare(
        `SELECT codigo, nombre, presentacion, posologia_sugerida, cantidad_sugerida, activo FROM medicamentos
         WHERE activo = 1 AND (codigo LIKE ? OR nombre LIKE ? OR presentacion LIKE ?)
         ORDER BY nombre LIMIT 100`
      )
      .all(like, like, like);
  } else if (todos) {
    rows = await db
      .prepare(
        'SELECT codigo, nombre, presentacion, posologia_sugerida, cantidad_sugerida, activo FROM medicamentos ORDER BY nombre LIMIT 5000'
      )
      .all();
  } else {
    rows = await db
      .prepare(
        'SELECT codigo, nombre, presentacion, posologia_sugerida, cantidad_sugerida, activo FROM medicamentos WHERE activo = 1 ORDER BY nombre LIMIT 500'
      )
      .all();
  }
  res.json(rows);
});

router.post('/medicamentos', requireRole('admin'), async (req, res) => {
  const b = req.body || {};
  if (!b.codigo || !b.nombre || !b.presentacion) {
    return res.status(400).json({ error: 'codigo, nombre y presentacion son obligatorios' });
  }
  await db
    .prepare(
      `INSERT INTO medicamentos (codigo, nombre, presentacion, posologia_sugerida, cantidad_sugerida, activo)
       VALUES (?,?,?,?,?,1)
       ON DUPLICATE KEY UPDATE
         nombre = VALUES(nombre),
         presentacion = VALUES(presentacion),
         posologia_sugerida = COALESCE(VALUES(posologia_sugerida), posologia_sugerida),
         cantidad_sugerida = COALESCE(VALUES(cantidad_sugerida), cantidad_sugerida),
         activo = 1`
    )
    .run(
      String(b.codigo).trim(),
      b.nombre.trim(),
      b.presentacion.trim(),
      b.posologia_sugerida?.trim() || null,
      b.cantidad_sugerida != null ? Number(b.cantidad_sugerida) : null
    );
  res.status(201).json(await db.prepare('SELECT * FROM medicamentos WHERE codigo = ?').get(b.codigo));
});

router.put('/medicamentos/:codigo', requireRole('admin'), async (req, res) => {
  const b = req.body || {};
  const existing = await db.prepare('SELECT * FROM medicamentos WHERE codigo = ?').get(req.params.codigo);
  if (!existing) return res.status(404).json({ error: 'Medicamento no encontrado' });
  await db
    .prepare(
      `UPDATE medicamentos SET
        nombre = ?, presentacion = ?, posologia_sugerida = ?, cantidad_sugerida = ?, activo = COALESCE(?, activo)
       WHERE codigo = ?`
    )
    .run(
      b.nombre ?? existing.nombre,
      b.presentacion ?? existing.presentacion,
      b.posologia_sugerida !== undefined ? b.posologia_sugerida || null : existing.posologia_sugerida,
      b.cantidad_sugerida !== undefined ? (b.cantidad_sugerida != null ? Number(b.cantidad_sugerida) : null) : existing.cantidad_sugerida,
      b.activo == null ? null : Number(b.activo),
      req.params.codigo
    );
  res.json(await db.prepare('SELECT * FROM medicamentos WHERE codigo = ?').get(req.params.codigo));
});

router.post('/catalogos/importar-cups', requireRole('admin'), async (req, res) => {
  const { syncCupsFromExcel } = await import('./importCatalogs.js');
  const result = await syncCupsFromExcel(db, { fallback: false });
  res.json({ ok: true, ...result });
});

router.post('/catalogos/sincronizar-medicamentos', requireRole('admin'), async (req, res) => {
  const { syncMedicamentosCatalog } = await import('./importCatalogs.js');
  const result = await syncMedicamentosCatalog(db);
  res.json({ ok: true, ...result });
});

router.post('/catalogos/importar-medicamentos', requireRole('admin'), async (req, res) => {
  const { syncMedicamentosFromExcel, DATA_DIR } = await import('./importCatalogs.js');
  const filePath = req.body?.archivo
    ? path.join(DATA_DIR, path.basename(req.body.archivo))
    : path.join(DATA_DIR, 'medicamentos.xlsx');
  const result = await syncMedicamentosFromExcel(db, filePath);
  if (!result.imported) {
    return res.status(400).json({ error: 'No se encontraron medicamentos en el archivo Excel' });
  }
  res.json({ ok: true, ...result });
});

const PACIENTE_LISTA = `id, tipo_identificacion, numero_identificacion, fecha_nacimiento, nombres, apellidos,
  rh, ciudad, departamento, codigo_municipio, zona, telefono_movil, correo, ocupacion, sexo, estado_civil,
  eps_codigo, eps_nombre, tipo_afiliado, numero_autorizacion`;

/* ---------- Pacientes ---------- */
function tokensBusquedaPaciente(q) {
  return String(q || '')
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/[%_\\]/g, ''))
    .filter((t) => t.length > 0)
    .slice(0, 10);
}

router.get('/pacientes', async (req, res) => {
  const q = (req.query.q || '').trim();
  const tokens = tokensBusquedaPaciente(q);
  let rows;
  if (tokens.length) {
    const haystack = "CONCAT_WS(' ', nombres, apellidos, numero_identificacion)";
    const where = tokens.map(() => `${haystack} LIKE ?`).join(' AND ');
    rows = await db
      .prepare(`SELECT ${PACIENTE_LISTA} FROM pacientes WHERE ${where} ORDER BY apellidos, nombres LIMIT 100`)
      .all(...tokens.map((t) => `%${t}%`));
  } else {
    rows = await db.prepare(`SELECT ${PACIENTE_LISTA} FROM pacientes ORDER BY apellidos, nombres LIMIT 200`).all();
  }
  res.json(rows.map(enriquecerPaciente));
});

router.get('/pacientes/:id', async (req, res) => {
  const p = await db.prepare('SELECT * FROM pacientes WHERE id = ?').get(req.params.id);
  if (!p) return res.status(404).json({ error: 'Paciente no encontrado' });
  res.json(enriquecerPaciente(p));
});

router.get('/pacientes/documento/:tipo/:numero', async (req, res) => {
  const p = await db
    .prepare('SELECT * FROM pacientes WHERE tipo_identificacion = ? AND numero_identificacion = ?')
    .get(req.params.tipo, req.params.numero);
  if (!p) return res.status(404).json({ error: 'Paciente no encontrado' });
  res.json(enriquecerPaciente(p));
});

router.post('/pacientes', async (req, res) => {
  const b = req.body || {};
  const required = [
    'tipo_identificacion',
    'numero_identificacion',
    'fecha_nacimiento',
    'nombres',
    'apellidos'
  ];
  for (const f of required) {
    if (!b[f]) return res.status(400).json({ error: `Campo obligatorio: ${f}` });
  }

  const cfg = Object.fromEntries(
    (await db.prepare('SELECT clave, valor FROM configuracion').all()).map((r) => [r.clave, r.valor])
  );
  if (cfg.foto_obligatoria === 'true' && !b.foto) {
    return res.status(400).json({ error: 'La foto es obligatoria según configuración' });
  }

  try {
    const info = await db
      .prepare(
        `INSERT INTO pacientes (
          tipo_identificacion, numero_identificacion, fecha_nacimiento, nombres, apellidos,
          rh, foto, ciudad, departamento, codigo_municipio, zona, telefono_movil, correo,
          ocupacion, sexo, estado_civil, eps_codigo, eps_nombre, tipo_afiliado, numero_autorizacion
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      )
      .run(
        b.tipo_identificacion,
        b.numero_identificacion,
        b.fecha_nacimiento,
        b.nombres,
        b.apellidos,
        b.rh || null,
        b.foto || null,
        b.ciudad || null,
        b.departamento || null,
        b.codigo_municipio || null,
        b.zona || null,
        b.telefono_movil || null,
        b.correo || null,
        b.ocupacion || null,
        b.sexo || null,
        b.estado_civil || null,
        b.eps_codigo || null,
        b.eps_nombre || null,
        b.tipo_afiliado || null,
        b.numero_autorizacion || null
      );
    const p = await db.prepare('SELECT * FROM pacientes WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json(enriquecerPaciente(p));
  } catch (e) {
    if (isUniqueError(e)) {
      return res.status(409).json({ error: 'Ya existe un paciente con esa identificación' });
    }
    throw e;
  }
});

router.put('/pacientes/:id', async (req, res) => {
  const b = req.body || {};
  const existing = await db.prepare('SELECT id FROM pacientes WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Paciente no encontrado' });

  await db.prepare(
    `UPDATE pacientes SET
      tipo_identificacion=?, numero_identificacion=?, fecha_nacimiento=?, nombres=?, apellidos=?,
      rh=?, foto=?, ciudad=?, departamento=?, codigo_municipio=?, zona=?, telefono_movil=?, correo=?,
      ocupacion=?, sexo=?, estado_civil=?, eps_codigo=?, eps_nombre=?, tipo_afiliado=?, numero_autorizacion=?,
      updated_at=datetime('now','localtime')
     WHERE id=?`
  ).run(
    b.tipo_identificacion,
    b.numero_identificacion,
    b.fecha_nacimiento,
    b.nombres,
    b.apellidos,
    b.rh || null,
    b.foto || null,
    b.ciudad || null,
    b.departamento || null,
    b.codigo_municipio || null,
    b.zona || null,
    b.telefono_movil || null,
    b.correo || null,
    b.ocupacion || null,
    b.sexo || null,
    b.estado_civil || null,
    b.eps_codigo || null,
    b.eps_nombre || null,
    b.tipo_afiliado || null,
    b.numero_autorizacion || null,
    req.params.id
  );
  const p = await db.prepare('SELECT * FROM pacientes WHERE id = ?').get(req.params.id);
  res.json(enriquecerPaciente(p));
});

/* ---------- Especialistas ---------- */
router.get('/especialistas', async (req, res) => {
  const todos = req.query.todos === '1' || req.query.todos === 'true';
  const columnas = `id, nombres, apellidos, especialidad, registro_medico, documento_identificacion, firma_digital, activo`;
  const sql = todos
    ? `SELECT ${columnas} FROM especialistas ORDER BY activo DESC, apellidos, nombres LIMIT 300`
    : `SELECT ${columnas} FROM especialistas WHERE activo = 1 ORDER BY apellidos, nombres LIMIT 300`;
  res.json(await db.prepare(sql).all());
});

router.post('/especialistas', async (req, res) => {
  const b = req.body || {};
  if (!b.nombres || !b.apellidos || !b.especialidad) {
    return res.status(400).json({ error: 'nombres, apellidos y especialidad son obligatorios' });
  }
  const info = await db
    .prepare(
      'INSERT INTO especialistas (nombres, apellidos, especialidad, registro_medico, firma_digital, documento_identificacion) VALUES (?,?,?,?,?,?)'
    )
    .run(
      b.nombres,
      b.apellidos,
      b.especialidad,
      b.registro_medico || null,
      b.firma_digital || null,
      b.documento_identificacion || null
    );
  res.status(201).json(await db.prepare('SELECT * FROM especialistas WHERE id = ?').get(info.lastInsertRowid));
});

router.put('/especialistas/:id', async (req, res) => {
  const b = req.body || {};
  const existing = await db.prepare('SELECT * FROM especialistas WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Especialista no encontrado' });
  await db.prepare(
    `UPDATE especialistas SET
      nombres = COALESCE(?, nombres),
      apellidos = COALESCE(?, apellidos),
      especialidad = COALESCE(?, especialidad),
      registro_medico = COALESCE(?, registro_medico),
      firma_digital = COALESCE(?, firma_digital),
      documento_identificacion = COALESCE(?, documento_identificacion),
      activo = COALESCE(?, activo)
     WHERE id = ?`
  ).run(
    b.nombres ?? null,
    b.apellidos ?? null,
    b.especialidad ?? null,
    b.registro_medico ?? null,
    b.firma_digital !== undefined ? b.firma_digital : null,
    b.documento_identificacion ?? null,
    b.activo != null ? Number(b.activo) : null,
    req.params.id
  );
  // Si firma_digital se envía explícitamente como '' para borrar
  if (b.firma_digital === '') {
    await db.prepare('UPDATE especialistas SET firma_digital = NULL WHERE id = ?').run(req.params.id);
  }
  res.json(await db.prepare('SELECT * FROM especialistas WHERE id = ?').get(req.params.id));
});

router.put('/especialistas/:id/firma', async (req, res) => {
  const { firma_digital } = req.body || {};
  const existing = await db.prepare('SELECT id FROM especialistas WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Especialista no encontrado' });
  if (firma_digital && !String(firma_digital).startsWith('data:image')) {
    return res.status(400).json({ error: 'La firma debe ser una imagen (data URL)' });
  }
  await db.prepare('UPDATE especialistas SET firma_digital = ? WHERE id = ?').run(
    firma_digital || null,
    req.params.id
  );
  res.json(await db.prepare('SELECT * FROM especialistas WHERE id = ?').get(req.params.id));
});

router.post('/especialistas/:id/inactivar', async (req, res) => {
  const existing = await db.prepare('SELECT * FROM especialistas WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Especialista no encontrado' });
  if (Number(existing.activo) === 0) {
    return res.status(400).json({ error: 'El especialista ya está inactivo' });
  }
  await db.prepare('UPDATE especialistas SET activo = 0 WHERE id = ?').run(req.params.id);
  res.json(await db.prepare('SELECT * FROM especialistas WHERE id = ?').get(req.params.id));
});

router.post('/especialistas/:id/activar', async (req, res) => {
  const existing = await db.prepare('SELECT * FROM especialistas WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Especialista no encontrado' });
  await db.prepare('UPDATE especialistas SET activo = 1 WHERE id = ?').run(req.params.id);
  res.json(await db.prepare('SELECT * FROM especialistas WHERE id = ?').get(req.params.id));
});

/* ---------- Agendas ---------- */
router.get('/agendas', async (req, res) => {
  const { especialista_id, anio, mes, especialidad } = req.query;
  let sql = `SELECT a.id, a.especialista_id, a.anio, a.mes,
             e.nombres || ' ' || e.apellidos AS especialista_nombre, e.especialidad
             FROM agendas a JOIN especialistas e ON e.id = a.especialista_id WHERE 1=1`;
  const params = [];
  if (especialista_id) {
    sql += ' AND a.especialista_id = ?';
    params.push(especialista_id);
  }
  if (especialidad) {
    sql += ' AND e.especialidad = ?';
    params.push(especialidad);
  }
  if (anio) {
    sql += ' AND a.anio = ?';
    params.push(anio);
  }
  if (mes) {
    sql += ' AND a.mes = ?';
    params.push(mes);
  }
  sql += ' ORDER BY a.anio DESC, a.mes DESC LIMIT 240';
  res.json(await db.prepare(sql).all(...params));
});

async function loadConfigMap() {
  const rows = await db.prepare('SELECT clave, valor FROM configuracion').all();
  return Object.fromEntries(rows.map((r) => [r.clave, r.valor]));
}

async function insertAgendaSlots(agendaId, slots, config) {
  const cfg = config || (await loadConfigMap());
  const ins = await db.prepare(
    `INSERT INTO agenda_slots (agenda_id, fecha, hora, hora_fin, tipo_atencion, duracion_min, disponible)
     VALUES (?,?,?,?,?,?,1)`
  );
  for (const raw of slots || []) {
    const s = normalizeSlotInput(raw, cfg);
    await assertNoSlotOverlap(db, agendaId, s.fecha, s.hora, s.hora_fin);
    await ins.run(agendaId, s.fecha, s.hora, s.hora_fin, s.tipo_atencion, s.duracion_min);
  }
}

router.post('/agendas', async (req, res) => {
  const { especialista_id, anio, mes, slots } = req.body || {};
  if (!especialista_id || !anio || !mes) {
    return res.status(400).json({ error: 'especialista_id, anio y mes son obligatorios' });
  }

  const create = db.transaction(async () => {
    const info = await db
      .prepare('INSERT INTO agendas (especialista_id, anio, mes) VALUES (?,?,?)')
      .run(especialista_id, anio, mes);
    const agendaId = info.lastInsertRowid;
    await insertAgendaSlots(agendaId, slots);
    return agendaId;
  });

  try {
    const id = await create();
    res.status(201).json(await getAgendaDetalle(id));
  } catch (e) {
    if (e.message === 'SLOT_OVERLAP') {
      return res.status(409).json({ error: 'Hay franjas que se solapan en el mismo día' });
    }
    if (isUniqueError(e)) {
      return res.status(409).json({ error: 'Ya existe agenda para ese especialista/mes' });
    }
    throw e;
  }
});

router.post('/agendas/:id/slots', async (req, res) => {
  const agenda = await db.prepare('SELECT id FROM agendas WHERE id = ?').get(req.params.id);
  if (!agenda) return res.status(404).json({ error: 'Agenda no encontrada' });
  const slots = Array.isArray(req.body?.slots) ? req.body.slots : req.body?.fecha ? [req.body] : [];
  if (!slots.length) {
    return res.status(400).json({ error: 'Indique al menos una franja (fecha, hora, tipo)' });
  }
  try {
    await insertAgendaSlots(agenda.id, slots);
    res.status(201).json(await getAgendaDetalle(agenda.id));
  } catch (e) {
    if (e.message === 'SLOT_OVERLAP') {
      return res.status(409).json({ error: 'La franja se solapa con otra existente' });
    }
    if (isUniqueError(e)) {
      return res.status(409).json({ error: 'Ya existe una franja con esa fecha y hora' });
    }
    throw e;
  }
});

router.get('/agendas/:id', async (req, res) => {
  const det = await getAgendaDetalle(req.params.id);
  if (!det) return res.status(404).json({ error: 'Agenda no encontrada' });
  res.json(det);
});

router.get('/agendas/:id/disponibles', async (req, res) => {
  const slots = await db
    .prepare(
      `SELECT * FROM agenda_slots WHERE agenda_id = ? AND disponible = 1 ORDER BY fecha, hora`
    )
    .all(req.params.id);
  res.json(slots);
});

async function getAgendaDetalle(id) {
  const agenda = await db
    .prepare(
      `SELECT a.*, e.nombres || ' ' || e.apellidos AS especialista_nombre, e.especialidad
       FROM agendas a JOIN especialistas e ON e.id = a.especialista_id WHERE a.id = ?`
    )
    .get(id);
  if (!agenda) return null;
  const slots = await db
    .prepare('SELECT * FROM agenda_slots WHERE agenda_id = ? ORDER BY fecha, hora')
    .all(id);
  return { ...agenda, slots };
}

/* ---------- Citas ---------- */
router.get('/citas', async (req, res) => {
  const { fecha, paciente_id, especialista_id, especialidad, desde, hasta, proximas } = req.query;
  let sql = `SELECT c.id, c.paciente_id, c.especialista_id, c.slot_id, c.fecha, c.hora, c.motivo,
      c.tipo_atencion, c.duracion_min, c.estado, c.fecha_recordatorio, c.recordatorio_enviado,
      p.nombres || ' ' || p.apellidos AS paciente_nombre,
      p.numero_identificacion,
      p.tipo_identificacion,
      p.telefono_movil,
      p.tipo_afiliado,
      e.nombres || ' ' || e.apellidos AS especialista_nombre,
      e.especialidad
    FROM citas c
    JOIN pacientes p ON p.id = c.paciente_id
    JOIN especialistas e ON e.id = c.especialista_id
    WHERE 1=1`;
  const params = [];
  if (fecha) {
    sql += ' AND c.fecha = ?';
    params.push(fecha);
  }
  if (desde) {
    sql += ' AND c.fecha >= ?';
    params.push(desde);
  }
  if (hasta) {
    sql += ' AND c.fecha <= ?';
    params.push(hasta);
  }
  if (proximas === '1') {
    const hoy = new Date().toISOString().slice(0, 10);
    sql += ` AND c.fecha >= ? AND c.estado IN ('programada','confirmada','reprogramada')`;
    params.push(hoy);
  }
  if (paciente_id) {
    sql += ' AND c.paciente_id = ?';
    params.push(paciente_id);
  }
  if (especialista_id) {
    sql += ' AND c.especialista_id = ?';
    params.push(especialista_id);
  }
  if (especialidad) {
    sql += ' AND e.especialidad = ?';
    params.push(especialidad);
  }
  sql += ' ORDER BY c.fecha ASC, c.hora ASC LIMIT 800';
  res.json(await db.prepare(sql).all(...params));
});

function normalizarHoraCita(hora) {
  const m = String(hora || '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return String(hora || '').slice(0, 5);
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

function duracionCita(minutos) {
  const n = Number(minutos);
  return n > 0 ? n : 30;
}

function finCita(hora, minutos) {
  return calcHoraFin(normalizarHoraCita(hora), duracionCita(minutos));
}

function mensajeCruceCita(row) {
  const dur = duracionCita(row.duracion_min);
  const ini = normalizarHoraCita(row.hora);
  const fin = finCita(ini, dur);
  return `Ese especialista ya tiene una cita de ${ini} a ${fin} (${dur} min). Puede agendar a partir de las ${fin}.`;
}

async function buscarCruceCita(especialistaId, fecha, hora, duracionMin, excludeId = null) {
  const rows = await db
    .prepare(
      `SELECT id, hora, duracion_min FROM citas
       WHERE especialista_id = ? AND fecha = ? AND estado <> 'cancelada'`
    )
    .all(especialistaId, fecha);
  const ini = normalizarHoraCita(hora);
  const fin = finCita(ini, duracionMin);
  return (
    rows.find((r) => {
      if (excludeId && String(r.id) === String(excludeId)) return false;
      return slotsOverlap(ini, fin, normalizarHoraCita(r.hora), finCita(r.hora, r.duracion_min));
    }) || null
  );
}

function errorHorarioOcupado(cruce) {
  const err = new Error('CITA_HORARIO_OCUPADO');
  err.detalle = mensajeCruceCita(cruce);
  return err;
}

router.post('/citas', async (req, res) => {
  const b = req.body || {};
  if (!b.paciente_id || !b.especialista_id || !b.fecha || !b.hora || !b.motivo) {
    return res.status(400).json({ error: 'Faltan campos obligatorios de la cita' });
  }

  const cfg = await loadConfigMap();
  const book = db.transaction(async () => {
    let tipoAtencion = b.tipo_atencion || null;
    let duracionMin = b.duracion_min != null ? Number(b.duracion_min) : null;
    if (b.slot_id) {
      const slot = await db.prepare('SELECT * FROM agenda_slots WHERE id = ?').get(b.slot_id);
      if (!slot || !slot.disponible) throw new Error('SLOT_NO_DISPONIBLE');
      tipoAtencion = (tipoAtencion ? tipoAtencionByCodigo(tipoAtencion) : tipoAtencionByCodigo(slot.tipo_atencion)).codigo;
      duracionMin = duracionMin || slot.duracion_min || duracionFromConfig(tipoAtencion, cfg);
    } else {
      tipoAtencion = tipoAtencionByCodigo(tipoAtencion || 'valoracion').codigo;
      duracionMin = duracionMin || duracionFromConfig(tipoAtencion, cfg);
    }
    const cruce = await buscarCruceCita(b.especialista_id, b.fecha, b.hora, duracionMin);
    if (cruce) throw errorHorarioOcupado(cruce);
    if (b.slot_id) {
      await db.prepare('UPDATE agenda_slots SET disponible = 0 WHERE id = ?').run(b.slot_id);
    }
    const info = await db
      .prepare(
        `INSERT INTO citas (paciente_id, especialista_id, slot_id, fecha, hora, motivo, tipo_atencion, duracion_min, estado, fecha_recordatorio)
         VALUES (?,?,?,?,?,?,?,?,?,?)`
      )
      .run(
        b.paciente_id,
        b.especialista_id,
        b.slot_id || null,
        b.fecha,
        b.hora,
        b.motivo,
        tipoAtencion,
        duracionMin,
        'programada',
        b.fecha_recordatorio || null
      );
    return info.lastInsertRowid;
  });

  try {
    const id = await book();
    const cita = await db
      .prepare(
        `SELECT c.*, p.nombres || ' ' || p.apellidos AS paciente_nombre,
          e.nombres || ' ' || e.apellidos AS especialista_nombre
         FROM citas c
         JOIN pacientes p ON p.id = c.paciente_id
         JOIN especialistas e ON e.id = c.especialista_id
         WHERE c.id = ?`
      )
      .get(id);
    res.status(201).json(cita);
  } catch (e) {
    if (e.message === 'SLOT_NO_DISPONIBLE') {
      return res.status(409).json({ error: 'El horario ya no está disponible' });
    }
    if (e.message === 'CITA_HORARIO_OCUPADO') {
      return res.status(409).json({ error: e.detalle || 'Ese horario se cruza con otra cita del especialista' });
    }
    throw e;
  }
});

async function getCitaDetalle(id) {
  return await db
    .prepare(
      `SELECT c.*,
        p.nombres || ' ' || p.apellidos AS paciente_nombre,
        p.numero_identificacion,
        p.telefono_movil,
        e.nombres || ' ' || e.apellidos AS especialista_nombre,
        e.especialidad
       FROM citas c
       JOIN pacientes p ON p.id = c.paciente_id
       JOIN especialistas e ON e.id = c.especialista_id
       WHERE c.id = ?`
    )
    .get(id);
}

router.patch('/citas/:id/estado', async (req, res) => {
  const { estado } = req.body || {};
  const permitidos = [
    'programada',
    'confirmada',
    'sala_espera',
    'en_consultorio',
    'completada',
    'cancelada',
    'reprogramada',
    'no_asistio'
  ];
  if (!permitidos.includes(estado)) {
    return res.status(400).json({ error: 'Estado inválido' });
  }
  const cita = await db.prepare('SELECT * FROM citas WHERE id = ?').get(req.params.id);
  if (!cita) return res.status(404).json({ error: 'Cita no encontrada' });

  const tx = db.transaction(async () => {
    await db.prepare('UPDATE citas SET estado = ? WHERE id = ?').run(estado, req.params.id);
    // Al cancelar, liberar la franja de agenda
    if (estado === 'cancelada' && cita.slot_id) {
      await db.prepare('UPDATE agenda_slots SET disponible = 1 WHERE id = ?').run(cita.slot_id);
    }
  });
  await tx();
  res.json(await getCitaDetalle(req.params.id));
});

router.put('/citas/:id', async (req, res) => {
  const b = req.body || {};
  const cita = await db.prepare('SELECT * FROM citas WHERE id = ?').get(req.params.id);
  if (!cita) return res.status(404).json({ error: 'Cita no encontrada' });
  if (cita.estado === 'cancelada') {
    return res.status(400).json({ error: 'No se puede reprogramar una cita cancelada' });
  }
  if (cita.estado === 'completada' || cita.estado === 'cumplida') {
    return res.status(400).json({ error: 'No se puede reprogramar una cita ya completada' });
  }

  const nuevaFecha = b.fecha || cita.fecha;
  const nuevaHora = b.hora || cita.hora;
  const nuevoMotivo = b.motivo != null ? b.motivo : cita.motivo;
  const nuevoSlotId = b.slot_id != null && b.slot_id !== '' ? Number(b.slot_id) : null;

  try {
    const tx = db.transaction(async () => {
      // Liberar franja anterior
      if (cita.slot_id) {
        await db.prepare('UPDATE agenda_slots SET disponible = 1 WHERE id = ?').run(cita.slot_id);
      }

      let slotFinal = null;
      let tipoAtencion = b.tipo_atencion != null ? tipoAtencionByCodigo(b.tipo_atencion).codigo : tipoAtencionByCodigo(cita.tipo_atencion).codigo;
      let duracionMin = b.duracion_min != null ? Number(b.duracion_min) : cita.duracion_min;
      if (nuevoSlotId) {
        const slot = await db.prepare('SELECT * FROM agenda_slots WHERE id = ?').get(nuevoSlotId);
        if (!slot || !slot.disponible) throw new Error('SLOT_NO_DISPONIBLE');
        await db.prepare('UPDATE agenda_slots SET disponible = 0 WHERE id = ?').run(nuevoSlotId);
        slotFinal = nuevoSlotId;
        tipoAtencion = tipoAtencionByCodigo(slot.tipo_atencion).codigo;
        duracionMin = slot.duracion_min || duracionMin;
      } else {
        // Buscar slot que coincida con especialista/fecha/hora en alguna agenda
        const slotMatch = await db
          .prepare(
            `SELECT s.id, s.tipo_atencion, s.duracion_min FROM agenda_slots s
             JOIN agendas a ON a.id = s.agenda_id
             WHERE a.especialista_id = ? AND s.fecha = ? AND s.hora = ? AND s.disponible = 1
             LIMIT 1`
          )
          .get(cita.especialista_id, nuevaFecha, nuevaHora);
        if (slotMatch) {
          await db.prepare('UPDATE agenda_slots SET disponible = 0 WHERE id = ?').run(slotMatch.id);
          slotFinal = slotMatch.id;
          tipoAtencion = tipoAtencionByCodigo(slotMatch.tipo_atencion).codigo;
          duracionMin = slotMatch.duracion_min || duracionMin;
        }
      }

      const cruce = await buscarCruceCita(
        cita.especialista_id,
        nuevaFecha,
        nuevaHora,
        duracionMin,
        cita.id
      );
      if (cruce) throw errorHorarioOcupado(cruce);

      await db.prepare(
        `UPDATE citas SET fecha = ?, hora = ?, motivo = ?, slot_id = ?, tipo_atencion = ?, duracion_min = ?,
          estado = 'reprogramada', fecha_recordatorio = ?
         WHERE id = ?`
      ).run(
        nuevaFecha,
        nuevaHora,
        nuevoMotivo,
        slotFinal,
        tipoAtencion,
        duracionMin,
        b.fecha_recordatorio !== undefined ? b.fecha_recordatorio || null : cita.fecha_recordatorio,
        req.params.id
      );
    });
    await tx();
    res.json(await getCitaDetalle(req.params.id));
  } catch (e) {
    if (e.message === 'SLOT_NO_DISPONIBLE') {
      return res.status(409).json({ error: 'El nuevo horario ya no está disponible' });
    }
    if (e.message === 'CITA_HORARIO_OCUPADO') {
      return res.status(409).json({ error: e.detalle || 'Ese horario se cruza con otra cita del especialista' });
    }
    throw e;
  }
});

router.delete('/citas/:id', async (req, res) => {
  const cita = await db.prepare('SELECT * FROM citas WHERE id = ?').get(req.params.id);
  if (!cita) return res.status(404).json({ error: 'Cita no encontrada' });
  if (['completada', 'cumplida', 'en_consultorio'].includes(cita.estado)) {
    return res.status(400).json({ error: 'No se puede eliminar una cita de un paciente que ya fue atendido' });
  }
  const historia = await db
    .prepare('SELECT id FROM historias_clinicas WHERE cita_id = ? LIMIT 1')
    .get(req.params.id);
  if (historia) {
    return res.status(400).json({
      error: 'No se puede eliminar la cita porque el paciente ya tiene historia clínica de esa atención'
    });
  }
  const tx = db.transaction(async () => {
    if (cita.slot_id) {
      await db.prepare('UPDATE agenda_slots SET disponible = 1 WHERE id = ?').run(cita.slot_id);
    }
    await db.prepare('DELETE FROM citas WHERE id = ?').run(req.params.id);
  });
  await tx();
  res.json({ ok: true });
});

router.post('/citas/:id/cancelar', async (req, res) => {
  req.body = { ...(req.body || {}), estado: 'cancelada' };
  // Reutilizar lógica vía redirect interno
  const cita = await db.prepare('SELECT * FROM citas WHERE id = ?').get(req.params.id);
  if (!cita) return res.status(404).json({ error: 'Cita no encontrada' });
  if (cita.estado === 'cancelada') {
    return res.status(400).json({ error: 'La cita ya está cancelada' });
  }
  const tx = db.transaction(async () => {
    await db.prepare(`UPDATE citas SET estado = 'cancelada' WHERE id = ?`).run(req.params.id);
    if (cita.slot_id) {
      await db.prepare('UPDATE agenda_slots SET disponible = 1 WHERE id = ?').run(cita.slot_id);
    }
  });
  await tx();
  res.json(await getCitaDetalle(req.params.id));
});

router.patch('/citas/:id/recordatorio', async (req, res) => {
  const cita = await db.prepare('SELECT * FROM citas WHERE id = ?').get(req.params.id);
  if (!cita) return res.status(404).json({ error: 'Cita no encontrada' });
  const enviado = req.body?.enviado ? 1 : 0;
  const fechaRec =
    req.body?.fecha_recordatorio !== undefined
      ? req.body.fecha_recordatorio || null
      : cita.fecha_recordatorio;
  await db
    .prepare('UPDATE citas SET recordatorio_enviado = ?, fecha_recordatorio = ? WHERE id = ?')
    .run(enviado, fechaRec, req.params.id);
  res.json(await getCitaDetalle(req.params.id));
});

/* ---------- Historias clínicas ---------- */
async function getHistoriaCompleta(id) {
  const h = await db
    .prepare(
      `SELECT h.*,
        p.nombres || ' ' || p.apellidos AS paciente_nombre,
        p.tipo_identificacion, p.numero_identificacion, p.fecha_nacimiento, p.sexo, p.rh, p.foto,
        p.ciudad, p.departamento, p.telefono_movil, p.eps_nombre, p.eps_codigo, p.tipo_afiliado,
        p.numero_autorizacion AS paciente_numero_autorizacion,
        e.nombres || ' ' || e.apellidos AS especialista_nombre, e.especialidad AS especialista_especialidad,
        e.registro_medico AS especialista_registro, e.documento_identificacion AS especialista_documento,
        e.firma_digital AS especialista_firma
       FROM historias_clinicas h
       JOIN pacientes p ON p.id = h.paciente_id
       LEFT JOIN especialistas e ON e.id = h.especialista_id
       WHERE h.id = ?`
    )
    .get(id);
  if (!h) return null;
  h.edad = calcularEdad(h.fecha_nacimiento);
  h.regimen_nombre = nombreRegimen(h.tipo_afiliado);
  try {
    h.anamnesis = typeof h.anamnesis === 'string' && h.anamnesis
      ? JSON.parse(h.anamnesis)
      : h.anamnesis || {};
  } catch {
    h.anamnesis = {};
  }
  h.dientes = await db
    .prepare('SELECT * FROM odontograma_dientes WHERE historia_id = ? ORDER BY numero_diente')
    .all(id);
  h.formulas = await db.prepare('SELECT * FROM formulas_medicas WHERE historia_id = ?').all(id);
  h.ordenes = await db.prepare('SELECT * FROM ordenes_laboratorio WHERE historia_id = ?').all(id);
  h.incapacidades = await db.prepare('SELECT * FROM incapacidades WHERE historia_id = ?').all(id);
  h.endodoncias = await db.prepare('SELECT * FROM endodoncias WHERE historia_id = ?').all(id);
  h.periodontograma = await db
    .prepare('SELECT * FROM periodontograma WHERE historia_id = ? ORDER BY numero_diente')
    .all(id);
  h.remisiones = await db
    .prepare('SELECT * FROM remisiones WHERE historia_id = ? ORDER BY id DESC')
    .all(id);
  h.contrareferencias = await db
    .prepare('SELECT * FROM contrareferencias WHERE historia_id = ? ORDER BY id DESC')
    .all(id);
  h.sesion_procedimientos = await db
    .prepare('SELECT * FROM sesion_procedimientos WHERE historia_id = ? ORDER BY orden, id')
    .all(id);
  h.cups_asignados = await db
    .prepare(
      `SELECT 'Sesión' AS origen, h2.fecha, s.cups_codigo, s.descripcion, s.cantidad, s.diente, NULL AS factura_numero
       FROM sesion_procedimientos s
       JOIN historias_clinicas h2 ON h2.id = s.historia_id
       WHERE h2.paciente_id = ?
       UNION ALL
       SELECT 'Factura', f.fecha, i.cups_codigo, i.descripcion, i.cantidad, i.diente, f.numero
       FROM factura_items i
       JOIN facturas f ON f.id = i.factura_id
       WHERE f.paciente_id = ?
       ORDER BY fecha, cups_codigo`
    )
    .all(h.paciente_id, h.paciente_id);
  return h;
}

router.get('/historias', async (req, res) => {
  const { paciente_id } = req.query;
  if (!paciente_id) return res.status(400).json({ error: 'paciente_id requerido' });
  const rows = await db
    .prepare(
      `SELECT h.id, h.fecha, h.motivo_consulta, h.tipo_odontograma, h.estado,
        h.anamnesis, h.enfermedad_actual, h.antecedentes,
        e.nombres || ' ' || e.apellidos AS especialista_nombre
       FROM historias_clinicas h
       LEFT JOIN especialistas e ON e.id = h.especialista_id
       WHERE h.paciente_id = ?
       ORDER BY h.fecha DESC, h.id DESC
       LIMIT 200`
    )
    .all(paciente_id);
  res.json(rows);
});

router.get('/historias/:id', async (req, res) => {
  const h = await getHistoriaCompleta(req.params.id);
  if (!h) return res.status(404).json({ error: 'Historia no encontrada' });
  res.json(h);
});

function catalogoDientes(tipo) {
  if (tipo === 'nino') return DIENTES_NINO;
  if (tipo === 'adolescente') return DIENTES_ADOLESCENTE;
  return DIENTES_ADULTO;
}

async function copiarHallazgosPrevios(pacienteId, historiaId) {
  const previaPerio = await db
    .prepare(
      `SELECT h.id, h.tipo_odontograma
       FROM historias_clinicas h
       WHERE h.paciente_id = ? AND h.id <> ?
         AND EXISTS (SELECT 1 FROM periodontograma p WHERE p.historia_id = h.id)
       ORDER BY h.fecha DESC, h.id DESC
       LIMIT 1`
    )
    .get(pacienteId, historiaId);

  if (previaPerio) {
    await db
      .prepare(
        `INSERT INTO periodontograma
         (historia_id, numero_diente, pv_md, pv_c, pv_di, pl_md, pl_c, pl_di,
          sangrado, placa, recesion, movilidad, furca, observaciones)
         SELECT ?, numero_diente, pv_md, pv_c, pv_di, pl_md, pl_c, pl_di,
          sangrado, placa, recesion, movilidad, furca, observaciones
         FROM periodontograma WHERE historia_id = ?`
      )
      .run(historiaId, previaPerio.id);
  }

  const historia = await db
    .prepare('SELECT tipo_odontograma FROM historias_clinicas WHERE id = ?')
    .get(historiaId);
  const catalogo = catalogoDientes(historia?.tipo_odontograma);
  const permitidos = new Set(catalogo.map((n) => String(n)));
  const existentes = new Set(
    (await db.prepare('SELECT numero_diente FROM odontograma_dientes WHERE historia_id = ?').all(historiaId)).map(
      (r) => String(r.numero_diente)
    )
  );
  const yaEstaban = new Set(existentes);

  const previaOdonto = await db
    .prepare(
      `SELECT h.id
       FROM historias_clinicas h
       WHERE h.paciente_id = ? AND h.id <> ?
         AND EXISTS (SELECT 1 FROM odontograma_dientes d WHERE d.historia_id = h.id)
       ORDER BY h.fecha DESC, h.id DESC
       LIMIT 1`
    )
    .get(pacienteId, historiaId);

  if (previaOdonto) {
    const previos = await db
      .prepare(
        `SELECT numero_diente, superficie, condicion, diagnostico, diagnostico_cie, tratamiento, observaciones
         FROM odontograma_dientes WHERE historia_id = ?`
      )
      .all(previaOdonto.id);
    const copiar = await db.prepare(
      `INSERT INTO odontograma_dientes
       (historia_id, numero_diente, superficie, condicion, diagnostico, diagnostico_cie, tratamiento, observaciones)
       VALUES (?,?,?,?,?,?,?,?)`
    );
    for (const d of previos) {
      const numero = String(d.numero_diente);
      if (!permitidos.has(numero) || yaEstaban.has(numero)) continue;
      await copiar.run(
        historiaId,
        d.numero_diente,
        d.superficie || null,
        d.condicion || null,
        d.diagnostico || null,
        d.diagnostico_cie || null,
        d.tratamiento || null,
        d.observaciones || null
      );
      existentes.add(numero);
    }
  }

  const ins = await db.prepare(
    `INSERT INTO odontograma_dientes
     (historia_id, numero_diente, condicion)
     VALUES (?,?,?)`
  );
  for (const numero of catalogo) {
    if (existentes.has(String(numero))) continue;
    await ins.run(historiaId, numero, 'Sano');
  }
}

router.post('/historias', async (req, res) => {
  const b = req.body || {};
  if (!b.paciente_id || !b.fecha) {
    return res.status(400).json({ error: 'paciente_id y fecha son obligatorios' });
  }
  const edad = calcularEdad(
    (await db.prepare('SELECT fecha_nacimiento FROM pacientes WHERE id = ?').get(b.paciente_id))
      ?.fecha_nacimiento
  );
  const tipoOd = b.tipo_odontograma || tipoOdontogramaPorEdad(edad);

  const info = await db
    .prepare(
      `INSERT INTO historias_clinicas (
        paciente_id, cita_id, especialista_id, fecha, motivo_consulta, enfermedad_actual,
        antecedentes, examen_estomatologico, plan_tratamiento, diagnostico, diagnostico_cie,
        observaciones, anamnesis, numero_autorizacion, tipo_odontograma
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    )
    .run(
      b.paciente_id,
      b.cita_id || null,
      b.especialista_id || null,
      b.fecha,
      b.motivo_consulta || null,
      b.enfermedad_actual || null,
      b.antecedentes || null,
      b.examen_estomatologico || null,
      b.plan_tratamiento || null,
      b.diagnostico || null,
      b.diagnostico_cie || null,
      b.observaciones || null,
      typeof b.anamnesis === 'string' ? b.anamnesis : JSON.stringify(b.anamnesis || {}),
      String(b.numero_autorizacion || '').trim() || null,
      tipoOd
    );
  await copiarHallazgosPrevios(b.paciente_id, info.lastInsertRowid);
  res.status(201).json(await getHistoriaCompleta(info.lastInsertRowid));
});

router.put('/historias/:id', async (req, res) => {
  const check = await assertHistoriaEditable(req.params.id);
  if (!check.ok) return res.status(check.status).json({ error: check.error });
  const b = req.body || {};
  if (!String(b.numero_autorizacion || '').trim()) {
    return res.status(400).json({ error: 'El número de autorización es obligatorio en cada consulta' });
  }
  await db.prepare(
    `UPDATE historias_clinicas SET
      especialista_id=?, fecha=?, motivo_consulta=?, enfermedad_actual=?, antecedentes=?,
      examen_estomatologico=?, plan_tratamiento=?, diagnostico=?, diagnostico_cie=?,
      observaciones=?, anamnesis=?, numero_autorizacion=?, tipo_odontograma=?,
      updated_at=datetime('now','localtime')
     WHERE id=?`
  ).run(
    b.especialista_id || null,
    b.fecha,
    b.motivo_consulta || null,
    b.enfermedad_actual || null,
    b.antecedentes || null,
    b.examen_estomatologico || null,
    b.plan_tratamiento || null,
    b.diagnostico || null,
    b.diagnostico_cie || null,
    b.observaciones || null,
    typeof b.anamnesis === 'string' ? b.anamnesis : JSON.stringify(b.anamnesis || {}),
    String(b.numero_autorizacion || '').trim(),
    b.tipo_odontograma || 'adulto',
    req.params.id
  );
  res.json(await getHistoriaCompleta(req.params.id));
});

/* Odontograma / diagnóstico por diente */
router.put('/historias/:id/odontograma', async (req, res) => {
  const check = await assertHistoriaEditable(req.params.id);
  if (!check.ok) return res.status(check.status).json({ error: check.error });
  const dientes = req.body?.dientes || [];
  const tx = db.transaction(async () => {
    await db.prepare('DELETE FROM odontograma_dientes WHERE historia_id = ?').run(req.params.id);
    const ins = await db.prepare(
      `INSERT INTO odontograma_dientes
       (historia_id, numero_diente, superficie, condicion, diagnostico, diagnostico_cie, tratamiento, observaciones)
       VALUES (?,?,?,?,?,?,?,?)`
    );
    for (const d of dientes) {
      await ins.run(
        req.params.id,
        d.numero_diente,
        d.superficie || null,
        d.condicion || null,
        d.diagnostico || null,
        d.diagnostico_cie || null,
        d.tratamiento || null,
        d.observaciones || null
      );
    }
  });
  await tx();
  res.json(await getHistoriaCompleta(req.params.id));
});

/* Fórmula médica */
router.post('/historias/:id/formulas', async (req, res) => {
  const check = await assertHistoriaEditable(req.params.id);
  if (!check.ok) return res.status(check.status).json({ error: check.error });
  const b = req.body || {};
  const meds = typeof b.medicamentos === 'string' ? b.medicamentos : JSON.stringify(b.medicamentos || []);
  const info = await db
    .prepare(
      `INSERT INTO formulas_medicas (historia_id, fecha, medicamentos, indicaciones) VALUES (?,?,?,?)`
    )
    .run(req.params.id, b.fecha || new Date().toISOString().slice(0, 10), meds, b.indicaciones || null);
  res.status(201).json(await db.prepare('SELECT * FROM formulas_medicas WHERE id = ?').get(info.lastInsertRowid));
});

/* Laboratorios / imágenes */
router.post('/historias/:id/ordenes', async (req, res) => {
  const check = await assertHistoriaEditable(req.params.id);
  if (!check.ok) return res.status(check.status).json({ error: check.error });
  const b = req.body || {};
  if (!b.tipo || !b.examenes) return res.status(400).json({ error: 'tipo y examenes requeridos' });
  const examenes =
    typeof b.examenes === 'string'
      ? b.examenes
      : Array.isArray(b.examenes)
        ? b.examenes.join('\n')
        : JSON.stringify(b.examenes);
  const info = await db
    .prepare(
      `INSERT INTO ordenes_laboratorio
       (historia_id, fecha, tipo, examenes, indicaciones, diagnostico, diagnostico_cie, prioridad)
       VALUES (?,?,?,?,?,?,?,?)`
    )
    .run(
      req.params.id,
      b.fecha || new Date().toISOString().slice(0, 10),
      b.tipo,
      examenes,
      b.indicaciones || null,
      b.diagnostico || null,
      b.diagnostico_cie || null,
      b.prioridad || 'Rutina'
    );
  res.status(201).json(await db.prepare('SELECT * FROM ordenes_laboratorio WHERE id = ?').get(info.lastInsertRowid));
});

router.patch('/historias/:id/ordenes/:ordenId', async (req, res) => {
  const check = await assertHistoriaEditable(req.params.id);
  if (!check.ok) return res.status(check.status).json({ error: check.error });
  const b = req.body || {};
  const row = await db
    .prepare('SELECT * FROM ordenes_laboratorio WHERE id = ? AND historia_id = ?')
    .get(req.params.ordenId, req.params.id);
  if (!row) return res.status(404).json({ error: 'Orden no encontrada' });
  await db
    .prepare(
      `UPDATE ordenes_laboratorio
       SET lectura = ?, impresion_diagnostica = ?
       WHERE id = ?`
    )
    .run(b.lectura ?? row.lectura, b.impresion_diagnostica ?? row.impresion_diagnostica, req.params.ordenId);
  res.json(await db.prepare('SELECT * FROM ordenes_laboratorio WHERE id = ?').get(req.params.ordenId));
});

/* Incapacidad */
router.post('/historias/:id/incapacidades', async (req, res) => {
  const check = await assertHistoriaEditable(req.params.id);
  if (!check.ok) return res.status(check.status).json({ error: check.error });
  const b = req.body || {};
  if (!b.fecha_inicio || !b.fecha_fin || b.dias == null) {
    return res.status(400).json({ error: 'fecha_inicio, fecha_fin y dias requeridos' });
  }
  const info = await db
    .prepare(
      `INSERT INTO incapacidades
       (historia_id, fecha_inicio, fecha_fin, dias, diagnostico, diagnostico_cie, observaciones)
       VALUES (?,?,?,?,?,?,?)`
    )
    .run(
      req.params.id,
      b.fecha_inicio,
      b.fecha_fin,
      b.dias,
      b.diagnostico || null,
      b.diagnostico_cie || null,
      b.observaciones || null
    );
  res.status(201).json(await db.prepare('SELECT * FROM incapacidades WHERE id = ?').get(info.lastInsertRowid));
});

/* Endodoncia */
router.post('/historias/:id/endodoncias', async (req, res) => {
  const check = await assertHistoriaEditable(req.params.id);
  if (!check.ok) return res.status(check.status).json({ error: check.error });
  const b = req.body || {};
  if (!b.diente) return res.status(400).json({ error: 'diente requerido' });
  const info = await db
    .prepare(
      `INSERT INTO endodoncias
       (historia_id, diente, diagnostico, plan_tratamiento, preparacion_biomecanica,
        longitud_trabajo, instrumental, irrigacion, obturacion, sesiones)
       VALUES (?,?,?,?,?,?,?,?,?,?)`
    )
    .run(
      req.params.id,
      b.diente,
      b.diagnostico || null,
      b.plan_tratamiento || null,
      b.preparacion_biomecanica || null,
      b.longitud_trabajo || null,
      b.instrumental || null,
      b.irrigacion || null,
      b.obturacion || null,
      b.sesiones ? JSON.stringify(b.sesiones) : null
    );
  res.status(201).json(await db.prepare('SELECT * FROM endodoncias WHERE id = ?').get(info.lastInsertRowid));
});

router.put('/endodoncias/:id', async (req, res) => {
  const endo = await db.prepare('SELECT historia_id FROM endodoncias WHERE id = ?').get(req.params.id);
  if (!endo) return res.status(404).json({ error: 'Registro no encontrado' });
  const check = await assertHistoriaEditable(endo.historia_id);
  if (!check.ok) return res.status(check.status).json({ error: check.error });
  const b = req.body || {};
  await db.prepare(
    `UPDATE endodoncias SET
      diente=?, diagnostico=?, plan_tratamiento=?, preparacion_biomecanica=?,
      longitud_trabajo=?, instrumental=?, irrigacion=?, obturacion=?, sesiones=?,
      updated_at=datetime('now','localtime')
     WHERE id=?`
  ).run(
    b.diente,
    b.diagnostico || null,
    b.plan_tratamiento || null,
    b.preparacion_biomecanica || null,
    b.longitud_trabajo || null,
    b.instrumental || null,
    b.irrigacion || null,
    b.obturacion || null,
    b.sesiones ? JSON.stringify(b.sesiones) : null,
    req.params.id
  );
  res.json(await db.prepare('SELECT * FROM endodoncias WHERE id = ?').get(req.params.id));
});

/* Periodontograma */
router.put('/historias/:id/periodontograma', async (req, res) => {
  const check = await assertHistoriaEditable(req.params.id);
  if (!check.ok) return res.status(check.status).json({ error: check.error });
  const dientes = req.body?.dientes || [];
  const tx = db.transaction(async () => {
    await db.prepare('DELETE FROM periodontograma WHERE historia_id = ?').run(req.params.id);
    const ins = await db.prepare(
      `INSERT INTO periodontograma
       (historia_id, numero_diente, pv_md, pv_c, pv_di, pl_md, pl_c, pl_di,
        sangrado, placa, recesion, movilidad, furca, observaciones)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    );
    for (const d of dientes) {
      if (!d.numero_diente) continue;
      await ins.run(
        req.params.id,
        d.numero_diente,
        d.pv_md ?? null,
        d.pv_c ?? null,
        d.pv_di ?? null,
        d.pl_md ?? null,
        d.pl_c ?? null,
        d.pl_di ?? null,
        d.sangrado || null,
        d.placa || null,
        d.recesion ?? null,
        d.movilidad ?? null,
        d.furca ?? null,
        d.observaciones || null
      );
    }
  });
  await tx();
  res.json(await getHistoriaCompleta(req.params.id));
});

/* Referencias (remisiones) */
router.post('/historias/:id/remisiones', async (req, res) => {
  const check = await assertHistoriaEditable(req.params.id);
  if (!check.ok) return res.status(check.status).json({ error: check.error });
  const b = req.body || {};
  if (!b.especialidad_destino || !b.motivo) {
    return res.status(400).json({ error: 'especialidad_destino y motivo son obligatorios' });
  }
  const info = await db
    .prepare(
      `INSERT INTO remisiones
       (historia_id, fecha, especialidad_destino, motivo, diagnostico, diagnostico_cie, hallazgos, urgencia)
       VALUES (?,?,?,?,?,?,?,?)`
    )
    .run(
      req.params.id,
      b.fecha || new Date().toISOString().slice(0, 10),
      b.especialidad_destino,
      b.motivo,
      b.diagnostico || null,
      b.diagnostico_cie || null,
      b.hallazgos || null,
      b.urgencia || 'Rutina'
    );
  res.status(201).json(await db.prepare('SELECT * FROM remisiones WHERE id = ?').get(info.lastInsertRowid));
});

router.put('/historias/:id/remisiones/:remisionId', async (req, res) => {
  const check = await assertHistoriaEditable(req.params.id);
  if (!check.ok) return res.status(check.status).json({ error: check.error });
  const b = req.body || {};
  if (!b.especialidad_destino || !b.motivo) {
    return res.status(400).json({ error: 'especialidad_destino y motivo son obligatorios' });
  }
  const row = await db
    .prepare('SELECT id FROM remisiones WHERE id = ? AND historia_id = ?')
    .get(req.params.remisionId, req.params.id);
  if (!row) return res.status(404).json({ error: 'Referencia no encontrada' });
  await db
    .prepare(
      `UPDATE remisiones SET
        fecha = ?, especialidad_destino = ?, motivo = ?, diagnostico = ?,
        diagnostico_cie = ?, hallazgos = ?, urgencia = ?
       WHERE id = ? AND historia_id = ?`
    )
    .run(
      b.fecha || new Date().toISOString().slice(0, 10),
      b.especialidad_destino,
      b.motivo,
      b.diagnostico || null,
      b.diagnostico_cie || null,
      b.hallazgos || null,
      b.urgencia || 'Rutina',
      req.params.remisionId,
      req.params.id
    );
  res.json(await db.prepare('SELECT * FROM remisiones WHERE id = ?').get(req.params.remisionId));
});

/* Contra-referencias */
router.post('/historias/:id/contrareferencias', async (req, res) => {
  const check = await assertHistoriaEditable(req.params.id);
  if (!check.ok) return res.status(check.status).json({ error: check.error });
  const b = req.body || {};
  if (!b.especialidad_origen) {
    return res.status(400).json({ error: 'especialidad_origen es obligatorio' });
  }
  const info = await db
    .prepare(
      `INSERT INTO contrareferencias
       (historia_id, referencia_id, fecha, especialidad_origen, resumen_atencion,
        diagnostico, diagnostico_cie, tratamiento_realizado, recomendaciones)
       VALUES (?,?,?,?,?,?,?,?,?)`
    )
    .run(
      req.params.id,
      b.referencia_id || null,
      b.fecha || new Date().toISOString().slice(0, 10),
      b.especialidad_origen,
      b.resumen_atencion || '',
      b.diagnostico || null,
      b.diagnostico_cie || null,
      b.tratamiento_realizado || null,
      b.recomendaciones || null
    );
  res.status(201).json(await db.prepare('SELECT * FROM contrareferencias WHERE id = ?').get(info.lastInsertRowid));
});

router.post('/historias/:id/cerrar', async (req, res) => {
  const h = await db.prepare('SELECT id, estado FROM historias_clinicas WHERE id = ?').get(req.params.id);
  if (!h) return res.status(404).json({ error: 'Historia no encontrada' });
  if (h.estado === 'cerrada') return res.status(400).json({ error: 'La historia ya está cerrada' });
  await db
    .prepare(
      `UPDATE historias_clinicas SET estado = 'cerrada', fecha_cierre = NOW(), cerrada_por = ? WHERE id = ?`
    )
    .run(req.user.id, req.params.id);
  res.json(await getHistoriaCompleta(req.params.id));
});

router.post('/historias/:id/reabrir', requireRole('admin'), async (req, res) => {
  const h = await db.prepare('SELECT id, estado FROM historias_clinicas WHERE id = ?').get(req.params.id);
  if (!h) return res.status(404).json({ error: 'Historia no encontrada' });
  if (h.estado !== 'cerrada') return res.status(400).json({ error: 'La historia no está cerrada' });
  await db
    .prepare(
      `UPDATE historias_clinicas SET estado = 'abierta', fecha_cierre = NULL, cerrada_por = NULL WHERE id = ?`
    )
    .run(req.params.id);
  res.json(await getHistoriaCompleta(req.params.id));
});

/* Sesión clínica: varios procedimientos CUPS en una atención */
router.put('/historias/:id/sesion-procedimientos', async (req, res) => {
  const check = await assertHistoriaEditable(req.params.id);
  if (!check.ok) return res.status(check.status).json({ error: check.error });
  const items = req.body?.items || [];
  const tx = db.transaction(async () => {
    await db.prepare('DELETE FROM sesion_procedimientos WHERE historia_id = ?').run(req.params.id);
    const ins = await db.prepare(
      `INSERT INTO sesion_procedimientos
       (historia_id, cups_codigo, descripcion, diente, cantidad, paquete_id, valor_unitario, numero_autorizacion, orden)
       VALUES (?,?,?,?,?,?,?,?,?)`
    );
    const getTarifa = await loadTarifaFn();
    for (const [idx, it] of items.entries()) {
      if (!it.cups_codigo) continue;
      const autorizacion = String(it.numero_autorizacion || '').trim();
      if (!autorizacion) throw new Error('FALTA_AUTORIZACION');
      const valor =
        it.valor_unitario != null ? Number(it.valor_unitario) : getTarifa(it.cups_codigo);
      await ins.run(
        req.params.id,
        it.cups_codigo,
        it.descripcion || it.cups_codigo,
        it.diente || null,
        Number(it.cantidad) || 1,
        it.paquete_id || null,
        valor,
        autorizacion,
        it.orden != null ? Number(it.orden) : idx
      );
    }
  });
  try {
    await tx();
  } catch (e) {
    if (e.message === 'FALTA_AUTORIZACION') {
      return res.status(400).json({ error: 'Cada procedimiento de la sesión debe tener número de autorización' });
    }
    throw e;
  }
  res.json(await getHistoriaCompleta(req.params.id));
});

router.post('/historias/:id/sesion-procedimientos/paquete/:paqueteId', async (req, res) => {
  const check = await assertHistoriaEditable(req.params.id);
  if (!check.ok) return res.status(check.status).json({ error: check.error });
  const paquete = await getPaquete(req.params.paqueteId);
  if (!paquete) return res.status(404).json({ error: 'Paquete no encontrado' });
  const historiaAut = await db
    .prepare('SELECT numero_autorizacion FROM historias_clinicas WHERE id = ?')
    .get(req.params.id);
  const autorizacion = String(historiaAut?.numero_autorizacion || '').trim();
  if (!autorizacion) {
    return res.status(400).json({
      error: 'Registre el número de autorización en la historia clínica antes de agregar el paquete'
    });
  }
  const maxRow = await db
    .prepare('SELECT COALESCE(MAX(orden), -1) AS m FROM sesion_procedimientos WHERE historia_id = ?')
    .get(req.params.id);
  const maxOrden = Number(maxRow?.m ?? -1) + 1;
  const ins = await db.prepare(
    `INSERT INTO sesion_procedimientos
     (historia_id, cups_codigo, descripcion, diente, cantidad, paquete_id, valor_unitario, numero_autorizacion, orden)
     VALUES (?,?,?,?,?,?,?,?,?)`
  );
  const getTarifa = await loadTarifaFn();
  const tx = db.transaction(async () => {
    for (const [idx, it] of paquete.items.entries()) {
      const valor = getTarifa(it.cups_codigo);
      await ins.run(
        req.params.id,
        it.cups_codigo,
        it.nombre || it.cups_codigo,
        null,
        it.cantidad || 1,
        paquete.id,
        valor,
        autorizacion,
        maxOrden + idx
      );
    }
  });
  await tx();
  res.json(await getHistoriaCompleta(req.params.id));
});

/* ---------- Paquetes de servicios ---------- */
async function getPaquete(id) {
  const p = await db.prepare('SELECT * FROM paquetes_servicios WHERE id = ?').get(id);
  if (!p) return null;
  p.items = await db
    .prepare(
      `SELECT pi.*, ct.nombre
       FROM paquete_items pi
       LEFT JOIN cups_tarifas ct ON ct.codigo = pi.cups_codigo
       WHERE pi.paquete_id = ?
       ORDER BY pi.id`
    )
    .all(id);
  return p;
}

router.get('/paquetes', async (_req, res) => {
  const rows = await db
    .prepare('SELECT * FROM paquetes_servicios WHERE activo = 1 ORDER BY nombre')
    .all();
  res.json(await Promise.all(rows.map((r) => getPaquete(r.id))));
});

router.get('/paquetes/:id', async (req, res) => {
  const p = await getPaquete(req.params.id);
  if (!p) return res.status(404).json({ error: 'Paquete no encontrado' });
  res.json(p);
});

router.post('/paquetes', async (req, res) => {
  const b = req.body || {};
  if (!b.codigo || !b.nombre) {
    return res.status(400).json({ error: 'codigo y nombre son obligatorios' });
  }
  const items = Array.isArray(b.items) ? b.items : [];
  if (!items.length) {
    return res.status(400).json({ error: 'El paquete debe incluir al menos un CUPS' });
  }
  try {
    const info = await db
      .prepare(
        `INSERT INTO paquetes_servicios (codigo, nombre, descripcion, activo) VALUES (?,?,?,1)`
      )
      .run(b.codigo, b.nombre, b.descripcion || null);
    const ins = await db.prepare(
      `INSERT INTO paquete_items (paquete_id, cups_codigo, cantidad) VALUES (?,?,?)`
    );
    for (const it of items) {
      if (!it.cups_codigo) continue;
      await ins.run(info.lastInsertRowid, it.cups_codigo, Number(it.cantidad) || 1);
    }
    res.status(201).json(await getPaquete(info.lastInsertRowid));
  } catch (e) {
    if (isUniqueError(e)) {
      return res.status(400).json({ error: 'Ya existe un paquete con ese código' });
    }
    throw e;
  }
});

router.put('/paquetes/:id', async (req, res) => {
  const b = req.body || {};
  const existing = await db.prepare('SELECT id FROM paquetes_servicios WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Paquete no encontrado' });
  await db.prepare(
    `UPDATE paquetes_servicios SET
      codigo = COALESCE(?, codigo),
      nombre = COALESCE(?, nombre),
      descripcion = COALESCE(?, descripcion),
      activo = COALESCE(?, activo)
     WHERE id = ?`
  ).run(
    b.codigo ?? null,
    b.nombre ?? null,
    b.descripcion ?? null,
    b.activo != null ? Number(b.activo) : null,
    req.params.id
  );
  if (Array.isArray(b.items)) {
    const tx = db.transaction(async () => {
      await db.prepare('DELETE FROM paquete_items WHERE paquete_id = ?').run(req.params.id);
      const ins = await db.prepare(
        `INSERT INTO paquete_items (paquete_id, cups_codigo, cantidad) VALUES (?,?,?)`
      );
      for (const it of b.items) {
        if (!it.cups_codigo) continue;
        await ins.run(req.params.id, it.cups_codigo, Number(it.cantidad) || 1);
      }
    });
    await tx();
  }
  res.json(await getPaquete(req.params.id));
});

/* ---------- Facturación ---------- */
function formatFacturaNumero(prefijo, consecutivo) {
  return `${prefijo || 'FEV'}-${String(consecutivo).padStart(5, '0')}`;
}

async function guardarFacturaConsecutivo(consecutivo) {
  await db.prepare(
    `INSERT INTO configuracion (clave, valor) VALUES ('factura_consecutivo', ?)
     ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor`
  ).run(String(consecutivo));
}

async function nextFacturaNumero() {
  const cfg = Object.fromEntries(
    (await db.prepare('SELECT clave, valor FROM configuracion').all()).map((r) => [r.clave, r.valor])
  );
  const prefijo = cfg.factura_prefijo || 'FEV';
  const consecutivo = Number(cfg.factura_consecutivo || 1);
  const numero = formatFacturaNumero(prefijo, consecutivo);
  await guardarFacturaConsecutivo(consecutivo + 1);
  return numero;
}

async function numeroFacturaConsecutivoActual() {
  const cfg = Object.fromEntries(
    (await db.prepare('SELECT clave, valor FROM configuracion').all()).map((r) => [r.clave, r.valor])
  );
  const prefijo = cfg.factura_prefijo || 'FEV';
  const consecutivo = Number(cfg.factura_consecutivo || 1);
  return formatFacturaNumero(prefijo, consecutivo);
}

async function facturaDeReferencia({ facturaId, historiaIds }) {
  if (facturaId) {
    const factura = await db.prepare('SELECT * FROM facturas WHERE id = ?').get(facturaId);
    if (String(factura?.numero || '').trim()) return factura;
  }
  for (const hid of historiaIds || []) {
    const factura = await db
      .prepare('SELECT * FROM facturas WHERE historia_id = ? ORDER BY id DESC LIMIT 1')
      .get(hid);
    if (String(factura?.numero || '').trim()) return factura;
  }
  return null;
}

async function numeroRipsInicial(historiaIds) {
  for (const hid of historiaIds || []) {
    const id = Number(hid);
    if (!Number.isInteger(id) || id <= 0) continue;
    const row = await db
      .prepare(
        `SELECT num_factura FROM rips_exportaciones
         WHERE COALESCE(estado, 'generado') <> 'anulado'
           AND (historia_ids = ? OR historia_ids LIKE ? OR historia_ids LIKE ? OR historia_ids LIKE ?)
         ORDER BY id ASC
         LIMIT 1`
      )
      .get(`[${id}]`, `[${id},%`, `%,${id},%`, `%,${id}]`);
    const numero = String(row?.num_factura || '').trim();
    if (numero) return numero;
  }
  return '';
}

async function numeroFacturaYaAsignado({ numFactura, facturaId, historiaIds }) {
  const factura = await facturaDeReferencia({ facturaId, historiaIds });
  if (String(factura?.numero || '').trim()) {
    return { numero: String(factura.numero).trim(), factura, origen: 'factura' };
  }
  const previo = await numeroRipsInicial(historiaIds);
  if (previo) return { numero: previo, factura: null, origen: 'rips' };
  const explicito = String(numFactura || '').trim();
  if (explicito) return { numero: explicito, factura: null, origen: 'explicito' };
  return { numero: '', factura: null, origen: 'nuevo' };
}

async function confirmarConsecutivoUsado(numeroUsado) {
  const actual = await numeroFacturaConsecutivoActual();
  if (actual !== numeroUsado) return;
  const n = Number(String(numeroUsado).replace(/\D/g, ''));
  if (!Number.isInteger(n) || n < 1) return;
  await guardarFacturaConsecutivo(n + 1);
}

async function numeroParaNuevaFactura(historiaId) {
  const ya = await db.prepare('SELECT id FROM facturas WHERE historia_id = ? LIMIT 1').get(historiaId);
  if (!ya) {
    const reservado = await numeroRipsInicial([historiaId]);
    if (reservado) {
      const ocupado = await db.prepare('SELECT id FROM facturas WHERE numero = ?').get(reservado);
      if (!ocupado) return reservado;
    }
  }
  return nextFacturaNumero();
}

router.put('/facturas/consecutivo', async (req, res) => {
  const n = Number(req.body?.consecutivo);
  if (!Number.isInteger(n) || n < 1 || n > 999999999) {
    return res.status(400).json({ error: 'Indique un consecutivo entero mayor que cero' });
  }
  await guardarFacturaConsecutivo(n);
  const prefijoRow = await db.prepare("SELECT valor FROM configuracion WHERE clave = 'factura_prefijo'").get();
  const prefijo = prefijoRow?.valor || 'FEV';
  res.json({
    factura_consecutivo: String(n),
    proxima: formatFacturaNumero(prefijo, n)
  });
});

function pacienteCoincideEps(paciente, eps, epsNombre) {
  if (!eps) return true;
  if (!paciente) return false;
  if (String(paciente.eps_codigo || '') === eps) return true;
  const nombre = String(paciente.eps_nombre || '').trim().toUpperCase();
  const esperado = String(epsNombre || eps).trim().toUpperCase();
  return Boolean(nombre) && nombre === esperado;
}

async function lineasFacturasGeneradas(anio, mes, eps, epsNombre, yaIncluidas) {
  const exportaciones = await db
    .prepare(
      `SELECT id, num_factura, fecha_generacion, contenido_json
       FROM rips_exportaciones
       WHERE COALESCE(estado, 'generado') <> 'anulado'
         AND YEAR(fecha_generacion) = ?
         AND MONTH(fecha_generacion) = ?
       ORDER BY id DESC`
    )
    .all(anio, mes);
  const numerosYa = new Set((yaIncluidas || []).map((r) => String(r.numero_factura || '').trim()).filter(Boolean));
  const vistas = new Set();
  const lineas = [];
  for (const exp of exportaciones) {
    const numero = String(exp.num_factura || '').trim();
    const clave = numero || `id:${exp.id}`;
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    if (numero && numerosYa.has(numero)) continue;
    let json;
    try {
      json = JSON.parse(exp.contenido_json);
    } catch {
      continue;
    }
    lineas.push(...lineasServiciosJson(json, exp.fecha_generacion, numero));
  }
  if (!lineas.length) return [];

  const documentos = [...new Set(lineas.map((l) => l.numero_identificacion).filter(Boolean))];
  const pacientes = new Map();
  if (documentos.length) {
    const marcas = documentos.map(() => '?').join(',');
    const rows = await db
      .prepare(
        `SELECT tipo_identificacion, numero_identificacion, tipo_afiliado, nombres, apellidos,
                fecha_nacimiento, sexo, ciudad, zona, eps_codigo, eps_nombre
         FROM pacientes WHERE numero_identificacion IN (${marcas})`
      )
      .all(...documentos);
    for (const p of rows) pacientes.set(String(p.numero_identificacion), p);
  }

  const codigos = [...new Set(lineas.map((l) => String(l.cups_codigo || '').trim()).filter(Boolean))];
  const nombresCups = new Map();
  if (codigos.length) {
    const marcas = codigos.map(() => '?').join(',');
    const rows = await db
      .prepare(`SELECT codigo, nombre FROM cups_tarifas WHERE codigo IN (${marcas})`)
      .all(...codigos);
    for (const c of rows) nombresCups.set(String(c.codigo), c.nombre);
  }

  return lineas
    .map((linea) => {
      const paciente = pacientes.get(linea.numero_identificacion);
      if (!pacienteCoincideEps(paciente, eps, epsNombre)) return null;
      return {
        ...linea,
        tipo_identificacion: paciente?.tipo_identificacion || linea.tipo_identificacion,
        tipo_afiliado: paciente?.tipo_afiliado || linea.tipo_afiliado,
        apellidos: paciente?.apellidos || '',
        nombres: paciente?.nombres || '',
        fecha_nacimiento: paciente?.fecha_nacimiento || linea.fecha_nacimiento,
        sexo: paciente?.sexo || linea.sexo,
        servicio: nombresCups.get(String(linea.cups_codigo || '').trim()) || linea.cups_codigo,
        ciudad: paciente?.ciudad || '',
        zona: paciente?.zona || ''
      };
    })
    .filter(Boolean);
}

router.get('/facturas/relacion-atenciones', async (req, res) => {
  const anio = Number(req.query.anio);
  const mes = Number(req.query.mes);
  const eps = String(req.query.eps || '').trim();
  if (!Number.isInteger(anio) || anio < 2000 || anio > 2100 || !Number.isInteger(mes) || mes < 1 || mes > 12) {
    return res.status(400).json({ error: 'Indique un año y un mes válidos' });
  }
  const epsRow = eps
    ? EPS_LIST.find((e) => e.codigo === eps || String(e.nombre).toUpperCase() === eps.toUpperCase())
    : null;
  const registros = await db
    .prepare(
      `SELECT
         COALESCE(h.fecha, f.fecha) AS fecha_atencion,
         p.tipo_identificacion,
         p.numero_identificacion,
         p.tipo_afiliado,
         COALESCE(
           (SELECT s.numero_autorizacion
            FROM sesion_procedimientos s
            WHERE s.historia_id = f.historia_id AND s.cups_codigo = i.cups_codigo
              AND s.numero_autorizacion IS NOT NULL AND TRIM(s.numero_autorizacion) <> ''
            ORDER BY s.orden, s.id
            LIMIT 1),
           NULLIF(TRIM(h.numero_autorizacion), ''),
           NULLIF(TRIM(p.numero_autorizacion), '')
         ) AS autorizacion,
         p.apellidos,
         p.nombres,
         p.fecha_nacimiento,
         p.sexo,
         i.cups_codigo,
         COALESCE(NULLIF(TRIM(i.descripcion), ''), ct.nombre, i.cups_codigo) AS servicio,
         i.cantidad,
         i.valor_unitario,
         f.numero AS numero_factura,
         h.diagnostico_cie,
         p.ciudad,
         p.zona,
         f.fecha AS fecha_factura
       FROM facturas f
       JOIN pacientes p ON p.id = f.paciente_id
       JOIN factura_items i ON i.factura_id = f.id
       LEFT JOIN historias_clinicas h ON h.id = f.historia_id
       LEFT JOIN cups_tarifas ct ON ct.codigo = i.cups_codigo
       WHERE YEAR(COALESCE(h.fecha, f.fecha)) = ?
         AND MONTH(COALESCE(h.fecha, f.fecha)) = ?
         AND (? = '' OR p.eps_codigo = ? OR UPPER(TRIM(p.eps_nombre)) = UPPER(?))
       ORDER BY COALESCE(h.fecha, f.fecha), f.id, i.id`
    )
    .all(anio, mes, eps, eps, epsRow?.nombre || eps);
  const desdeJson = await lineasFacturasGeneradas(anio, mes, eps, epsRow?.nombre || eps, registros);
  const registrosMes = [...registros, ...desdeJson].sort((a, b) => {
    const fecha = String(a.fecha_atencion || '').localeCompare(String(b.fecha_atencion || ''));
    if (fecha) return fecha;
    return String(a.numero_factura || '').localeCompare(String(b.numero_factura || ''));
  });
  const buffer = libroRelacion({
    epsNombre: eps ? epsRow?.nombre || eps : 'TODAS LAS EPS',
    anio,
    mes,
    registros: registrosMes
  });
  const mesTxt = String(mes).padStart(2, '0');
  const epsArchivo = String(epsRow?.nombre || eps || 'TODAS').replace(/[^\w]+/g, '_');
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="Relacion_${epsArchivo}_${anio}-${mesTxt}.xlsx"`
  );
  res.send(buffer);
});

router.get('/facturas', async (req, res) => {
  const { paciente_id, historia_id } = req.query;
  let sql = `SELECT f.id, f.numero, f.paciente_id, f.historia_id, f.fecha, f.total, f.estado,
             p.nombres || ' ' || p.apellidos AS paciente_nombre, p.numero_identificacion,
             p.tipo_identificacion, p.tipo_afiliado, p.telefono_movil, p.ciudad, p.nombres, p.apellidos,
             (SELECT r.id FROM rips_exportaciones r
              WHERE r.num_factura = f.numero AND COALESCE(r.estado, 'generado') <> 'anulado'
              ORDER BY r.id DESC LIMIT 1) AS rips_export_id
             FROM facturas f JOIN pacientes p ON p.id = f.paciente_id WHERE 1=1`;
  const params = [];
  if (paciente_id) {
    sql += ' AND f.paciente_id = ?';
    params.push(paciente_id);
  }
  if (historia_id) {
    sql += ' AND f.historia_id = ?';
    params.push(historia_id);
  }
  sql += ' ORDER BY f.id DESC LIMIT 100';
  res.json(await db.prepare(sql).all(...params));
});

router.get('/facturas/:id', async (req, res) => {
  const f = await db
    .prepare(
      `SELECT f.*, p.nombres || ' ' || p.apellidos AS paciente_nombre, p.numero_identificacion,
        p.tipo_identificacion, p.eps_nombre, p.tipo_afiliado, p.telefono_movil, p.ciudad,
        p.nombres, p.apellidos, p.departamento
       FROM facturas f JOIN pacientes p ON p.id = f.paciente_id WHERE f.id = ?`
    )
    .get(req.params.id);
  if (!f) return res.status(404).json({ error: 'Factura no encontrada' });
  f.items = await db.prepare('SELECT * FROM factura_items WHERE factura_id = ?').all(f.id);
  res.json(f);
});

router.post('/facturas/desde-historia/:historiaId', async (req, res) => {
  const historia = await getHistoriaCompleta(req.params.historiaId);
  if (!historia) return res.status(404).json({ error: 'Historia no encontrada' });
  const paciente = await db.prepare('SELECT * FROM pacientes WHERE id = ?').get(historia.paciente_id);
  const itemsBody = req.body?.items;

  const getTarifa = await loadTarifaFn();
  let items = [];
  if (Array.isArray(itemsBody) && itemsBody.length) {
    items = itemsBody.map((it) => {
      const valor = Number(it.valor_unitario ?? getTarifa(it.cups_codigo));
      const cantidad = Number(it.cantidad) || 1;
      return {
        cups_codigo: it.cups_codigo,
        descripcion: it.descripcion || it.cups_codigo,
        diente: it.diente || null,
        cantidad,
        valor_unitario: valor,
        valor_total: valor * cantidad
      };
    });
  } else {
    const sesion = historia.sesion_procedimientos || [];
    if (sesion.length) {
      for (const it of sesion) {
        const cantidad = Number(it.cantidad) || 1;
        const valor = Number(it.valor_unitario ?? getTarifa(it.cups_codigo));
        items.push({
          cups_codigo: it.cups_codigo,
          descripcion: it.descripcion || it.cups_codigo,
          diente: it.diente || null,
          cantidad,
          valor_unitario: valor,
          valor_total: valor * cantidad
        });
      }
    } else {
      const consultaValor = getTarifa('890701');
      items.push({
        cups_codigo: '890701',
        descripcion: 'Consulta odontológica',
        diente: null,
        cantidad: 1,
        valor_unitario: consultaValor,
        valor_total: consultaValor
      });
      for (const d of historia.dientes || []) {
        if (!d.tratamiento) continue;
        const cups = mapTratamientoACups(d.tratamiento);
        const valor = getTarifa(cups);
        items.push({
          cups_codigo: cups,
          descripcion: d.tratamiento,
          diente: d.numero_diente,
          cantidad: 1,
          valor_unitario: valor,
          valor_total: valor
        });
      }
    }
  }

  const total = items.reduce((s, i) => s + i.valor_total, 0);
  const numero = await numeroParaNuevaFactura(historia.id);

  const create = db.transaction(async () => {
    const info = await db
      .prepare(
        `INSERT INTO facturas
         (numero, paciente_id, historia_id, fecha, eps_codigo, eps_nombre, subtotal, total, estado, creado_por)
         VALUES (?,?,?,?,?,?,?,?,?,?)`
      )
      .run(
        numero,
        paciente.id,
        historia.id,
        historia.fecha,
        paciente.eps_codigo,
        paciente.eps_nombre,
        total,
        total,
        'emitida',
        req.user?.id || null
      );
    const fid = info.lastInsertRowid;
    const ins = await db.prepare(
      `INSERT INTO factura_items
       (factura_id, cups_codigo, descripcion, diente, cantidad, valor_unitario, valor_total)
       VALUES (?,?,?,?,?,?,?)`
    );
    for (const it of items) {
      await ins.run(fid, it.cups_codigo, it.descripcion, it.diente, it.cantidad, it.valor_unitario, it.valor_total);
    }
    return fid;
  });

  const fid = await create();
  const f = await db.prepare('SELECT * FROM facturas WHERE id = ?').get(fid);
  f.items = await db.prepare('SELECT * FROM factura_items WHERE factura_id = ?').all(fid);
  res.status(201).json(f);
});

async function codServicioDeHistoria(historia) {
  const nombre = String(historia?.especialista_especialidad || '').trim();
  if (!nombre) return null;
  const row = await db
    .prepare(
      `SELECT codigo FROM especialidades
       WHERE LOWER(TRIM(nombre)) = LOWER(?)
       ORDER BY activo DESC, id ASC
       LIMIT 1`
    )
    .get(nombre);
  const codigo = String(row?.codigo || '').trim();
  if (!codigo) return null;
  return /^\d+$/.test(codigo) ? Number(codigo) : codigo;
}

async function documentoMedicoHistoria(historiaId) {
  const row = await db
    .prepare(
      `SELECT e.documento_identificacion
       FROM historias_clinicas h
       JOIN especialistas e ON e.id = h.especialista_id
       WHERE h.id = ?`
    )
    .get(historiaId);
  const doc = String(row?.documento_identificacion || '').trim();
  return doc || null;
}

/* ---------- RIPS ---------- */
router.post('/rips/generar', async (req, res) => {
  const { historia_ids = [], numFactura = null, tipoNota = null, numNota = null, factura_id = null } =
    req.body || {};
  if (!historia_ids.length) return res.status(400).json({ error: 'historia_ids requerido' });

  const cfg = Object.fromEntries(
    (await db.prepare('SELECT clave, valor FROM configuracion').all()).map((r) => [r.clave, r.valor])
  );
  const prestadorNit = cfg.prestador_nit || '900000000';

  const asignado = await numeroFacturaYaAsignado({
    numFactura,
    facturaId: factura_id,
    historiaIds: historia_ids
  });
  let facturaNumero = asignado.numero;
  if (!facturaNumero) facturaNumero = await numeroFacturaConsecutivoActual();
  let facturaItemsByHistoria = {};

  if (asignado.factura) {
    facturaItemsByHistoria[asignado.factura.historia_id] = await db
      .prepare('SELECT * FROM factura_items WHERE factura_id = ?')
      .all(asignado.factura.id);
  }

  const getTarifa = await loadTarifaFn();
  const registros = [];
  for (const hid of historia_ids) {
    const historia = await getHistoriaCompleta(hid);
    if (!historia) throw new Error(`Historia ${hid} no encontrada`);
    const paciente = await db.prepare('SELECT * FROM pacientes WHERE id = ?').get(historia.paciente_id);
    let facturaItems = facturaItemsByHistoria[hid];
    if (!facturaItems) {
      const ultima = await db
        .prepare('SELECT id FROM facturas WHERE historia_id = ? ORDER BY id DESC LIMIT 1')
        .get(hid);
      if (ultima) {
        facturaItems = await db.prepare('SELECT * FROM factura_items WHERE factura_id = ?').all(ultima.id);
      }
    }
    historia.especialista_documento = await documentoMedicoHistoria(historia.id);
    historia.cod_servicio_especialidad = await codServicioDeHistoria(historia);
    registros.push({
      paciente,
      historia,
      dientes: historia.dientes,
      formulas: historia.formulas,
      ordenes: historia.ordenes,
      incapacidades: historia.incapacidades,
      endodoncias: historia.endodoncias,
      facturaItems: facturaItems || []
    });
  }

  const cupsTipos = Object.fromEntries(
    (await db.prepare('SELECT codigo, tipo FROM cups_tarifas').all()).map((r) => [r.codigo, r.tipo])
  );
  const json = generarRips({
    prestadorNit,
    codPrestador: cfg.prestador_codigo || null,
    numFactura: facturaNumero,
    tipoNota,
    numNota,
    registros,
    getTarifa,
    cupsTipos
  });

  if (asignado.origen === 'nuevo') await confirmarConsecutivoUsado(facturaNumero);

  const info = await db
    .prepare(
      `INSERT INTO rips_exportaciones (num_factura, contenido_json, historia_ids) VALUES (?,?,?)`
    )
    .run(facturaNumero, JSON.stringify(json), JSON.stringify(historia_ids));

  res.json({ id: info.lastInsertRowid, rips: json });
});

router.post('/rips/factura-cups', async (req, res) => {
  const { historia_ids = [], numFactura = null } = req.body || {};
  if (!historia_ids.length) return res.status(400).json({ error: 'historia_ids requerido' });

  const cfg = Object.fromEntries(
    (await db.prepare('SELECT clave, valor FROM configuracion').all()).map((r) => [r.clave, r.valor])
  );
  const getTarifa = await loadTarifaFn();
  const registros = [];
  const asignado = await numeroFacturaYaAsignado({
    numFactura,
    historiaIds: historia_ids
  });
  let facturaNumero = asignado.numero;
  if (!facturaNumero) facturaNumero = await numeroFacturaConsecutivoActual();

  for (const hid of historia_ids) {
    const historia = await getHistoriaCompleta(hid);
    if (!historia) return res.status(404).json({ error: `Historia ${hid} no encontrada` });
    const paciente = await db.prepare('SELECT * FROM pacientes WHERE id = ?').get(historia.paciente_id);
    historia.especialista_documento = await documentoMedicoHistoria(historia.id);
    historia.cod_servicio_especialidad = await codServicioDeHistoria(historia);
    registros.push({
      paciente,
      historia,
      dientes: historia.dientes,
      incapacidades: historia.incapacidades
    });
  }

  const cupsTipos = Object.fromEntries(
    (await db.prepare('SELECT codigo, tipo FROM cups_tarifas').all()).map((r) => [r.codigo, r.tipo])
  );

  try {
    const json = generarFacturaCups({
      prestadorNit: cfg.prestador_nit || '',
      codPrestador: cfg.prestador_codigo || '',
      numFactura: facturaNumero,
      registros,
      getTarifa,
      cupsTipos
    });
    if (asignado.origen === 'nuevo') await confirmarConsecutivoUsado(facturaNumero);
    if (!asignado.factura && (asignado.origen === 'nuevo' || asignado.origen === 'explicito')) {
      await db
        .prepare(
          `INSERT INTO rips_exportaciones (num_factura, contenido_json, historia_ids) VALUES (?,?,?)`
        )
        .run(facturaNumero, JSON.stringify(json), JSON.stringify(historia_ids));
    }
    res.json({ rips: json });
  } catch (e) {
    res.status(400).json({ error: e.message || 'No se pudo generar la factura CUPS' });
  }
});

router.post('/rips/:id/anular', async (req, res) => {
  const row = await db.prepare('SELECT id, estado FROM rips_exportaciones WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Exportación RIPS no encontrada' });
  if (row.estado === 'anulado') {
    return res.status(400).json({ error: 'Esta exportación RIPS ya está anulada' });
  }
  await db.prepare(`UPDATE rips_exportaciones SET estado = 'anulado' WHERE id = ?`).run(req.params.id);
  res.json({ ok: true, id: Number(row.id), estado: 'anulado' });
});

router.get('/rips/:id', async (req, res) => {
  const row = await db.prepare('SELECT * FROM rips_exportaciones WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Exportación no encontrada' });
  res.json({ ...row, contenido_json: JSON.parse(row.contenido_json) });
});

router.get('/rips', async (req, res) => {
  const historiaId = Number(req.query.historia_id);
  if (Number.isInteger(historiaId) && historiaId > 0) {
    const rows = await db
      .prepare(
        `SELECT id, num_factura, fecha_generacion, historia_ids, estado
         FROM rips_exportaciones
         WHERE historia_ids = ?
            OR historia_ids LIKE ?
            OR historia_ids LIKE ?
            OR historia_ids LIKE ?
         ORDER BY id DESC LIMIT 20`
      )
      .all(`[${historiaId}]`, `[${historiaId},%`, `%,${historiaId},%`, `%,${historiaId}]`);
    return res.json(rows);
  }
  res.json(
    await db
      .prepare(
        'SELECT id, num_factura, fecha_generacion, historia_ids, estado FROM rips_exportaciones ORDER BY id DESC LIMIT 50'
      )
      .all()
  );
});

export default router;
