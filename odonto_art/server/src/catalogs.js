import { EPS_LIST } from './data/eps.js';
import { DEPARTAMENTOS } from './data/divipola.js';
import { CUPS_ODONTOLOGIA, mapTratamientoACups, findCups } from './data/cups.js';

export const TIPOS_IDENTIFICACION = [
  { codigo: 'CC', nombre: 'Cédula de ciudadanía' },
  { codigo: 'TI', nombre: 'Tarjeta de identidad' },
  { codigo: 'RC', nombre: 'Registro civil' },
  { codigo: 'CE', nombre: 'Cédula de extranjería' },
  { codigo: 'PA', nombre: 'Pasaporte' },
  { codigo: 'PE', nombre: 'Permiso especial de permanencia' },
  { codigo: 'PT', nombre: 'Permiso por protección temporal' },
  { codigo: 'AS', nombre: 'Adulto sin identificación' },
  { codigo: 'MS', nombre: 'Menor sin identificación' },
  { codigo: 'NV', nombre: 'Certificado nacido vivo' }
];

export const TIPOS_AFILIADO = [
  { codigo: '01', nombre: 'Contributivo' },
  { codigo: '02', nombre: 'Subsidiado' },
  { codigo: '03', nombre: 'Vinculado' },
  { codigo: '04', nombre: 'Particular' },
  { codigo: '05', nombre: 'Beneficiario' },
  { codigo: '06', nombre: 'Otro' },
  { codigo: '07', nombre: 'Régimen especial' }
];

export const RH_OPTIONS = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];

export const ESTADOS_CIVILES = [
  'Soltero(a)',
  'Casado(a)',
  'Unión libre',
  'Divorciado(a)',
  'Viudo(a)',
  'Separado(a)'
];

export const DIENTES_ADULTO = [
  ...['18', '17', '16', '15', '14', '13', '12', '11'],
  ...['21', '22', '23', '24', '25', '26', '27', '28'],
  ...['48', '47', '46', '45', '44', '43', '42', '41'],
  ...['31', '32', '33', '34', '35', '36', '37', '38']
];

export const DIENTES_NINO = [
  ...['55', '54', '53', '52', '51'],
  ...['61', '62', '63', '64', '65'],
  ...['85', '84', '83', '82', '81'],
  ...['71', '72', '73', '74', '75']
];

export const CONDICIONES_DIENTE = [
  'Sano',
  'Caries',
  'Obturado',
  'Endodoncia',
  'Corona',
  'Ausente',
  'Extracción indicada',
  'Fractura',
  'Prótesis',
  'Implante',
  'Sellante',
  'Movilidad',
  'Otro'
];

export const DIENTES_ADOLESCENTE = [
  ...['18', '17', '16', '15', '14', '13', '12', '11'],
  ...['21', '22', '23', '24', '25', '26', '27', '28'],
  ...['48', '47', '46', '45', '44', '43', '42', '41'],
  ...['31', '32', '33', '34', '35', '36', '37', '38'],
  ...['55', '54', '53', '52', '51'],
  ...['61', '62', '63', '64', '65']
];

export function tipoOdontogramaPorEdad(edad) {
  if (edad == null) return 'adulto';
  if (edad < 12) return 'nino';
  if (edad < 18) return 'adolescente';
  return 'adulto';
}

export const ESPECIALIDADES = [
  'Odontología general',
  'Endodoncia',
  'Periodoncia',
  'Ortodoncia y ortopedia maxilar',
  'Cirugía oral y maxilofacial',
  'Odontopediatría',
  'Prostodoncia / rehabilitación oral',
  'Estética dental',
  'Radiología oral y maxilofacial',
  'Patología oral',
  'Implantología',
  'Operatoria dental',
  'Medicina oral',
  'Dolor orofacial y ATM',
  'Salud pública / odontología comunitaria',
  'Odontología forense',
  'Odontogeriatría',
  'Higiene oral'
];

export const REGIMENES_AFILIADO = TIPOS_AFILIADO;

export function nombreRegimen(codigo) {
  const r = TIPOS_AFILIADO.find((t) => t.codigo === codigo);
  return r ? r.nombre : codigo || '—';
}

export { EPS_LIST, DEPARTAMENTOS, CUPS_ODONTOLOGIA, mapTratamientoACups, findCups };

export function calcularEdad(fechaNacimiento) {
  if (!fechaNacimiento) return null;
  const nac = new Date(fechaNacimiento + 'T00:00:00');
  const hoy = new Date();
  let edad = hoy.getFullYear() - nac.getFullYear();
  const m = hoy.getMonth() - nac.getMonth();
  if (m < 0 || (m === 0 && hoy.getDate() < nac.getDate())) edad--;
  return edad;
}
