import * as XLSX from 'xlsx';

export function exportPacientesExcel(pacientes, filename = 'pacientes_odontoart.xlsx') {
  const rows = (pacientes || []).map((p) => ({
    Tipo_ID: p.tipo_identificacion,
    Numero_ID: p.numero_identificacion,
    Nombres: p.nombres,
    Apellidos: p.apellidos,
    Fecha_nacimiento: p.fecha_nacimiento,
    Edad: p.edad ?? '',
    Sexo: p.sexo || '',
    RH: p.rh || '',
    Telefono: p.telefono_movil || '',
    Correo: p.correo || '',
    Departamento: p.departamento || '',
    Ciudad: p.ciudad || '',
    Zona: p.zona === '02' ? 'Rural' : 'Urbana',
    Ocupacion: p.ocupacion || '',
    Estado_civil: p.estado_civil || '',
    EPS_codigo: p.eps_codigo || '',
    EPS_nombre: p.eps_nombre || '',
    Tipo_afiliado: p.tipo_afiliado || '',
    Autorizacion: p.numero_autorizacion || ''
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Pacientes');
  XLSX.writeFile(wb, filename);
}
