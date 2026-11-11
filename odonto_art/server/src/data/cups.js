/** CUPS odontológicos frecuentes + tarifa base sugerida (COP) */
export const CUPS_ODONTOLOGIA = [
  { codigo: '890701', nombre: 'Consulta de primera vez por odontología general', valor: 45000, tipo: 'consulta' },
  { codigo: '890702', nombre: 'Consulta de control o de seguimiento por odontología', valor: 35000, tipo: 'consulta' },
  { codigo: '890703', nombre: 'Consulta de urgencias por odontología', valor: 55000, tipo: 'consulta' },
  { codigo: '890704', nombre: 'Consulta de primera vez por odontología especializada', valor: 65000, tipo: 'consulta' },
  { codigo: '232101', nombre: 'Detartraje supragingival', valor: 80000, tipo: 'procedimiento' },
  { codigo: '232102', nombre: 'Detartraje subgingival por cuadrante', valor: 95000, tipo: 'procedimiento' },
  { codigo: '232103', nombre: 'Raspaje y alisado radicular por cuadrante', valor: 120000, tipo: 'procedimiento' },
  { codigo: '232104', nombre: 'Curetaie gingival', valor: 110000, tipo: 'procedimiento' },
  { codigo: '232105', nombre: 'Cirugía periodontal a colgajo por cuadrante', valor: 280000, tipo: 'procedimiento' },
  { codigo: '232106', nombre: 'Gingivectomía / gingivoplastia por cuadrante', valor: 200000, tipo: 'procedimiento' },
  { codigo: '232107', nombre: 'Injerto gingival libre', valor: 350000, tipo: 'procedimiento' },
  { codigo: '232108', nombre: 'Mantenimiento periodontal', valor: 90000, tipo: 'procedimiento' },
  { codigo: '232201', nombre: 'Profilaxis', valor: 70000, tipo: 'procedimiento' },
  { codigo: '232301', nombre: 'Aplicación de flúor barniz', valor: 40000, tipo: 'procedimiento' },
  { codigo: '232401', nombre: 'Sellantes por diente', valor: 35000, tipo: 'procedimiento' },
  { codigo: '239101', nombre: 'Consulta de periodoncia de primera vez', valor: 70000, tipo: 'consulta' },
  { codigo: '239102', nombre: 'Control periodontal', valor: 50000, tipo: 'consulta' },
  { codigo: '239201', nombre: 'Consulta de ortodoncia de primera vez', valor: 70000, tipo: 'consulta' },
  { codigo: '239301', nombre: 'Consulta de cirugía oral de primera vez', valor: 70000, tipo: 'consulta' },
  { codigo: '239401', nombre: 'Consulta de odontopediatría de primera vez', valor: 65000, tipo: 'consulta' },
  { codigo: '239501', nombre: 'Consulta de rehabilitación oral de primera vez', valor: 70000, tipo: 'consulta' },
  { codigo: '231101', nombre: 'Obturación dental en amalgama una superficie', valor: 90000, tipo: 'procedimiento' },
  { codigo: '231102', nombre: 'Obturación dental en amalgama dos superficies', valor: 110000, tipo: 'procedimiento' },
  { codigo: '231103', nombre: 'Obturación dental en amalgama tres o más superficies', valor: 130000, tipo: 'procedimiento' },
  { codigo: '231201', nombre: 'Obturación dental en resina una superficie', valor: 120000, tipo: 'procedimiento' },
  { codigo: '231202', nombre: 'Obturación dental en resina dos superficies', valor: 145000, tipo: 'procedimiento' },
  { codigo: '231203', nombre: 'Obturación dental en resina tres o más superficies', valor: 170000, tipo: 'procedimiento' },
  { codigo: '231301', nombre: 'Obturación temporal', valor: 50000, tipo: 'procedimiento' },
  { codigo: '230101', nombre: 'Pulpotomía', valor: 180000, tipo: 'procedimiento' },
  { codigo: '230102', nombre: 'Terapia pulpar en diente temporal', valor: 160000, tipo: 'procedimiento' },
  { codigo: '230201', nombre: 'Endodoncia unirradicular', valor: 280000, tipo: 'procedimiento' },
  { codigo: '230202', nombre: 'Endodoncia birradicular', valor: 350000, tipo: 'procedimiento' },
  { codigo: '230203', nombre: 'Endodoncia multirradicular', valor: 420000, tipo: 'procedimiento' },
  { codigo: '230301', nombre: 'Retratamiento endodóntico unirradicular', valor: 320000, tipo: 'procedimiento' },
  { codigo: '230701', nombre: 'Exodoncia de diente permanente', valor: 100000, tipo: 'procedimiento' },
  { codigo: '230702', nombre: 'Exodoncia de diente temporal', valor: 70000, tipo: 'procedimiento' },
  { codigo: '230703', nombre: 'Exodoncia quirúrgica de diente retenido', valor: 350000, tipo: 'procedimiento' },
  { codigo: '230801', nombre: 'Alveoloplastia por cuadrante', valor: 150000, tipo: 'procedimiento' },
  { codigo: '233101', nombre: 'Corona en metal porcelana', valor: 650000, tipo: 'procedimiento' },
  { codigo: '233102', nombre: 'Corona en circonio', valor: 900000, tipo: 'procedimiento' },
  { codigo: '233201', nombre: 'Incrustación', valor: 450000, tipo: 'procedimiento' },
  { codigo: '234101', nombre: 'Prótesis parcial removible', valor: 800000, tipo: 'procedimiento' },
  { codigo: '234201', nombre: 'Prótesis total superior o inferior', valor: 950000, tipo: 'procedimiento' },
  { codigo: '235101', nombre: 'Control de aparatología ortodóntica', valor: 120000, tipo: 'procedimiento' },
  { codigo: '236101', nombre: 'Radiografía periapical', valor: 25000, tipo: 'imagen' },
  { codigo: '236102', nombre: 'Radiografía bite wing', valor: 25000, tipo: 'imagen' },
  { codigo: '236103', nombre: 'Radiografía oclusal', valor: 30000, tipo: 'imagen' },
  { codigo: '236201', nombre: 'Radiografía panorámica', valor: 80000, tipo: 'imagen' },
  { codigo: '236301', nombre: 'Tomografía cone beam', valor: 250000, tipo: 'imagen' },
  { codigo: '237101', nombre: 'Blanqueamiento dental consultorio', valor: 450000, tipo: 'procedimiento' },
  { codigo: '238101', nombre: 'Implante osteointegrado', valor: 1800000, tipo: 'procedimiento' }
];

export function mapTratamientoACups(tratamiento) {
  const t = String(tratamiento || '').toLowerCase();
  if (t.includes('endodon') && (t.includes('multi') || t.includes('molar'))) return '230203';
  if (t.includes('endodon') && (t.includes('bi') || t.includes('dos'))) return '230202';
  if (t.includes('endodon') || t.includes('conducto')) return '230201';
  if (t.includes('pulpot')) return '230101';
  if (t.includes('extracc') || t.includes('exodon')) {
    if (t.includes('reten') || t.includes('quir')) return '230703';
    if (t.includes('temp') || t.includes('niñ') || t.includes('decid')) return '230702';
    return '230701';
  }
  if (t.includes('resina') && t.includes('3')) return '231203';
  if (t.includes('resina') && t.includes('2')) return '231202';
  if (t.includes('resina') || t.includes('obtur')) return '231201';
  if (t.includes('amalgama')) return '231101';
  if (t.includes('periodont') || t.includes('raspaje') || t.includes('alisado')) return '232103';
  if (t.includes('mantenimiento periodontal')) return '232108';
  if (t.includes('gingivect') || t.includes('gingivoplast')) return '232106';
  if (t.includes('colgajo')) return '232105';
  if (t.includes('profil') || t.includes('limpieza')) return '232201';
  if (t.includes('detartr') || t.includes('tartrect')) return '232101';
  if (t.includes('sellant')) return '232401';
  if (t.includes('flúor') || t.includes('fluor')) return '232301';
  if (t.includes('corona') && t.includes('circon')) return '233102';
  if (t.includes('corona')) return '233101';
  if (t.includes('panorám') || t.includes('panoram')) return '236201';
  if (t.includes('periap') || t.includes('rx') || t.includes('radiog')) return '236101';
  if (t.includes('implante')) return '238101';
  if (t.includes('urgencia')) return '890703';
  if (t.includes('control') || t.includes('seguimiento')) return '890702';
  return '890701';
}

export function findCups(codigo) {
  return CUPS_ODONTOLOGIA.find((c) => c.codigo === codigo) || null;
}
