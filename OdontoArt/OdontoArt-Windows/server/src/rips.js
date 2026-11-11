import { calcularEdad } from './catalogs.js';
import { mapTratamientoACups } from './data/cups.js';

/**
 * Genera RIPS JSON según estructura vigente
 * (Res. 2275/2023 actualizada por Res. 948/2026 - Documento Técnico 1).
 */
export function generarRips({
  prestadorNit,
  numFactura = null,
  tipoNota = null,
  numNota = null,
  registros,
  getTarifa
}) {
  const tarifa = (codigo) => {
    if (typeof getTarifa === 'function') return getTarifa(codigo) || 0;
    return 0;
  };

  const usuarios = registros.map((reg, idx) => {
    const p = reg.paciente;
    const h = reg.historia;
    const tieneIncapacidad = (reg.incapacidades || []).length > 0;
    const facturaItems = reg.facturaItems || [];

    const consultaItem = facturaItems.find((i) => i.cups_codigo?.startsWith('8907'));
    const codConsulta = consultaItem?.cups_codigo || '890701';
    const vrConsulta = consultaItem?.valor_total ?? tarifa(codConsulta);

    const consultas = [
      {
        codPrestador: prestadorNit,
        fechaInicioAtencion: `${h.fecha} 08:00`,
        numAutorizacion: p.numero_autorizacion || null,
        codConsulta,
        modalidadGrupoServicioTecSal: '01',
        grupoServicios: '01',
        codServicio: 325,
        finalidadTecnologiaSalud: '15',
        causaMotivoAtencion: '38',
        codDiagnosticoPrincipal: primerDiagnostico(reg) || 'K02.1',
        codDiagnosticoRelacionado1: null,
        codDiagnosticoRelacionado2: null,
        codDiagnosticoRelacionado3: null,
        tipoDiagnosticoPrincipal: '01',
        tipoDocumentoIdentificacion: 'CC',
        numDocumentoIdentificacion: prestadorNit,
        vrServicio: Number(vrConsulta) || 0,
        conceptoRecaudo: '05',
        valorPagoModerador: 0,
        numFEVPagoModerador: null,
        consecutivo: 1
      }
    ];

    let procedimientos;
    if (facturaItems.length) {
      procedimientos = facturaItems
        .filter((i) => !String(i.cups_codigo).startsWith('8907'))
        .map((item, i) => ({
          codPrestador: prestadorNit,
          fechaInicioAtencion: `${h.fecha} 08:30`,
          idMIPRES: null,
          numAutorizacion: p.numero_autorizacion || null,
          codProcedimiento: item.cups_codigo,
          viaIngresoServicioSalud: '01',
          modalidadGrupoServicioTecSal: '01',
          grupoServicios: '01',
          codServicio: 325,
          finalidadTecnologiaSalud: '15',
          tipoDocumentoIdentificacion: 'CC',
          numDocumentoIdentificacion: prestadorNit,
          codDiagnosticoPrincipal: primerDiagnostico(reg) || 'K02.1',
          codDiagnosticoRelacionado: null,
          codComplicacion: null,
          vrServicio: Number(item.valor_total) || 0,
          conceptoRecaudo: '05',
          valorPagoModerador: 0,
          numFEVPagoModerador: null,
          consecutivo: i + 1,
          diente: item.diente || null
        }));
    } else {
      procedimientos = (reg.dientes || [])
        .filter((d) => d.tratamiento)
        .map((d, i) => {
          const cups = mapTratamientoACups(d.tratamiento);
          return {
            codPrestador: prestadorNit,
            fechaInicioAtencion: `${h.fecha} 08:30`,
            idMIPRES: null,
            numAutorizacion: p.numero_autorizacion || null,
            codProcedimiento: cups,
            viaIngresoServicioSalud: '01',
            modalidadGrupoServicioTecSal: '01',
            grupoServicios: '01',
            codServicio: 325,
            finalidadTecnologiaSalud: '15',
            tipoDocumentoIdentificacion: 'CC',
            numDocumentoIdentificacion: prestadorNit,
            codDiagnosticoPrincipal: d.diagnostico_cie || 'K02.1',
            codDiagnosticoRelacionado: null,
            codComplicacion: null,
            vrServicio: tarifa(cups),
            conceptoRecaudo: '05',
            valorPagoModerador: 0,
            numFEVPagoModerador: null,
            consecutivo: i + 1,
            diente: d.numero_diente
          };
        });
    }

    const medicamentos = (reg.formulas || []).flatMap((f, fi) => {
      let meds = [];
      try {
        meds = typeof f.medicamentos === 'string' ? JSON.parse(f.medicamentos) : f.medicamentos;
      } catch {
        meds = [{ nombre: f.medicamentos, cantidad: 1 }];
      }
      return (meds || []).map((m, mi) => ({
        codPrestador: prestadorNit,
        numAutorizacion: null,
        idMIPRES: null,
        fechaDispensAdmon: f.fecha,
        codDiagnosticoPrincipal: primerDiagnostico(reg) || 'K02.1',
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
        numDocumentoIdentificacion: prestadorNit,
        vrUnitMedicamento: Number(m.valor) || 0,
        vrServicio: (Number(m.valor) || 0) * (Number(m.cantidad) || 1),
        conceptoRecaudo: '05',
        valorPagoModerador: 0,
        numFEVPagoModerador: null,
        consecutivo: fi * 10 + mi + 1
      }));
    });

    const otrosServicios = (reg.ordenes || []).map((o, i) => {
      const cups = o.tipo === 'imagen' ? '236101' : 'SINCOD';
      const valor = cups === 'SINCOD' ? 0 : tarifa(cups);
      return {
        codPrestador: prestadorNit,
        numAutorizacion: p.numero_autorizacion || null,
        idMIPRES: null,
        fechaSuministroTecnologia: o.fecha,
        tipoOS: o.tipo === 'imagen' ? '02' : '01',
        codTecnologiaSalud: cups,
        nomTecnologiaSalud: o.examenes,
        cantidadOS: 1,
        tipoDocumentoIdentificacion: 'CC',
        numDocumentoIdentificacion: prestadorNit,
        vrUnitOS: valor,
        vrServicio: valor,
        conceptoRecaudo: '05',
        valorPagoModerador: 0,
        numFEVPagoModerador: null,
        consecutivo: i + 1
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
    _meta: {
      versionNormativa: 'Resolución 948 de 2026 / Documento Técnico 1 (estructura JSON RIPS)',
      generadoPor: 'OdontoArt',
      fechaGeneracion: new Date().toISOString()
    },
    numDocumentoIdObligado: prestadorNit,
    numFactura: numFactura,
    tipoNota: tipoNota,
    numNota: numNota,
    usuarios
  };
}

function primerDiagnostico(reg) {
  const conCie = (reg.dientes || []).find((d) => d.diagnostico_cie);
  if (conCie) return conCie.diagnostico_cie;
  if (reg.endodoncias?.[0]?.diagnostico) return 'K04.0';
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
