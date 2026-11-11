import { randomUUID } from 'crypto';
import db from './db.js';
import { authRequired } from './auth.js';

async function getHistoriaFirma(tokenOrId, byToken = false) {
  const row = byToken
    ? await db
        .prepare(
          `SELECT h.id, h.fecha, h.motivo_consulta, h.firma_paciente_hc, h.firma_paciente_fecha, h.estado,
            p.nombres AS paciente_nombres, p.apellidos AS paciente_apellidos,
            p.tipo_identificacion, p.numero_identificacion,
            e.nombres AS esp_nombres, e.apellidos AS esp_apellidos, e.especialidad
           FROM historias_clinicas h
           JOIN pacientes p ON p.id = h.paciente_id
           LEFT JOIN especialistas e ON e.id = h.especialista_id
           WHERE h.firma_paciente_token = ?`
        )
        .get(tokenOrId)
    : await db
        .prepare(
          `SELECT h.id, h.fecha, h.motivo_consulta, h.firma_paciente_hc, h.firma_paciente_fecha,
            h.firma_paciente_token, h.estado,
            p.nombres AS paciente_nombres, p.apellidos AS paciente_apellidos,
            p.tipo_identificacion, p.numero_identificacion,
            e.nombres AS esp_nombres, e.apellidos AS esp_apellidos, e.especialidad
           FROM historias_clinicas h
           JOIN pacientes p ON p.id = h.paciente_id
           LEFT JOIN especialistas e ON e.id = h.especialista_id
           WHERE h.id = ?`
        )
        .get(tokenOrId);
  return row || null;
}

/** Rutas públicas de firma del paciente en HC (tablet/celular) */
export function registerHcSignatureRoutes(router) {
  router.get('/historias/firmar/:token', async (req, res) => {
    const row = await getHistoriaFirma(req.params.token, true);
    if (!row) return res.status(404).json({ error: 'Enlace de firma no válido' });
    const cfgRows = await db.prepare('SELECT clave, valor FROM configuracion').all();
    const cfg = Object.fromEntries(cfgRows.map((r) => [r.clave, r.valor]));
    res.json({
      id: row.id,
      fecha: row.fecha,
      motivo_consulta: row.motivo_consulta,
      paciente: {
        nombres: row.paciente_nombres,
        apellidos: row.paciente_apellidos,
        tipo_identificacion: row.tipo_identificacion,
        numero_identificacion: row.numero_identificacion
      },
      especialista: {
        nombres: row.esp_nombres,
        apellidos: row.esp_apellidos,
        especialidad: row.especialidad
      },
      prestador: {
        nombre: cfg.prestador_nombre,
        logo: cfg.prestador_logo || null
      },
      yaFirmado: !!row.firma_paciente_hc,
      firma_paciente_fecha: row.firma_paciente_fecha
    });
  });

  router.post('/historias/firmar/:token', async (req, res) => {
    const row = await getHistoriaFirma(req.params.token, true);
    if (!row) return res.status(404).json({ error: 'Enlace de firma no válido' });
    if (row.firma_paciente_hc) {
      return res.status(400).json({ error: 'La historia ya fue firmada por el paciente' });
    }
    const { firma_paciente, acepto } = req.body || {};
    if (!acepto) {
      return res.status(400).json({ error: 'Debe aceptar la firma de la historia clínica' });
    }
    if (!firma_paciente || !String(firma_paciente).startsWith('data:image')) {
      return res.status(400).json({ error: 'Firma del paciente requerida' });
    }
    await db
      .prepare(
        `UPDATE historias_clinicas SET
          firma_paciente_hc = ?,
          firma_paciente_fecha = NOW()
         WHERE id = ?`
      )
      .run(firma_paciente, row.id);
    res.json({ ok: true, id: row.id });
  });

  router.post('/historias/:id/firma-paciente/enlace', authRequired, async (req, res) => {
    const h = await db.prepare('SELECT id FROM historias_clinicas WHERE id = ?').get(req.params.id);
    if (!h) return res.status(404).json({ error: 'Historia no encontrada' });
    const token = randomUUID().replace(/-/g, '');
    await db.prepare('UPDATE historias_clinicas SET firma_paciente_token = ? WHERE id = ?').run(token, req.params.id);
    res.json({ token, path: `/firmar-hc/${token}` });
  });
}
