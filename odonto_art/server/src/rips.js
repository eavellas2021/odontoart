import { calcularEdad } from './catalogs.js';
import { findCups, mapTratamientoACups } from './data/cups.js';

/**
 * Genera RIPS JSON según estructura vigente
 * (Res. 2275/2023 actualizada por Res. 948/2026 - Documento Técnico 1).
 */
export function generarRips({
  prestadorNit,
  codPrestador = null,
  numFactura = null,
  tipoNota = null,
  numNota = null,
  registros,
  getTarifa,
  cupsTipos = {}
}) {
  const tarifa = (codigo) => {
    if (typeof getTarifa === 'function') return getTarifa(codigo) || 0;
    return 0;
  };
  const codigoPrestador = String(codPrestador || '').trim() || null;

  const usuarios = registros.map((reg, idx) => {
    const p = reg.paciente;
    const h = reg.historia;
    const tieneIncapacidad = (reg.incapacidades || []).length > 0;
    const docEspecialista = String(h.especialista_documento || '').trim() || null;
    const dx = primerDiagnostico(reg) || 'K021';
    const lineas = lineasCups(reg);

    let consultas;
    let procedimientos;
    if (lineas) {
      const deConsulta = lineas.filter((it) => esConsultaCups(it.cups_codigo, cupsTipos));
      const deProcedimiento = lineas.filter((it) => !esConsultaCups(it.cups_codigo, cupsTipos));
      const cupsConsultaAtencion = deConsulta[0]?.cups_codigo || null;
      consultas = deConsulta.map((it, i) =>
        armarConsulta({
          codigoPrestador,
          docEspecialista,
          fecha: h.fecha,
          autorizacion: it.numero_autorizacion || h.numero_autorizacion,
          codConsulta: it.cups_codigo,
          codServicio: codServicioAtencion(h, it.cups_codigo),
          diagnostico: dx,
          vrServicio: valorLinea(it, tarifa),
          consecutivo: i + 1
        })
      );
      procedimientos = deProcedimiento.map((it, i) =>
        armarProcedimiento({
          codigoPrestador,
          docEspecialista,
          fecha: h.fecha,
          autorizacion: it.numero_autorizacion || h.numero_autorizacion,
          codProcedimiento: it.cups_codigo,
          codServicio: codServicioAtencion(h, it.cups_codigo),
          diagnostico: dx,
          vrServicio: valorLinea(it, tarifa),
          consecutivo: i + 1
        })
      );
    } else {
      consultas = [
        armarConsulta({
          codigoPrestador,
          docEspecialista,
          fecha: h.fecha,
          autorizacion: h.numero_autorizacion,
          codConsulta: '890701',
          codServicio: codServicioAtencion(h, '890701'),
          diagnostico: dx,
          vrServicio: tarifa('890701'),
          consecutivo: 1
        })
      ];
      procedimientos = (reg.dientes || [])
        .filter((d) => d.tratamiento)
        .map((d, i) =>
          armarProcedimiento({
            codigoPrestador,
            docEspecialista,
            fecha: h.fecha,
            autorizacion: h.numero_autorizacion,
            codProcedimiento: mapTratamientoACups(d.tratamiento),
            codServicio: codServicioAtencion(h, '890701'),
            diagnostico: codigoCie(d.diagnostico_cie) || 'K021',
            vrServicio: tarifa(mapTratamientoACups(d.tratamiento)),
            consecutivo: i + 1
          })
        );
    }

    let consecMed = 0;
    const medicamentos = (reg.formulas || []).flatMap((f) => {
      let meds = [];
      try {
        meds = typeof f.medicamentos === 'string' ? JSON.parse(f.medicamentos) : f.medicamentos;
      } catch {
        meds = [{ nombre: f.medicamentos, cantidad: 1 }];
      }
      return (meds || []).map((m) => ({
        codPrestador: codigoPrestador,
        idMIPRES: null,
        fechaDispensAdmon: fechaHora(f.fecha, '08:00'),
        codDiagnosticoPrincipal: primerDiagnostico(reg) || 'K021',
        codDiagnosticoPrincipalCIE11: null,
        nomCodDiagnosticoPrincipalCIE11: null,
        codDiagnosticoRelacionado: null,
        tipoMedicamento: '01',
        codTecnologiaSalud: m.codigo || 'SINCOD',
        nomTecnologiaSalud: m.nombre || String(m),
        concentracionMedicamento: m.concentracion || 0,
        unidadMedida: m.unidad || 1,
        formaFarmaceutica: m.forma || null,
        unidadMinDispensa: 1,
        cantidadMedicamento: Number(m.cantidad) || 1,
        diasTratamiento: Number(m.dias) || 1,
        tipoDocumentoIdentificacion: 'CC',
        numDocumentoIdentificacion: docEspecialista,
        vrUnitMedicamento: Number(m.valor) || 0,
        vrDispensacion: 0,
        vrServicio: (Number(m.valor) || 0) * (Number(m.cantidad) || 1),
        conceptoRecaudo: '05',
        valorPagoModerador: 0,
        numFEVPagoModerador: null,
        consecutivo: ++consecMed,
        codigoVIDA: null
      }));
    });

    const otrosServicios = (reg.ordenes || []).map((o, i) => {
      const cups = o.tipo === 'imagen' ? '236101' : 'SINCOD';
      const valor = cups === 'SINCOD' ? 0 : tarifa(cups);
      return {
        codPrestador: codigoPrestador,
        numAutorizacion: h.numero_autorizacion || null,
        idMIPRES: null,
        fechaSuministroTecnologia: fechaHora(o.fecha, '08:00'),
        tipoOS: o.tipo === 'imagen' ? '02' : '01',
        codTecnologiaSalud: cups,
        nomTecnologiaSalud: o.examenes,
        cantidadOS: 1,
        tipoDocumentoIdentificacion: 'CC',
        numDocumentoIdentificacion: docEspecialista,
        vrUnitOS: valor,
        vrDispensacion: 0,
        vrServicio: valor,
        conceptoRecaudo: '05',
        valorPagoModerador: 0,
        numFEVPagoModerador: null,
        consecutivo: i + 1,
        codigoVIDA: null
      };
    });

    return {
      tipoDocumentoIdentificacion: p.tipo_identificacion,
      numDocumentoIdentificacion: p.numero_identificacion,
      tipoUsuario: mapTipoUsuario(p.tipo_afiliado),
      fechaNacimiento: p.fecha_nacimiento,
      codSexo: p.sexo || 'M',
      codPaisResidencia: '170',
      codMunicipioResidencia: p.codigo_municipio || '11001',
      codZonaTerritorialResidencia: p.zona || '01',
      incapacidad: tieneIncapacidad ? 'SI' : 'NO',
      consecutivo: idx + 1,
      codPaisOrigen: '170',
      registroSIRAS: null,
      servicios: {
        consultas,
        procedimientos: procedimientos.length ? procedimientos : undefined,
        medicamentos: medicamentos.length ? medicamentos : undefined,
        otrosServicios: otrosServicios.length ? otrosServicios : undefined
      }
    };
  });

  for (const u of usuarios) {
    for (const key of Object.keys(u.servicios)) {
      if (u.servicios[key] === undefined) delete u.servicios[key];
    }
  }

  return {
    numDocumentoIdObligado: prestadorNit,
    numFactura: numFactura,
    tipoNota: tipoNota,
    numNota: numNota,
    usuarios
  };
}

function lineasCups(reg) {
  const sesion = reg.historia?.sesion_procedimientos || [];
  if (sesion.length) return sesion;
  if ((reg.facturaItems || []).length) return reg.facturaItems;
  return null;
}

function valorLinea(it, tarifa) {
  if (it.valor_total != null && it.valor_total !== '') return Number(it.valor_total) || 0;
  const cant = Number(it.cantidad) || 1;
  const unit = it.valor_unitario != null && it.valor_unitario !== ''
    ? Number(it.valor_unitario)
    : tarifa(it.cups_codigo);
  return (Number(unit) || 0) * cant;
}

function codServicioAtencion(historia, fallbackCups) {
  const propio = historia?.cod_servicio_especialidad;
  if (propio !== null && propio !== undefined && propio !== '') return propio;
  return codigoServicio(fallbackCups);
}

function codigoServicio(cups) {
  const s = String(cups || '').trim();
  if (/^\d+$/.test(s)) return Number(s);
  return null;
}

function esConsultaCups(codigo, cupsTipos) {
  const tipo = cupsTipos?.[codigo] || findCups(codigo)?.tipo;
  if (tipo === 'consulta') return true;
  if (tipo === 'procedimiento') return false;
  return String(codigo || '').startsWith('890');
}

function armarConsulta({
  codigoPrestador,
  docEspecialista,
  fecha,
  autorizacion,
  codConsulta,
  codServicio,
  diagnostico,
  vrServicio,
  consecutivo
}) {
  return {
    codPrestador: codigoPrestador,
    fechaInicioAtencion: fechaHora(fecha, '08:00'),
    numAutorizacion: autorizacion || null,
    codConsulta,
    modalidadGrupoServicioTecSal: '01',
    grupoServicios: '01',
    codServicio,
    finalidadTecnologiaSalud: '15',
    causaMotivoAtencion: '38',
    codDiagnosticoPrincipal: diagnostico,
    codDiagnosticoPrincipalCIE11: null,
    nomCodDiagnosticoPrincipalCIE11: null,
    codDiagnosticoRelacionado1: null,
    codDiagnosticoRelacionado1CIE11: null,
    nomCodDiagnosticoRelacionado1CIE11: null,
    codDiagnosticoRelacionado2: null,
    codDiagnosticoRelacionado2CIE11: null,
    nomCodDiagnosticoRelacionado2CIE11: null,
    codDiagnosticoRelacionado3: null,
    codDiagnosticoRelacionado3CIE11: null,
    nomCodDiagnosticoRelacionado3CIE11: null,
    tipoDiagnosticoPrincipal: '01',
    tipoDocumentoIdentificacion: 'CC',
    numDocumentoIdentificacion: docEspecialista,
    vrServicio: Number(vrServicio) || 0,
    conceptoRecaudo: '05',
    valorPagoModerador: 0,
    numFEVPagoModerador: null,
    consecutivo,
    codigoVIDA: null
  };
}

function armarProcedimiento({
  codigoPrestador,
  docEspecialista,
  fecha,
  autorizacion,
  codProcedimiento,
  codServicio,
  diagnostico,
  vrServicio,
  consecutivo
}) {
  return {
    codPrestador: codigoPrestador,
    fechaInicioAtencion: fechaHora(fecha, '08:30'),
    idMIPRES: null,
    numAutorizacion: autorizacion || null,
    codProcedimiento,
    viaIngresoServicioSalud: '01',
    modalidadGrupoServicioTecSal: '01',
    grupoServicios: '01',
    codServicio,
    finalidadTecnologiaSalud: '15',
    tipoDocumentoIdentificacion: 'CC',
    numDocumentoIdentificacion: docEspecialista,
    codDiagnosticoPrincipal: diagnostico,
    codDiagnosticoPrincipalCIE11: null,
    nomCodDiagnosticoPrincipalCIE11: null,
    codDiagnosticoRelacionado: null,
    codComplicacion: null,
    codComplicacionCIE11: null,
    nomComplicacionCIE11: null,
    vrServicio: Number(vrServicio) || 0,
    conceptoRecaudo: '05',
    valorPagoModerador: 0,
    numFEVPagoModerador: null,
    consecutivo,
    codigoVIDA: null
  };
}

function fechaHora(valor, hora) {
  const s = String(valor || '').trim();
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(s)) return `${s.slice(0, 10)} ${s.slice(11, 16)}`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s} ${hora}`;
  return s || null;
}

function codigoCie(valor) {
  const s = String(valor || '')
    .trim()
    .toUpperCase()
    .replace(/[\s.]/g, '');
  return s || null;
}

function primerDiagnostico(reg) {
  const deHistoria = codigoCie(reg.historia?.diagnostico_cie);
  if (deHistoria) return deHistoria;
  const conCie = (reg.dientes || []).find((d) => codigoCie(d.diagnostico_cie));
  if (conCie) return codigoCie(conCie.diagnostico_cie);
  if (reg.endodoncias?.[0]?.diagnostico) return 'K040';
  return null;
}

function mapTipoUsuario(tipo) {
  if (!tipo) return '04';
  if (/^\d{2}$/.test(tipo)) return tipo;
  const map = {
    contributivo: '01',
    subsidiado: '02',
    vinculado: '03',
    particular: '04',
    beneficiario: '05'
  };
  return map[String(tipo).toLowerCase()] || '04';
}

export function enriquecerPaciente(p) {
  if (!p) return p;
  return { ...p, edad: calcularEdad(p.fecha_nacimiento) };
}
