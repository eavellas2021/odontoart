import * as XLSX from 'xlsx';

const MESES = [
  'ENERO',
  'FEBRERO',
  'MARZO',
  'ABRIL',
  'MAYO',
  'JUNIO',
  'JULIO',
  'AGOSTO',
  'SEPTIEMBRE',
  'OCTUBRE',
  'NOVIEMBRE',
  'DICIEMBRE'
];

const COLUMNAS = [
  'CONSECUTIVO',
  'FECHA DE ATENCION',
  'TIPO DTO',
  'No. DTO',
  'REGIMEN',
  'NRO. AUTORIZACION',
  'PRIMER APELLIDO',
  'SEGUNDO APELLIDO',
  'PRIMER NOMBRE',
  'SEGUNDO NOMBRE',
  'FECHA NACIMIENTO',
  'SEXO',
  'CODIGO CUPS',
  'SERVICIO PRESTADO',
  'CANTIDAD',
  'VALOR UNITARIO',
  'CUOTA MODERADORA',
  'COPAGO',
  'No FACTURA',
  'CODIGO CIE10',
  'MUNICIPIO',
  'SECTOR',
  'FECHA DE FACTURA'
];

const REGIMEN = {
  '01': 'CONTRIBUTIVO',
  '02': 'SUBSIDIADO',
  '03': 'VINCULADO',
  '04': 'PARTICULAR',
  '05': 'BENEFICIARIO',
  '06': 'OTRO',
  '07': 'ESPECIAL'
};

function partirNombre(texto) {
  const partes = String(texto || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return [partes[0] || '', partes.slice(1).join(' ')];
}

function sexoNombre(codigo) {
  const s = String(codigo || '').trim().toUpperCase();
  if (s === 'M') return 'HOMBRE';
  if (s === 'F') return 'MUJER';
  if (s === 'I') return 'INDETERMINADO';
  return s;
}

function sectorNombre(zona) {
  const z = String(zona || '').trim();
  if (z === '01') return 'URBANO';
  if (z === '02') return 'RURAL';
  return z;
}

function regimenNombre(codigo) {
  const c = String(codigo || '').trim();
  if (REGIMEN[c]) return REGIMEN[c];
  return c.toUpperCase();
}

function fechaCorta(valor) {
  const s = String(valor || '').trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : s;
}

export function tituloRelacion(epsNombre, anio, mes) {
  const etiqueta = String(epsNombre || 'TODAS LAS EPS').trim().toUpperCase() || 'TODAS LAS EPS';
  return `RELACION DE PACIENTES DE ${etiqueta} ATENDIDOS EN EL MES DE ${MESES[mes - 1]} ${anio}`;
}

export function filasRelacion(registros) {
  return registros.map((r, i) => {
    const [primerApellido, segundoApellido] = partirNombre(r.apellidos);
    const [primerNombre, segundoNombre] = partirNombre(r.nombres);
    return [
      i + 1,
      fechaCorta(r.fecha_atencion),
      r.tipo_identificacion || '',
      r.numero_identificacion || '',
      regimenNombre(r.tipo_afiliado),
      r.autorizacion || '',
      primerApellido,
      segundoApellido,
      primerNombre,
      segundoNombre,
      fechaCorta(r.fecha_nacimiento),
      sexoNombre(r.sexo),
      r.cups_codigo || '',
      String(r.servicio || '').trim().toUpperCase(),
      Number(r.cantidad) || 0,
      Number(r.valor_unitario) || 0,
      0,
      0,
      r.numero_factura || '',
      String(r.diagnostico_cie || '').trim().toUpperCase(),
      String(r.ciudad || '').trim().toUpperCase(),
      sectorNombre(r.zona),
      fechaCorta(r.fecha_factura)
    ];
  });
}

export function lineasServiciosJson(json, fechaFactura, numeroFactura) {
  const salida = [];
  const fecha = fechaCorta(fechaFactura);
  const numero = String(numeroFactura || json?.numFactura || '').trim();
  for (const usuario of json?.usuarios || []) {
    const base = {
      tipo_identificacion: usuario.tipoDocumentoIdentificacion || '',
      numero_identificacion: String(usuario.numDocumentoIdentificacion || '').trim(),
      tipo_afiliado: usuario.tipoUsuario || '',
      fecha_nacimiento: usuario.fechaNacimiento || '',
      sexo: usuario.codSexo || '',
      numero_factura: numero,
      fecha_factura: fecha
    };
    const servicios = usuario.servicios || {};
    for (const consulta of servicios.consultas || []) {
      salida.push({
        ...base,
        fecha_atencion: consulta.fechaInicioAtencion,
        autorizacion: consulta.numAutorizacion || '',
        cups_codigo: consulta.codConsulta || '',
        servicio: '',
        cantidad: 1,
        valor_unitario: consulta.vrServicio,
        diagnostico_cie: consulta.codDiagnosticoPrincipal || ''
      });
    }
    for (const procedimiento of servicios.procedimientos || []) {
      salida.push({
        ...base,
        fecha_atencion: procedimiento.fechaInicioAtencion,
        autorizacion: procedimiento.numAutorizacion || '',
        cups_codigo: procedimiento.codProcedimiento || '',
        servicio: '',
        cantidad: 1,
        valor_unitario: procedimiento.vrServicio,
        diagnostico_cie: procedimiento.codDiagnosticoPrincipal || ''
      });
    }
  }
  return salida;
}

export function libroRelacion({ epsNombre, anio, mes, registros }) {
  const titulo = tituloRelacion(epsNombre, anio, mes);
  const hoja = XLSX.utils.aoa_to_sheet([[titulo], COLUMNAS, ...filasRelacion(registros)]);
  hoja['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: COLUMNAS.length - 1 } }];
  hoja['!cols'] = [
    { wch: 14 },
    { wch: 18 },
    { wch: 12 },
    { wch: 16 },
    { wch: 16 },
    { wch: 20 },
    { wch: 18 },
    { wch: 18 },
    { wch: 16 },
    { wch: 16 },
    { wch: 18 },
    { wch: 12 },
    { wch: 14 },
    { wch: 62 },
    { wch: 12 },
    { wch: 16 },
    { wch: 20 },
    { wch: 12 },
    { wch: 16 },
    { wch: 14 },
    { wch: 16 },
    { wch: 12 },
    { wch: 18 }
  ];
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, 'Relacion');
  return XLSX.write(libro, { type: 'buffer', bookType: 'xlsx' });
}
