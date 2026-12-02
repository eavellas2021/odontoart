/**
 * Factura CUPS con la estructura de FE13477.json.
 * No altera el generador RIPS existente.
 * codServicio sale del código de la especialidad del especialista.
 * Si esa especialidad no tiene código, consulta usa 311 y procedimiento 748.
 */
const COD_SERVICIO_CONSULTA = 311;
const COD_SERVICIO_PROCEDIMIENTO = 748;

const CLAVES_RAIZ = ['numDocumentoIdObligado', 'numFactura', 'tipoNota', 'numNota', 'usuarios'];
const CLAVES_USUARIO = [
  'tipoDocumentoIdentificacion',
  'numDocumentoIdentificacion',
  'tipoUsuario',
  'fechaNacimiento',
  'codSexo',
  'codPaisResidencia',
  'codMunicipioResidencia',
  'codZonaTerritorialResidencia',
  'incapacidad',
  'consecutivo',
  'codPaisOrigen',
  'servicios'
];
const CLAVES_CONSULTA = [
  'codPrestador',
  'fechaInicioAtencion',
  'numAutorizacion',
  'codConsulta',
  'modalidadGrupoServicioTecSal',
  'grupoServicios',
  'codServicio',
  'finalidadTecnologiaSalud',
  'causaMotivoAtencion',
  'codDiagnosticoPrincipal',
  'codDiagnosticoRelacionado1',
  'codDiagnosticoRelacionado2',
  'codDiagnosticoRelacionado3',
  'tipoDiagnosticoPrincipal',
  'tipoDocumentoIdentificacion',
  'numDocumentoIdentificacion',
  'vrServicio',
  'conceptoRecaudo',
  'valorPagoModerador',
  'numFEVPagoModerador',
  'consecutivo'
];
const CLAVES_PROCEDIMIENTO = [
  'codPrestador',
  'fechaInicioAtencion',
  'idMIPRES',
  'numAutorizacion',
  'codProcedimiento',
  'viaIngresoServicioSalud',
  'modalidadGrupoServicioTecSal',
  'grupoServicios',
  'codServicio',
  'finalidadTecnologiaSalud',
  'tipoDocumentoIdentificacion',
  'numDocumentoIdentificacion',
  'codDiagnosticoPrincipal',
  'codDiagnosticoRelacionado',
  'codComplicacion',
  'vrServicio',
  'conceptoRecaudo',
  'valorPagoModerador',
  'numFEVPagoModerador',
  'consecutivo'
];

export function generarFacturaCups({
  prestadorNit,
  codPrestador,
  numFactura,
  registros,
  getTarifa,
  cupsTipos = {}
}) {
  const tarifa = (codigo) => (typeof getTarifa === 'function' ? getTarifa(codigo) || 0 : 0);
  const prestador = String(codPrestador || '').trim();
  const nit = String(prestadorNit || '').replace(/\D/g, '');
  const factura = String(numFactura || '').trim();
  if (!nit) throw new Error('Configure el NIT del prestador');
  if (!prestador) throw new Error('Configure el código de habilitación del prestador');
  if (!factura) throw new Error('Indique el número de factura');

  const usuarios = registros.map((reg, idx) => {
    const p = reg.paciente || {};
    const h = reg.historia || {};
    const docPaciente = String(p.numero_identificacion || '').trim();
    const docMedico = String(h.especialista_documento || '').trim();
    const nacimiento = fechaDia(p.fecha_nacimiento);
    const dx = primerDiagnostico(reg);
    if (!p.tipo_identificacion || !docPaciente) throw new Error('El paciente no tiene documento de identificación');
    if (!nacimiento) throw new Error('El paciente no tiene fecha de nacimiento');
    if (!p.sexo) throw new Error('El paciente no tiene sexo');
    if (!docMedico) throw new Error('El especialista de la historia no tiene documento de identificación');
    if (!dx) throw new Error('La historia no tiene diagnóstico CIE-10');

    const lineas = h.sesion_procedimientos || [];
    if (!lineas.length) throw new Error('Registre los procedimientos CUPS de la sesión antes de generar la factura');

    const consultas = [];
    const procedimientos = [];
    for (const it of lineas) {
      const cups = String(it.cups_codigo || '').trim();
      const autorizacion = String(it.numero_autorizacion || h.numero_autorizacion || '').trim();
      if (!cups) throw new Error('Hay un procedimiento de la sesión sin código CUPS');
      if (!autorizacion) throw new Error(`El CUPS ${cups} no tiene número de autorización`);
      const cantidad = Math.max(1, Number(it.cantidad) || 1);
      const valor = it.valor_unitario != null && it.valor_unitario !== ''
        ? Number(it.valor_unitario) || 0
        : tarifa(cups);
      const esConsulta = esConsultaCups(cups, cupsTipos);
      const codServicio = codServicioAtencion(
        h,
        esConsulta ? COD_SERVICIO_CONSULTA : COD_SERVICIO_PROCEDIMIENTO
      );
      for (let n = 0; n < cantidad; n += 1) {
        if (esConsulta) {
          consultas.push(
            consulta({
              prestador,
              fecha: h.fecha,
              autorizacion,
              cups,
              dx,
              docMedico,
              valor,
              consecutivo: consultas.length + 1,
              codServicio
            })
          );
        } else {
          procedimientos.push(
            procedimiento({
              prestador,
              fecha: h.fecha,
              autorizacion,
              cups,
              dx,
              docMedico,
              valor,
              consecutivo: procedimientos.length + 1,
              codServicio
            })
          );
        }
      }
    }

    const servicios = {};
    if (consultas.length) servicios.consultas = consultas;
    if (procedimientos.length) servicios.procedimientos = procedimientos;

    return {
      tipoDocumentoIdentificacion: p.tipo_identificacion,
      numDocumentoIdentificacion: docPaciente,
      tipoUsuario: '06',
      fechaNacimiento: nacimiento,
      codSexo: p.sexo,
      codPaisResidencia: '170',
      codMunicipioResidencia: p.codigo_municipio || '11001',
      codZonaTerritorialResidencia: p.zona || '01',
      incapacidad: (reg.incapacidades || []).length ? 'SI' : 'NO',
      consecutivo: idx + 1,
      codPaisOrigen: '170',
      servicios
    };
  });

  const json = {
    numDocumentoIdObligado: nit,
    numFactura: factura,
    tipoNota: null,
    numNota: null,
    usuarios
  };
  validarFacturaCups(json);
  return json;
}

export function validarFacturaCups(json) {
  exigirClaves(json, CLAVES_RAIZ, 'la factura');
  if (!Array.isArray(json.usuarios) || !json.usuarios.length) {
    throw new Error('La factura no tiene usuarios');
  }
  for (const usuario of json.usuarios) {
    exigirClaves(usuario, CLAVES_USUARIO, 'el usuario');
    const servicios = usuario.servicios || {};
    const grupos = Object.keys(servicios);
    if (!grupos.length) throw new Error('La factura no tiene consultas ni procedimientos');
    for (const grupo of grupos) {
      if (grupo !== 'consultas' && grupo !== 'procedimientos') {
        throw new Error(`La factura incluye un grupo no permitido: ${grupo}`);
      }
    }
    for (const item of servicios.consultas || []) exigirClaves(item, CLAVES_CONSULTA, 'la consulta');
    for (const item of servicios.procedimientos || []) exigirClaves(item, CLAVES_PROCEDIMIENTO, 'el procedimiento');
  }
  return true;
}

function consulta({ prestador, fecha, autorizacion, cups, dx, docMedico, valor, consecutivo, codServicio }) {
  return {
    codPrestador: prestador,
    fechaInicioAtencion: fechaHora(fecha, '08:00'),
    numAutorizacion: autorizacion,
    codConsulta: String(cups),
    modalidadGrupoServicioTecSal: '01',
    grupoServicios: '01',
    codServicio: codServicio ?? COD_SERVICIO_CONSULTA,
    finalidadTecnologiaSalud: '16',
    causaMotivoAtencion: '38',
    codDiagnosticoPrincipal: dx,
    codDiagnosticoRelacionado1: null,
    codDiagnosticoRelacionado2: null,
    codDiagnosticoRelacionado3: null,
    tipoDiagnosticoPrincipal: '01',
    tipoDocumentoIdentificacion: 'CC',
    numDocumentoIdentificacion: docMedico,
    vrServicio: Number(valor) || 0,
    conceptoRecaudo: '05',
    valorPagoModerador: 0,
    numFEVPagoModerador: null,
    consecutivo
  };
}

function procedimiento({ prestador, fecha, autorizacion, cups, dx, docMedico, valor, consecutivo, codServicio }) {
  return {
    codPrestador: prestador,
    fechaInicioAtencion: fechaHora(fecha, '08:30'),
    idMIPRES: null,
    numAutorizacion: autorizacion,
    codProcedimiento: String(cups),
    viaIngresoServicioSalud: '02',
    modalidadGrupoServicioTecSal: '01',
    grupoServicios: '01',
    codServicio: codServicio ?? COD_SERVICIO_PROCEDIMIENTO,
    finalidadTecnologiaSalud: '16',
    tipoDocumentoIdentificacion: 'CC',
    numDocumentoIdentificacion: docMedico,
    codDiagnosticoPrincipal: dx,
    codDiagnosticoRelacionado: null,
    codComplicacion: null,
    vrServicio: Number(valor) || 0,
    conceptoRecaudo: '05',
    valorPagoModerador: 0,
    numFEVPagoModerador: null,
    consecutivo
  };
}

function exigirClaves(obj, claves, nombre) {
  const actuales = Object.keys(obj);
  if (actuales.length !== claves.length || claves.some((k, i) => actuales[i] !== k)) {
    throw new Error(`La estructura de ${nombre} no coincide con FE13477`);
  }
}

function codServicioAtencion(historia, fallback) {
  const propio = historia?.cod_servicio_especialidad;
  if (propio !== null && propio !== undefined && propio !== '') return propio;
  return fallback;
}

function esConsultaCups(codigo, cupsTipos) {
  const tipo = cupsTipos?.[codigo];
  if (tipo === 'consulta') return true;
  if (tipo === 'procedimiento') return false;
  return String(codigo || '').startsWith('890');
}

function fechaDia(valor) {
  const s = String(valor || '').trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

function fechaHora(valor, hora) {
  const dia = fechaDia(valor);
  return dia ? `${dia} ${hora}` : null;
}

function codigoCie(valor) {
  const s = String(valor || '').trim().toUpperCase().replace(/[\s.]/g, '');
  return s || null;
}

function primerDiagnostico(reg) {
  const deHistoria = codigoCie(reg.historia?.diagnostico_cie);
  if (deHistoria) return deHistoria;
  const conCie = (reg.dientes || []).find((d) => codigoCie(d.diagnostico_cie));
  return conCie ? codigoCie(conCie.diagnostico_cie) : null;
}

