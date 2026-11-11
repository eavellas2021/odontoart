/**
 * Catálogo IPS — medicamentos de la receta médica (Novaden / OdontoArt).
 * Campos: código, nombre, presentación, posología y cantidad sugeridas.
 */
export const MEDICAMENTOS_INICIALES = [
  {
    codigo: 'MED-001',
    nombre: 'Amoxicilina',
    presentacion: '500 mg de base tableta o cápsula',
    posologia_sugerida: 'Tomar 1 cada 8 horas por 5 días',
    cantidad_sugerida: 15
  },
  {
    codigo: 'MED-002',
    nombre: 'Ibuprofeno',
    presentacion: '400 mg tableta',
    posologia_sugerida: 'Tomar 1 cada 8 horas por 5 días',
    cantidad_sugerida: 15
  },
  {
    codigo: 'MED-003',
    nombre: 'Acetaminofén',
    presentacion: '500 mg tableta',
    posologia_sugerida: 'Tomar 1 cada 6 horas por 5 días',
    cantidad_sugerida: 20
  },
  {
    codigo: 'MED-004',
    nombre: 'Dexametasona (acetato)',
    presentacion: '8 mg/mL de base suspensión inyectable',
    posologia_sugerida: 'Aplicar IM dosis única',
    cantidad_sugerida: 1
  },
  {
    codigo: 'MED-005',
    nombre: 'Diclofenaco sódico',
    presentacion: '75 mg/3 mL solución inyectable',
    posologia_sugerida: 'Aplicar en caso de dolor',
    cantidad_sugerida: 1
  }
];

/** Medicamentos adicionales frecuentes (opcional) */
export const MEDICAMENTOS_ADICIONALES = [
  {
    codigo: 'MED-006',
    nombre: 'Amoxicilina + ácido clavulánico',
    presentacion: '875/125 mg tableta',
    posologia_sugerida: 'Tomar 1 cada 12 horas por 7 días',
    cantidad_sugerida: 14
  },
  {
    codigo: 'MED-007',
    nombre: 'Metronidazol',
    presentacion: '250 mg tableta',
    posologia_sugerida: 'Tomar 1 cada 8 horas por 7 días',
    cantidad_sugerida: 21
  },
  {
    codigo: 'MED-008',
    nombre: 'Clindamicina',
    presentacion: '300 mg cápsula',
    posologia_sugerida: 'Tomar 1 cada 8 horas por 7 días',
    cantidad_sugerida: 21
  },
  {
    codigo: 'MED-009',
    nombre: 'Clorhexidina digluconato',
    presentacion: '0,12% enjuague bucal 120 ml',
    posologia_sugerida: 'Enjuagar 15 ml por 30 segundos, 2 veces al día',
    cantidad_sugerida: 1
  },
  {
    codigo: 'MED-010',
    nombre: 'Nistatina',
    presentacion: '100.000 UI/ml suspensión oral',
    posologia_sugerida: 'Aplicar 1 ml en mucosa, 4 veces al día',
    cantidad_sugerida: 1
  }
];

export const MEDICAMENTOS_CATALOGO = [...MEDICAMENTOS_INICIALES, ...MEDICAMENTOS_ADICIONALES];
