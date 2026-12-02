import { randomUUID } from 'crypto';
import db from './db.js';
import { authRequired } from './auth.js';
import { generarConsentimientoPdf } from './consentPdf.js';
import { lanHttpBases } from './lan.js';
import { ESPECIALIDADES } from './catalogs.js';
import {
  PLANTILLAS_NATIVAS,
  parseCustomMap,
  plantillaNativaPorClave,
  claveNativaDeEspecialidad,
  resolverContenidoYTitulo
} from './data/consentPlantillas.js';

const CUSTOM_KEY = 'consentimiento_plantillas_custom';
const PORT = Number(process.env.PORT || 3001);

async function getConfigMap() {
  const rows = await db.prepare('SELECT clave, valor FROM configuracion').all();
  return Object.fromEntries(rows.map((r) => [r.clave, r.valor]));
}

async function getConsentimientoDetalle(idOrToken, byToken = false) {
  const row = byToken
    ? await db
        .prepare(
          `SELECT c.*,
            p.nombres AS paciente_nombres, p.apellidos AS paciente_apellidos,
            p.tipo_identificacion, p.numero_identificacion, p.fecha_nacimiento,
            p.telefono_movil, p.sexo,
            e.nombres AS esp_nombres, e.apellidos AS esp_apellidos,
            e.especialidad, e.registro_medico, e.firma_digital
           FROM consentimientos c
           JOIN pacientes p ON p.id = c.paciente_id
           JOIN especialistas e ON e.id = c.especialista_id
           WHERE c.token = ?`
        )
        .get(idOrToken)
    : await db
        .prepare(
          `SELECT c.*,
            p.nombres AS paciente_nombres, p.apellidos AS paciente_apellidos,
            p.tipo_identificacion, p.numero_identificacion, p.fecha_nacimiento,
            p.telefono_movil, p.sexo,
            e.nombres AS esp_nombres, e.apellidos AS esp_apellidos,
            e.especialidad, e.registro_medico, e.firma_digital
           FROM consentimientos c
           JOIN pacientes p ON p.id = c.paciente_id
           JOIN especialistas e ON e.id = c.especialista_id
           WHERE c.id = ?`
        )
        .get(idOrToken);
  return row || null;
}

async function toPdfPayload(row) {
  return {
    config: await getConfigMap(),
    consentimiento: row,
    paciente: {
      nombres: row.paciente_nombres,
      apellidos: row.paciente_apellidos,
      tipo_identificacion: row.tipo_identificacion,
      numero_identificacion: row.numero_identificacion,
      fecha_nacimiento: row.fecha_nacimiento,
      telefono_movil: row.telefono_movil,
      sexo: row.sexo
    },
    especialista: {
      nombres: row.esp_nombres,
      apellidos: row.esp_apellidos,
      especialidad: row.especialidad,
      registro_medico: row.registro_medico,
      firma_digital: row.firma_digital
    }
  };
}

async function getCustomMap() {
  const row = await db.prepare('SELECT valor FROM configuracion WHERE clave = ?').get(CUSTOM_KEY);
  return parseCustomMap(row?.valor);
}

async function saveCustomMap(map) {
  await db
    .prepare(
      `INSERT INTO configuracion (clave, valor) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE valor = VALUES(valor)`
    )
    .run(CUSTOM_KEY, JSON.stringify(map));
}

async function listadoPlantillas(customMap) {
  const nativas = PLANTILLAS_NATIVAS.map((p) => ({
    ...p,
    contenido: plantillaNativaPorClave(p.clave)?.contenido || ''
  }));
  const personalizadas = Object.entries(customMap || {}).map(([especialidad, v]) => ({
    clave: `custom:${especialidad}`,
    especialidad,
    titulo: v.titulo || `Consentimiento — ${especialidad}`,
    contenido: v.contenido || '',
    nativa: false
  }));
  const cubiertas = new Set([
    ...nativas.map((p) => p.especialidad),
    ...personalizadas.map((p) => p.especialidad)
  ]);
  const filas = await db.prepare('SELECT nombre FROM especialidades WHERE activo = 1 ORDER BY nombre').all();
  const nombres = filas.length ? filas.map((r) => r.nombre) : ESPECIALIDADES;
  const sinPlantilla = nombres.filter((e) => {
    if (cubiertas.has(e)) return false;
    if (claveNativaDeEspecialidad(e)) return false;
    return true;
  });
  return { nativas, personalizadas, sinPlantilla };
}

export async function listarPlantillasConsentimiento(_req, res) {
  res.json(await listadoPlantillas(await getCustomMap()));
}

export async function guardarPlantillaConsentimiento(req, res) {
  const b = req.body || {};
  const especialidad = String(b.especialidad || '').trim();
  const contenido = String(b.contenido || '').trim();
  const titulo = String(b.titulo || '').trim() || `Consentimiento — ${especialidad}`;
  if (!especialidad || !contenido) {
    return res.status(400).json({ error: 'especialidad y contenido son obligatorios' });
  }
  const map = await getCustomMap();
  map[especialidad] = { titulo, contenido };
  await saveCustomMap(map);
  res.json(await listadoPlantillas(map));
}

export async function borrarPlantillaConsentimiento(req, res) {
  const especialidad = String(req.query.especialidad || req.body?.especialidad || '').trim();
  if (!especialidad) {
    return res.status(400).json({ error: 'especialidad requerida' });
  }
  const map = await getCustomMap();
  delete map[especialidad];
  await saveCustomMap(map);
  res.json(await listadoPlantillas(map));
}

/** Rutas públicas (tablet/celular sin login) + protegidas */
export function registerConsentimientoRoutes(router) {
  // ---- Público: firmar en tablet ----
  router.get('/consentimientos/firmar/:token', async (req, res) => {
    const row = await getConsentimientoDetalle(req.params.token, true);
    if (!row) return res.status(404).json({ error: 'Consentimiento no encontrado' });
    if (row.estado === 'anulado') {
      return res.status(400).json({ error: 'Este consentimiento fue anulado' });
    }
    const cfg = await getConfigMap();
    res.json({
      id: row.id,
      titulo: row.titulo,
      procedimiento: row.procedimiento,
      contenido: row.contenido,
      estado: row.estado,
      fecha_creacion: row.fecha_creacion,
      fecha_firma: row.fecha_firma,
      paciente: {
        nombres: row.paciente_nombres,
        apellidos: row.paciente_apellidos,
        tipo_identificacion: row.tipo_identificacion,
        numero_identificacion: row.numero_identificacion
      },
      especialista: {
        nombres: row.esp_nombres,
        apellidos: row.esp_apellidos,
        especialidad: row.especialidad,
        tiene_firma: !!(row.firma_especialista_snapshot || row.firma_digital),
        firma: row.firma_especialista_snapshot || row.firma_digital || null
      },
      prestador: {
        nombre: cfg.prestador_nombre,
        logo: cfg.prestador_logo || null
      },
      yaFirmado: row.estado === 'firmado'
    });
  });

  router.post('/consentimientos/firmar/:token', async (req, res) => {
    const row = await getConsentimientoDetalle(req.params.token, true);
    if (!row) return res.status(404).json({ error: 'Consentimiento no encontrado' });
    if (row.estado === 'firmado') {
      return res.status(400).json({ error: 'Este consentimiento ya fue firmado' });
    }
    if (row.estado === 'anulado') {
      return res.status(400).json({ error: 'Este consentimiento fue anulado' });
    }
    const { firma_paciente, acepto } = req.body || {};
    if (!acepto) {
      return res.status(400).json({ error: 'Debe aceptar el consentimiento para firmar' });
    }
    if (!firma_paciente || !String(firma_paciente).startsWith('data:image')) {
      return res.status(400).json({ error: 'Firma del paciente requerida' });
    }

    const esp = await db.prepare('SELECT firma_digital FROM especialistas WHERE id = ?').get(row.especialista_id);
    const ip =
      req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim() ||
      req.socket?.remoteAddress ||
      null;

    await db.prepare(
      `UPDATE consentimientos SET
        estado = 'firmado',
        firma_paciente = ?,
        firma_especialista_snapshot = ?,
        fecha_firma = datetime('now','localtime'),
        firmado_en_ip = ?,
        pdf_generado = 1
       WHERE id = ?`
    ).run(firma_paciente, esp?.firma_digital || null, ip, row.id);

    res.json({ ok: true, id: row.id, estado: 'firmado' });
  });

  router.get('/consentimientos/firmar/:token/pdf', async (req, res) => {
    const row = await getConsentimientoDetalle(req.params.token, true);
    if (!row) return res.status(404).json({ error: 'Consentimiento no encontrado' });
    try {
      const buf = await generarConsentimientoPdf(await toPdfPayload(row));
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `inline; filename="consentimiento_${row.numero_identificacion || row.id}.pdf"`
      );
      res.send(buf);
    } catch (e) {
      res.status(500).json({ error: e.message || 'Error al generar PDF' });
    }
  });

  // IPs LAN para que el celular en Wi‑Fi abra el módulo de firma (sin menú clínico).
  router.get('/firma-lan', authRequired, async (_req, res) => {
    const urls = lanHttpBases(PORT);
    res.json({
      port: PORT,
      urls,
      preferred: urls[0] || `http://localhost:${PORT}`,
      nota:
        'En el celular/tablet conectado al Wi‑Fi del consultorio abra la URL con la IP del PC del servidor (cable). No use localhost.'
    });
  });

  router.get('/plantillas-consentimiento', authRequired, listarPlantillasConsentimiento);
  router.post('/plantillas-consentimiento', authRequired, guardarPlantillaConsentimiento);
  router.delete('/plantillas-consentimiento', authRequired, borrarPlantillaConsentimiento);
  router.get('/consentimientos/plantillas', authRequired, listarPlantillasConsentimiento);
  router.put('/consentimientos/plantillas', authRequired, guardarPlantillaConsentimiento);
  router.delete('/consentimientos/plantillas', authRequired, borrarPlantillaConsentimiento);

  // ---- Protegidas (listado y alta de documentos) ----
  router.get('/consentimientos', authRequired, async (req, res) => {
    const { paciente_id, estado } = req.query;
    let sql = `SELECT c.id, c.titulo, c.procedimiento, c.especialidad, c.estado, c.token, c.fecha_creacion, c.fecha_firma,
        p.nombres || ' ' || p.apellidos AS paciente_nombre,
        p.numero_identificacion,
        e.nombres || ' ' || e.apellidos AS especialista_nombre
       FROM consentimientos c
       JOIN pacientes p ON p.id = c.paciente_id
       JOIN especialistas e ON e.id = c.especialista_id
       WHERE 1=1`;
    const params = [];
    if (paciente_id) {
      sql += ' AND c.paciente_id = ?';
      params.push(paciente_id);
    }
    if (estado) {
      sql += ' AND c.estado = ?';
      params.push(estado);
    }
    sql += ' ORDER BY c.id DESC LIMIT 100';
    res.json(await db.prepare(sql).all(...params));
  });

  router.get('/consentimientos/:id(\\d+)', authRequired, async (req, res) => {
    const row = await getConsentimientoDetalle(req.params.id, false);
    if (!row) return res.status(404).json({ error: 'No encontrado' });
    res.json(row);
  });

  router.post('/consentimientos', authRequired, async (req, res) => {
    const b = req.body || {};
    if (!b.paciente_id || !b.especialista_id || !b.procedimiento) {
      return res.status(400).json({ error: 'paciente_id, especialista_id y procedimiento son obligatorios' });
    }
    const esp = await db.prepare('SELECT * FROM especialistas WHERE id = ?').get(b.especialista_id);
    if (!esp) return res.status(404).json({ error: 'Especialista no encontrado' });
    if (!esp.firma_digital) {
      return res.status(400).json({
        error: 'El odontólogo no tiene firma digital cargada. Cárguela en Agenda → Especialistas.'
      });
    }
    const pac = await db.prepare('SELECT id FROM pacientes WHERE id = ?').get(b.paciente_id);
    if (!pac) return res.status(404).json({ error: 'Paciente no encontrado' });

    const cfg = await getConfigMap();
    const customMap = await getCustomMap();
    const resuelto = resolverContenidoYTitulo({
      especialidad: b.especialidad || esp.especialidad || '',
      contenidoManual: b.contenido,
      tituloManual: b.titulo,
      customMap,
      plantillaGeneral: cfg.consentimiento_plantilla || '',
      prestadorNombre: cfg.prestador_nombre,
      procedimiento: b.procedimiento,
      clavePlantilla: b.plantilla_clave
    });
    if (!String(resuelto.contenido || '').trim()) {
      return res.status(400).json({
        error:
          'No hay texto de consentimiento. Elija una plantilla nativa, cree una personalizada o pegue el contenido.'
      });
    }
    const contenido = resuelto.contenido;
    const titulo = resuelto.titulo;
    const token = randomUUID().replace(/-/g, '');
    const especialidad = b.especialidad || esp.especialidad || null;

    const info = await db
      .prepare(
        `INSERT INTO consentimientos
         (paciente_id, especialista_id, historia_id, especialidad, titulo, procedimiento, contenido, token,
          firma_especialista_snapshot, creado_por)
         VALUES (?,?,?,?,?,?,?,?,?,?)`
      )
      .run(
        b.paciente_id,
        b.especialista_id,
        b.historia_id || null,
        especialidad,
        titulo,
        b.procedimiento,
        contenido,
        token,
        esp.firma_digital,
        req.user?.id || null
      );

    res.status(201).json(await getConsentimientoDetalle(info.lastInsertRowid, false));
  });

  router.post('/consentimientos/lote', authRequired, async (req, res) => {
    const b = req.body || {};
    if (!b.paciente_id || !b.especialista_id || !Array.isArray(b.items) || !b.items.length) {
      return res.status(400).json({ error: 'paciente_id, especialista_id e items[] son obligatorios' });
    }
    const esp = await db.prepare('SELECT * FROM especialistas WHERE id = ?').get(b.especialista_id);
    if (!esp) return res.status(404).json({ error: 'Especialista no encontrado' });
    if (!esp.firma_digital) {
      return res.status(400).json({
        error: 'El odontólogo no tiene firma digital cargada. Cárguela en Agenda → Especialistas.'
      });
    }
    const pac = await db.prepare('SELECT id FROM pacientes WHERE id = ?').get(b.paciente_id);
    if (!pac) return res.status(404).json({ error: 'Paciente no encontrado' });

    const cfg = await getConfigMap();
    const customMap = await getCustomMap();
    const especialidad = b.especialidad || esp.especialidad || null;
    const creados = [];

    for (const item of b.items) {
      if (!item.procedimiento) continue;
      const resuelto = resolverContenidoYTitulo({
        especialidad: item.especialidad || especialidad || '',
        contenidoManual: item.contenido || b.contenido,
        tituloManual: item.titulo || b.titulo,
        customMap,
        plantillaGeneral: cfg.consentimiento_plantilla || '',
        prestadorNombre: cfg.prestador_nombre,
        procedimiento: item.procedimiento,
        clavePlantilla: b.plantilla_clave
      });
      if (!String(resuelto.contenido || '').trim()) continue;
      const token = randomUUID().replace(/-/g, '');
      const info = await db
        .prepare(
          `INSERT INTO consentimientos
           (paciente_id, especialista_id, historia_id, especialidad, titulo, procedimiento, contenido, token,
            firma_especialista_snapshot, creado_por)
           VALUES (?,?,?,?,?,?,?,?,?,?)`
        )
        .run(
          b.paciente_id,
          b.especialista_id,
          b.historia_id || null,
          item.especialidad || especialidad,
          item.titulo || resuelto.titulo,
          item.procedimiento,
          item.contenido || resuelto.contenido,
          token,
          esp.firma_digital,
          req.user?.id || null
        );
      creados.push(await getConsentimientoDetalle(info.lastInsertRowid, false));
    }

    if (!creados.length) {
      return res.status(400).json({ error: 'Ningún procedimiento válido en items' });
    }
    res.status(201).json(creados);
  });

  router.post('/consentimientos/:id(\\d+)/anular', authRequired, async (req, res) => {
    const row = await db.prepare('SELECT * FROM consentimientos WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'No encontrado' });
    await db.prepare(`UPDATE consentimientos SET estado = 'anulado' WHERE id = ?`).run(req.params.id);
    res.json(await getConsentimientoDetalle(req.params.id, false));
  });

  router.get('/consentimientos/:id(\\d+)/pdf', authRequired, async (req, res) => {
    const row = await getConsentimientoDetalle(req.params.id, false);
    if (!row) return res.status(404).json({ error: 'No encontrado' });
    try {
      const buf = await generarConsentimientoPdf(await toPdfPayload(row));
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="consentimiento_${row.numero_identificacion || row.id}.pdf"`
      );
      res.send(buf);
    } catch (e) {
      res.status(500).json({ error: e.message || 'Error al generar PDF' });
    }
  });
}
