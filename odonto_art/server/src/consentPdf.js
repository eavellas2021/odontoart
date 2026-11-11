import PDFDocument from 'pdfkit';
import { calcularEdad } from './catalogs.js';

function dataUrlToBuffer(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const m = dataUrl.match(/^data:image\/\w+;base64,(.+)$/);
  if (!m) return null;
  return Buffer.from(m[1], 'base64');
}

/**
 * Genera PDF de consentimiento informado con firmas.
 * @returns {Promise<Buffer>}
 */
export function generarConsentimientoPdf({ config, consentimiento, paciente, especialista }) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'LETTER', margin: 50 });
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const nombreIps = config.prestador_nombre || 'IPS OdontoArt';
      const logoBuf = dataUrlToBuffer(config.prestador_logo);

      if (logoBuf) {
        try {
          doc.image(logoBuf, 50, 40, { width: 60, height: 60, fit: [60, 60] });
        } catch {
          /* ignore bad logo */
        }
      }

      doc
        .fontSize(14)
        .fillColor('#0f2a32')
        .text(nombreIps, logoBuf ? 120 : 50, 45, { continued: false });
      doc.fontSize(9).fillColor('#444');
      if (config.prestador_nit) doc.text(`NIT: ${config.prestador_nit}`);
      if (config.prestador_direccion) doc.text(config.prestador_direccion);
      if (config.prestador_telefono) doc.text(`Tel: ${config.prestador_telefono}`);

      doc.moveDown(1.5);
      doc
        .fontSize(13)
        .fillColor('#0d7a7a')
        .text(consentimiento.titulo || 'CONSENTIMIENTO INFORMADO', { align: 'center', underline: true });
      doc.moveDown(0.8);

      doc.fontSize(10).fillColor('#000');
      doc.text(`Procedimiento / acto: ${consentimiento.procedimiento}`);
      doc.text(
        `Fecha del documento: ${consentimiento.fecha_firma || consentimiento.fecha_creacion || ''}`
      );
      doc.moveDown(0.6);

      doc.fontSize(11).fillColor('#0f2a32').text('Datos del paciente', { underline: true });
      doc.fontSize(10).fillColor('#000');
      doc.text(`Nombre: ${paciente.nombres} ${paciente.apellidos}`);
      doc.text(
        `Identificación: ${paciente.tipo_identificacion} ${paciente.numero_identificacion}`
      );
      doc.text(
        `Fecha de nacimiento: ${paciente.fecha_nacimiento} · Edad: ${calcularEdad(paciente.fecha_nacimiento) ?? '—'}`
      );
      if (paciente.telefono_movil) doc.text(`Teléfono: ${paciente.telefono_movil}`);
      doc.moveDown(0.6);

      doc.fontSize(11).fillColor('#0f2a32').text('Profesional tratante', { underline: true });
      doc.fontSize(10).fillColor('#000');
      doc.text(`Odontólogo(a): ${especialista.nombres} ${especialista.apellidos}`);
      doc.text(`Especialidad: ${especialista.especialidad}`);
      if (especialista.registro_medico) {
        doc.text(`Registro profesional: ${especialista.registro_medico}`);
      }
      doc.moveDown(0.8);

      doc.fontSize(11).fillColor('#0f2a32').text('Contenido del consentimiento', { underline: true });
      doc.moveDown(0.3);
      doc.fontSize(9.5).fillColor('#000').text(consentimiento.contenido || '', {
        align: 'justify',
        lineGap: 2
      });
      doc.moveDown(1.2);

      const yFirmas = Math.min(doc.y, 620);
      doc.y = Math.max(yFirmas, doc.y);

      const firmaEsp =
        dataUrlToBuffer(consentimiento.firma_especialista_snapshot) ||
        dataUrlToBuffer(especialista.firma_digital);
      const firmaPac = dataUrlToBuffer(consentimiento.firma_paciente);

      const col1 = 50;
      const col2 = 320;

      doc.fontSize(10).fillColor('#0f2a32').text('Firma del odontólogo(a)', col1, doc.y);
      doc.fontSize(10).text('Firma del paciente / representante', col2, doc.y);
      doc.moveDown(0.3);
      const yImg = doc.y;

      if (firmaEsp) {
        try {
          doc.image(firmaEsp, col1, yImg, { width: 160, height: 60, fit: [160, 60] });
        } catch {
          doc.rect(col1, yImg, 160, 60).stroke('#ccc');
        }
      } else {
        doc.rect(col1, yImg, 160, 60).stroke('#ccc');
        doc.fontSize(8).fillColor('#888').text('(Sin firma cargada)', col1 + 30, yImg + 25);
      }

      if (firmaPac) {
        try {
          doc.image(firmaPac, col2, yImg, { width: 160, height: 60, fit: [160, 60] });
        } catch {
          doc.rect(col2, yImg, 160, 60).stroke('#ccc');
        }
      } else {
        doc.rect(col2, yImg, 160, 60).stroke('#ccc');
        doc.fontSize(8).fillColor('#888').text('(Pendiente de firma)', col2 + 35, yImg + 25);
      }

      doc.y = yImg + 70;
      doc
        .moveTo(col1, doc.y)
        .lineTo(col1 + 180, doc.y)
        .stroke('#333');
      doc
        .moveTo(col2, doc.y)
        .lineTo(col2 + 180, doc.y)
        .stroke('#333');
      doc.moveDown(0.3);
      doc
        .fontSize(8)
        .fillColor('#333')
        .text(`${especialista.nombres} ${especialista.apellidos}`, col1, doc.y, { width: 180 });
      doc.text(`${paciente.nombres} ${paciente.apellidos}`, col2, doc.y, { width: 180 });
      doc.moveDown(1.5);

      doc
        .fontSize(7)
        .fillColor('#666')
        .text(
          `Documento generado por OdontoArt · Estado: ${consentimiento.estado}` +
            (consentimiento.fecha_firma ? ` · Firmado: ${consentimiento.fecha_firma}` : '') +
            (consentimiento.firmado_en_ip ? ` · IP: ${consentimiento.firmado_en_ip}` : ''),
          50,
          740,
          { width: 500, align: 'center' }
        );

      doc.end();
    } catch (e) {
      reject(e);
    }
  });
}
