import { createRouter } from './asyncRouter.js';
import db, { isUniqueError } from './db.js';
import {
  resolverProcedimiento,
  resolveDuracion,
  intervalosSolapan,
  cruzaAlmuerzo,
  normalizeHora,
  addMinutes
} from './agendaTime.js';
import {
  TIPOS_IDENTIFICACION,
  TIPOS_AFILIADO,
  RH_OPTIONS,
  ESTADOS_CIVILES,
  EPS_LIST,
  DEPARTAMENTOS,
  DIENTES_ADULTO,
  DIENTES_NINO,
  CONDICIONES_DIENTE,
  ESPECIALIDADES,
  CUPS_ODONTOLOGIA,
  calcularEdad,
  mapTratamientoACups,
  nombreRegimen
} from './catalogs.js';
import { enriquecerPaciente, generarRips } from './rips.js';
import {
  authRequired,
  requireRole,
  verifyPassword,
  signToken,
  hashPassword
} from './auth.js';
import { registerConsentimientoRoutes } from './consentRoutes.js';

const router = createRouter();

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
  res.json({
    tiposIdentificacion: TIPOS_IDENTIFICACION,
    tiposAfiliado: TIPOS_AFILIADO,
    rh: RH_OPTIONS,
    estadosCiviles: ESTADOS_CIVILES,
    eps: EPS_LIST,
    departamentos: DEPARTAMENTOS,
    dientesAdulto: DIENTES_ADULTO,
    dientesNino: DIENTES_NINO,
    condicionesDiente: CONDICIONES_DIENTE,
    especialidades: ESPECIALIDADES,
    cups: tarifas.length ? tarifas : CUPS_ODONTOLOGIA
  });
});

// Consentimiento: rutas públicas de firma (tablet) antes del auth
registerConsentimientoRoutes(router);

router.use(authRequired);

router.get('/config', async (_req, res) => {
  const rows = await db.prepare('SELECT clave, valor FROM configuracion').all();
  const cfg = Object.fromEntries(rows.map((r) => [r.clave, r.valor]));
  res.json(cfg);
});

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
  const rows = await db.prepare('SELECT * FROM cups_tarifas ORDER BY codigo').all();
  res.json(rows.length ? rows : CUPS_ODONTOLOGIA.map((c) => ({ ...c, activo: 1 })));
});

router.put('/cups/:codigo', requireRole('admin'), async (req, res) => {
  const { valor, nombre, activo } = req.body || {};
  const existing = await db.prepare('SELECT * FROM cups_tarifas WHERE codigo = ?').get(req.params.codigo);
  if (!existing) {
    const base = CUPS_ODONTOLOGIA.find((c) => c.codigo === req.params.codigo);
    if (!base) return res.status(404).json({ error: 'CUPS no encontrado' });
    await db.prepare(
      `INSERT INTO cups_tarifas (codigo, nombre, tipo, valor, activo) VALUES (?,?,?,?,?)`
    ).run(base.codigo, nombre || base.nombre, base.tipo, Number(valor ?? base.valor), activo == null ? 1 : Number(activo));
  } else {
    await db.prepare(
      `UPDATE cups_tarifas SET valor = ?, nombre = COALESCE(?, nombre), activo = COALESCE(?, activo),
       updated_at = datetime('now','localtime') WHERE codigo = ?`
    ).run(Number(valor ?? existing.valor), nombre ?? null, activo == null ? null : Number(activo), req.params.codigo);
  }
  res.json(await db.prepare('SELECT * FROM cups_tarifas WHERE codigo = ?').get(req.params.codigo));
});

/* ---------- Pacientes ---------- */
router.get('/pacientes', async (req, res) => {
  const q = (req.query.q || '').trim();
  let rows;
  if (q) {
    rows = await db
      .prepare(
        `SELECT * FROM pacientes WHERE numero_identificacion LIKE ? OR nombres LIKE ? OR apellidos LIKE ?
         ORDER BY apellidos, nombres LIMIT 100`
      )
      .all(`%${q}%`, `%${q}%`, `%${q}%`);
  } else {
    rows = await db.prepare('SELECT * FROM pacientes ORDER BY apellidos, nombres LIMIT 200').all();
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
  const sql = todos
    ? 'SELECT * FROM especialistas ORDER BY activo DESC, apellidos, nombres'
    : 'SELECT * FROM especialistas WHERE activo = 1 ORDER BY apellidos, nombres';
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
  const { especialista_id, anio, mes } = req.query;
  let sql = `SELECT a.*, e.nombres || ' ' || e.apellidos AS especialista_nombre, e.especialidad
             FROM agendas a JOIN especialistas e ON e.id = a.especialista_id WHERE 1=1`;
  const params = [];
  if (especialista_id) {
    sql += ' AND a.especialista_id = ?';
    params.push(especialista_id);
  }
  if (anio) {
    sql += ' AND a.anio = ?';
    params.push(anio);
  }
  if (mes) {
    sql += ' AND a.mes = ?';
    params.push(mes);
  }
  sql += ' ORDER BY a.anio DESC, a.mes DESC';
  res.json(await db.prepare(sql).all(...params));
});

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
    const ins = await db.prepare(
      'INSERT INTO agenda_slots (agenda_id, fecha, hora, disponible) VALUES (?,?,?,1)'
    );
    for (const s of slots || []) {
      await ins.run(agendaId, s.fecha, s.hora);
    }
    return agendaId;
  });

  try {
    const id = await create();
    res.status(201).json(await getAgendaDetalle(id));
  } catch (e) {
    if (isUniqueError(e)) {
      return res.status(409).json({ error: 'Ya existe agenda para ese especialista/mes' });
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

function fechaSql(v) {
  if (!v) return v;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
}

async function citasActivasDelDia(especialistaId, fecha, excludeId) {
  const params = [especialistaId, fecha];
  let sql = `SELECT * FROM citas
    WHERE especialista_id = ? AND fecha = ?
      AND estado NOT IN ('cancelada', 'no_asistio')`;
  if (excludeId) {
    sql += ' AND id <> ?';
    params.push(excludeId);
  }
  return db.prepare(sql).all(...params);
}

async function haySolape({ especialistaId, fecha, hora, duracionMinutos, excludeId }) {
  const otras = await citasActivasDelDia(especialistaId, fecha, excludeId);
  return otras.find((c) =>
    intervalosSolapan(hora, duracionMinutos, normalizeHora(c.hora), resolveDuracion(c))
  ) || null;
}

/** Recalcula disponible de cada franja del día según las citas (incluye cirugías de varios bloques). */
async function sincronizarSlotsDia(especialistaId, fecha) {
  const slots = await db
    .prepare(
      `SELECT s.id, s.hora FROM agenda_slots s
       JOIN agendas a ON a.id = s.agenda_id
       WHERE a.especialista_id = ? AND s.fecha = ?`
    )
    .all(especialistaId, fecha);
  if (!slots.length) return;

  const citas = await citasActivasDelDia(especialistaId, fecha);
  const ocupados = new Set();
  for (const c of citas) {
    const start = normalizeHora(c.hora);
    const end = c.hora_fin ? normalizeHora(c.hora_fin) : addMinutes(start, resolveDuracion(c));
    for (const s of slots) {
      const h = normalizeHora(s.hora);
      if (h >= start && h < end) ocupados.add(s.id);
    }
  }

  for (const s of slots) {
    await db.prepare('UPDATE agenda_slots SET disponible = ? WHERE id = ?').run(
      ocupados.has(s.id) ? 0 : 1,
      s.id
    );
  }
}

async function slotInicial(especialistaId, fecha, hora) {
  const row = await db
    .prepare(
      `SELECT s.id FROM agenda_slots s
       JOIN agendas a ON a.id = s.agenda_id
       WHERE a.especialista_id = ? AND s.fecha = ? AND s.hora = ?
       LIMIT 1`
    )
    .get(especialistaId, fecha, hora);
  return row?.id || null;
}

function assertPuedeAgendar(proc) {
  if (cruzaAlmuerzo(proc.hora, proc.duracion_minutos)) {
    const err = new Error('CRUZA_ALMUERZO');
    throw err;
  }
}

/* ---------- Citas ---------- */
router.get('/citas', async (req, res) => {
  const { fecha, paciente_id, especialista_id, desde, hasta, proximas } = req.query;
  let sql = `SELECT c.*,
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
    sql += ' AND c.fecha >= ? AND c.estado IN (\'programada\',\'confirmada\')';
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
  sql += ' ORDER BY c.fecha ASC, c.hora ASC';
  res.json(await db.prepare(sql).all(...params));
});

router.post('/citas', async (req, res) => {
  const b = req.body || {};
  if (!b.paciente_id || !b.especialista_id || !b.fecha || !b.hora || !b.motivo) {
    return res.status(400).json({ error: 'Faltan campos obligatorios de la cita' });
  }

  let proc;
  try {
    proc = resolverProcedimiento(b);
    assertPuedeAgendar(proc);
  } catch (e) {
    if (e.message === 'TIPO_PROCEDIMIENTO_INVALIDO') {
      return res.status(400).json({ error: 'Tipo de procedimiento no válido' });
    }
    if (e.message === 'CRUZA_ALMUERZO') {
      return res.status(400).json({
        error: 'La cita cruza el almuerzo (12:00–14:00). Ajuste la hora o la duración.'
      });
    }
    throw e;
  }

  const book = db.transaction(async () => {
    const choque = await haySolape({
      especialistaId: b.especialista_id,
      fecha: b.fecha,
      hora: proc.hora,
      duracionMinutos: proc.duracion_minutos
    });
    if (choque) {
      const err = new Error('SOLAPE');
      err.detalle = choque;
      throw err;
    }

    const slotId = b.slot_id
      ? Number(b.slot_id)
      : await slotInicial(b.especialista_id, b.fecha, proc.hora);

    const info = await db
      .prepare(
        `INSERT INTO citas (
           paciente_id, especialista_id, slot_id, fecha, hora, hora_fin,
           tipo_procedimiento, duracion_minutos, motivo, estado, fecha_recordatorio
         ) VALUES (?,?,?,?,?,?,?,?,?,?,?)`
      )
      .run(
        b.paciente_id,
        b.especialista_id,
        slotId || null,
        b.fecha,
        proc.hora,
        proc.hora_fin,
        proc.tipo_procedimiento,
        proc.duracion_minutos,
        b.motivo,
        'programada',
        b.fecha_recordatorio || null
      );
    await sincronizarSlotsDia(b.especialista_id, b.fecha);
    return info.lastInsertRowid;
  });

  try {
    const id = await book();
    res.status(201).json(await getCitaDetalle(id));
  } catch (e) {
    if (e.message === 'SOLAPE') {
      return res.status(409).json({
        error: 'Ese horario se encima con otra cita (p. ej. una cirugía de 60 min). Elija otro bloque libre.'
      });
    }
    if (e.message === 'SLOT_NO_DISPONIBLE') {
      return res.status(409).json({ error: 'El horario ya no está disponible' });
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
  const permitidos = ['programada', 'confirmada', 'cancelada', 'cumplida', 'no_asistio'];
  if (!permitidos.includes(estado)) {
    return res.status(400).json({ error: 'Estado inválido' });
  }
  const cita = await db.prepare('SELECT * FROM citas WHERE id = ?').get(req.params.id);
  if (!cita) return res.status(404).json({ error: 'Cita no encontrada' });

  const tx = db.transaction(async () => {
    await db.prepare('UPDATE citas SET estado = ? WHERE id = ?').run(estado, req.params.id);
    await sincronizarSlotsDia(cita.especialista_id, cita.fecha);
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
  if (cita.estado === 'cumplida') {
    return res.status(400).json({ error: 'No se puede reprogramar una cita ya cumplida' });
  }

  const nuevaFecha = b.fecha || cita.fecha;
  const nuevoMotivo = b.motivo != null ? b.motivo : cita.motivo;

  let proc;
  try {
    proc = resolverProcedimiento({ ...cita, ...b, hora: b.hora || cita.hora }, cita);
    assertPuedeAgendar(proc);
  } catch (e) {
    if (e.message === 'TIPO_PROCEDIMIENTO_INVALIDO') {
      return res.status(400).json({ error: 'Tipo de procedimiento no válido' });
    }
    if (e.message === 'CRUZA_ALMUERZO') {
      return res.status(400).json({
        error: 'La cita cruza el almuerzo (12:00–14:00). Ajuste la hora o la duración.'
      });
    }
    throw e;
  }

  try {
    const tx = db.transaction(async () => {
      const choque = await haySolape({
        especialistaId: cita.especialista_id,
        fecha: nuevaFecha,
        hora: proc.hora,
        duracionMinutos: proc.duracion_minutos,
        excludeId: cita.id
      });
      if (choque) throw new Error('SOLAPE');

      const slotFinal =
        b.slot_id != null && b.slot_id !== ''
          ? Number(b.slot_id)
          : await slotInicial(cita.especialista_id, nuevaFecha, proc.hora);

      await db
        .prepare(
          `UPDATE citas SET fecha = ?, hora = ?, hora_fin = ?, tipo_procedimiento = ?,
            duracion_minutos = ?, motivo = ?, slot_id = ?, estado = 'programada',
            fecha_recordatorio = ?
           WHERE id = ?`
        )
        .run(
          nuevaFecha,
          proc.hora,
          proc.hora_fin,
          proc.tipo_procedimiento,
          proc.duracion_minutos,
          nuevoMotivo,
          slotFinal,
          b.fecha_recordatorio !== undefined ? b.fecha_recordatorio || null : cita.fecha_recordatorio,
          req.params.id
        );

      if (fechaSql(cita.fecha) !== fechaSql(nuevaFecha)) {
        await sincronizarSlotsDia(cita.especialista_id, cita.fecha);
      }
      await sincronizarSlotsDia(cita.especialista_id, nuevaFecha);
    });
    await tx();
    res.json(await getCitaDetalle(req.params.id));
  } catch (e) {
    if (e.message === 'SOLAPE') {
      return res.status(409).json({
        error: 'No se puede mover: se encimaría sobre otro bloque ya ocupado.'
      });
    }
    if (e.message === 'SLOT_NO_DISPONIBLE') {
      return res.status(409).json({ error: 'El nuevo horario ya no está disponible' });
    }
    throw e;
  }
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
    await sincronizarSlotsDia(cita.especialista_id, cita.fecha);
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

async function especialistaIdEfectivo(req, bodyId) {
  if (bodyId) return Number(bodyId);
  if (!req.user?.id) return null;
  const u = await db.prepare('SELECT especialista_id FROM usuarios WHERE id = ?').get(req.user.id);
  if (u?.especialista_id) return u.especialista_id;
  const first = await db.prepare('SELECT id FROM especialistas WHERE activo = 1 ORDER BY id LIMIT 1').get();
  return first?.id || null;
}
async function getHistoriaCompleta(id) {
  const h = await db
    .prepare(
      `SELECT h.*,
        p.nombres || ' ' || p.apellidos AS paciente_nombre,
        p.tipo_identificacion, p.numero_identificacion, p.fecha_nacimiento, p.sexo, p.rh, p.foto,
        p.ciudad, p.departamento, p.telefono_movil, p.eps_nombre, p.eps_codigo, p.tipo_afiliado, p.numero_autorizacion,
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
  h.sesion_procedimientos = await db
    .prepare('SELECT * FROM sesion_procedimientos WHERE historia_id = ? ORDER BY orden, id')
    .all(id);
  return h;
}

router.get('/historias', async (req, res) => {
  const { paciente_id } = req.query;
  if (!paciente_id) return res.status(400).json({ error: 'paciente_id requerido' });
  const rows = await db
    .prepare(
      `SELECT h.id, h.fecha, h.motivo_consulta, h.tipo_odontograma,
        e.nombres || ' ' || e.apellidos AS especialista_nombre
       FROM historias_clinicas h
       LEFT JOIN especialistas e ON e.id = h.especialista_id
       WHERE h.paciente_id = ?
       ORDER BY h.fecha DESC, h.id DESC`
    )
    .all(paciente_id);
  res.json(rows);
});

router.get('/historias/:id', async (req, res) => {
  const h = await getHistoriaCompleta(req.params.id);
  if (!h) return res.status(404).json({ error: 'Historia no encontrada' });
  res.json(h);
});

router.post('/historias', async (req, res) => {
  const b = req.body || {};
  if (!b.paciente_id || !b.fecha) {
    return res.status(400).json({ error: 'paciente_id y fecha son obligatorios' });
  }
  const edad = calcularEdad(
    (await db.prepare('SELECT fecha_nacimiento FROM pacientes WHERE id = ?').get(b.paciente_id))
      ?.fecha_nacimiento
  );
  const tipoOd = b.tipo_odontograma || (edad !== null && edad < 12 ? 'nino' : 'adulto');
  const espId = await especialistaIdEfectivo(req, b.especialista_id);

  const info = await db
    .prepare(
      `INSERT INTO historias_clinicas (
        paciente_id, cita_id, especialista_id, fecha, motivo_consulta, enfermedad_actual,
        antecedentes, examen_estomatologico, plan_tratamiento, observaciones, anamnesis, tipo_odontograma
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
    )
    .run(
      b.paciente_id,
      b.cita_id || null,
      espId,
      b.fecha,
      b.motivo_consulta || null,
      b.enfermedad_actual || null,
      b.antecedentes || null,
      b.examen_estomatologico || null,
      b.plan_tratamiento || null,
      b.observaciones || null,
      typeof b.anamnesis === 'string' ? b.anamnesis : JSON.stringify(b.anamnesis || {}),
      tipoOd
    );
  res.status(201).json(await getHistoriaCompleta(info.lastInsertRowid));
});

router.put('/historias/:id', async (req, res) => {
  const b = req.body || {};
  const existing = await db.prepare('SELECT id, especialista_id FROM historias_clinicas WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Historia no encontrada' });
  const espId = await especialistaIdEfectivo(req, b.especialista_id || existing.especialista_id);

  await db.prepare(
    `UPDATE historias_clinicas SET
      especialista_id=?, fecha=?, motivo_consulta=?, enfermedad_actual=?, antecedentes=?,
      examen_estomatologico=?, plan_tratamiento=?, observaciones=?, anamnesis=?, tipo_odontograma=?,
      updated_at=datetime('now','localtime')
     WHERE id=?`
  ).run(
    espId,
    b.fecha,
    b.motivo_consulta || null,
    b.enfermedad_actual || null,
    b.antecedentes || null,
    b.examen_estomatologico || null,
    b.plan_tratamiento || null,
    b.observaciones || null,
    typeof b.anamnesis === 'string' ? b.anamnesis : JSON.stringify(b.anamnesis || {}),
    b.tipo_odontograma || 'adulto',
    req.params.id
  );
  res.json(await getHistoriaCompleta(req.params.id));
});

/* Odontograma / diagnóstico por diente */
router.put('/historias/:id/odontograma', async (req, res) => {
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

/* Remisiones */
router.post('/historias/:id/remisiones', async (req, res) => {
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

/* Sesión clínica: varios procedimientos CUPS en una atención */
router.put('/historias/:id/sesion-procedimientos', async (req, res) => {
  const items = req.body?.items || [];
  const tx = db.transaction(async () => {
    await db.prepare('DELETE FROM sesion_procedimientos WHERE historia_id = ?').run(req.params.id);
    const ins = await db.prepare(
      `INSERT INTO sesion_procedimientos
       (historia_id, cups_codigo, descripcion, diente, cantidad, paquete_id, valor_unitario, orden)
       VALUES (?,?,?,?,?,?,?,?)`
    );
    const getTarifa = await loadTarifaFn();
    for (const [idx, it] of items.entries()) {
      if (!it.cups_codigo) continue;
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
        it.orden != null ? Number(it.orden) : idx
      );
    }
  });
  await tx();
  res.json(await getHistoriaCompleta(req.params.id));
});

router.post('/historias/:id/sesion-procedimientos/paquete/:paqueteId', async (req, res) => {
  const paquete = await getPaquete(req.params.paqueteId);
  if (!paquete) return res.status(404).json({ error: 'Paquete no encontrado' });
  const maxRow = await db
    .prepare('SELECT COALESCE(MAX(orden), -1) AS m FROM sesion_procedimientos WHERE historia_id = ?')
    .get(req.params.id);
  const maxOrden = Number(maxRow?.m ?? -1) + 1;
  const ins = await db.prepare(
    `INSERT INTO sesion_procedimientos
     (historia_id, cups_codigo, descripcion, diente, cantidad, paquete_id, valor_unitario, orden)
     VALUES (?,?,?,?,?,?,?,?)`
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
async function nextFacturaNumero() {
  const cfg = Object.fromEntries(
    (await db.prepare('SELECT clave, valor FROM configuracion').all()).map((r) => [r.clave, r.valor])
  );
  const prefijo = cfg.factura_prefijo || 'FEV';
  const consecutivo = Number(cfg.factura_consecutivo || 1);
  const numero = `${prefijo}-${String(consecutivo).padStart(5, '0')}`;
  await db.prepare(
    `INSERT INTO configuracion (clave, valor) VALUES ('factura_consecutivo', ?)
     ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor`
  ).run(String(consecutivo + 1));
  return numero;
}

router.get('/facturas', async (req, res) => {
  const { paciente_id, historia_id } = req.query;
  let sql = `SELECT f.*, p.nombres || ' ' || p.apellidos AS paciente_nombre, p.numero_identificacion,
             p.tipo_identificacion, p.tipo_afiliado, p.telefono_movil, p.ciudad, p.nombres, p.apellidos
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
  const numero = await nextFacturaNumero();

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

/* ---------- RIPS ---------- */
router.post('/rips/generar', async (req, res) => {
  const { historia_ids = [], numFactura = null, tipoNota = null, numNota = null, factura_id = null } =
    req.body || {};
  if (!historia_ids.length) return res.status(400).json({ error: 'historia_ids requerido' });

  const cfg = Object.fromEntries(
    (await db.prepare('SELECT clave, valor FROM configuracion').all()).map((r) => [r.clave, r.valor])
  );
  const prestadorNit = cfg.prestador_nit || '900000000';

  let facturaNumero = numFactura;
  let facturaItemsByHistoria = {};

  if (factura_id) {
    const factura = await db.prepare('SELECT * FROM facturas WHERE id = ?').get(factura_id);
    if (factura) {
      facturaNumero = factura.numero;
      facturaItemsByHistoria[factura.historia_id] = await db
        .prepare('SELECT * FROM factura_items WHERE factura_id = ?')
        .all(factura.id);
    }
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
        if (!facturaNumero) {
          facturaNumero = (await db.prepare('SELECT numero FROM facturas WHERE id = ?').get(ultima.id))?.numero;
        }
      }
    }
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

  const json = generarRips({
    prestadorNit,
    numFactura: facturaNumero,
    tipoNota,
    numNota,
    registros,
    getTarifa
  });

  const info = await db
    .prepare(
      `INSERT INTO rips_exportaciones (num_factura, contenido_json, historia_ids) VALUES (?,?,?)`
    )
    .run(facturaNumero, JSON.stringify(json), JSON.stringify(historia_ids));

  res.json({ id: info.lastInsertRowid, rips: json });
});

router.get('/rips/:id', async (req, res) => {
  const row = await db.prepare('SELECT * FROM rips_exportaciones WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Exportación no encontrada' });
  res.json({ ...row, contenido_json: JSON.parse(row.contenido_json) });
});

router.get('/rips', async (_req, res) => {
  res.json(
    await db
      .prepare(
        'SELECT id, num_factura, fecha_generacion, historia_ids FROM rips_exportaciones ORDER BY id DESC LIMIT 50'
      )
      .all()
  );
});

export default router;
