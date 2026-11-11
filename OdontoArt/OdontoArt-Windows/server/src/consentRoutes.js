import { randomUUID } from 'crypto';
import db from './db.js';
import { authRequired } from './auth.js';
import { generarConsentimientoPdf } from './consentPdf.js';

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
        tiene_firma: !!(row.firma_especialista_snapshot || row.firma_digital)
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

  // ---- Protegidas ----
  router.get('/consentimientos', authRequired, async (req, res) => {
    const { paciente_id, estado } = req.query;
    let sql = `SELECT c.id, c.titulo, c.procedimiento, c.estado, c.token, c.fecha_creacion, c.fecha_firma,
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

  router.get('/consentimientos/:id', authRequired, async (req, res) => {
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
    const contenido = b.contenido || cfg.consentimiento_plantilla || '';
    const titulo = b.titulo || 'Consentimiento informado odontológico';
    const token = randomUUID().replace(/-/g, '');

    const info = await db
      .prepare(
        `INSERT INTO consentimientos
         (paciente_id, especialista_id, historia_id, titulo, procedimiento, contenido, token,
          firma_especialista_snapshot, creado_por)
         VALUES (?,?,?,?,?,?,?,?,?)`
      )
      .run(
        b.paciente_id,
        b.especialista_id,
        b.historia_id || null,
        titulo,
        b.procedimiento,
        contenido,
        token,
        esp.firma_digital,
        req.user?.id || null
      );

    res.status(201).json(await getConsentimientoDetalle(info.lastInsertRowid, false));
  });

  router.post('/consentimientos/:id/anular', authRequired, async (req, res) => {
    const row = await db.prepare('SELECT * FROM consentimientos WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'No encontrado' });
    await db.prepare(`UPDATE consentimientos SET estado = 'anulado' WHERE id = ?`).run(req.params.id);
    res.json(await getConsentimientoDetalle(req.params.id, false));
  });

  router.get('/consentimientos/:id/pdf', authRequired, async (req, res) => {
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
