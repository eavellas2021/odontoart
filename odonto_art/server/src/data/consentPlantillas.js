/**
 * Plantillas nativas de consentimiento informado por especialidad / procedimiento.
 * El texto se copia al documento del paciente al crear el consentimiento;
 * no altera otras tablas.
 */

export const PLANTILLAS_NATIVAS = [
  {
    clave: 'odontopediatria',
    especialidad: 'Odontopediatría',
    titulo: 'Consentimiento informado — Odontopediatría',
    nativa: true
  },
  {
    clave: 'cirugia_oral',
    especialidad: 'Cirugía oral y maxilofacial',
    titulo: 'Consentimiento informado — Cirugía oral y maxilofacial',
    nativa: true
  },
  {
    clave: 'cirugia_apical',
    especialidad: 'Cirugía apical (endodóntica)',
    titulo: 'Consentimiento informado — Cirugía apical endodóntica',
    nativa: true
  },
  {
    clave: 'endodoncia',
    especialidad: 'Endodoncia',
    titulo: 'Consentimiento informado — Tratamiento de conductos',
    nativa: true
  },
  {
    clave: 'ortodoncia',
    especialidad: 'Ortodoncia y ortopedia maxilar',
    titulo: 'Consentimiento informado — Ortodoncia',
    nativa: true
  },
  {
    clave: 'periodoncia',
    especialidad: 'Periodoncia',
    titulo: 'Consentimiento informado — Periodoncia',
    nativa: true
  }
];

const TEXTOS = {
  odontopediatria: `CONSENTIMIENTO INFORMADO — ODONTOPEDIATRÍA

Yo, en calidad de padre, madre o representante legal del(la) menor identificado(a) en este documento, declaro que he sido informado(a) de forma clara sobre el procedimiento odontológico pediátrico propuesto: {{procedimiento}}.

He comprendido:
1. El diagnóstico, el objetivo del tratamiento y las alternativas razonables (incluida la opción de no tratar y sus consecuencias).
2. Que se podrá emplear anestesia local y, si el profesional lo indica, técnicas de manejo de conducta y/o sedación según protocolo de la IPS {{prestador_nombre}}.
3. Riesgos frecuentes: ansiedad, llanto, náuseas, inflamación, dolor, ulceraciones por anestesia, mordedura de labio/lengua por adormecimiento, manchas o fractura de restauraciones temporales, necesidad de repetir procedimientos.
4. Riesgos menos frecuentes: reacción alérgica a medicamentos o látex, sangrado, infección, lesión de dientes vecinos o gérmenes permanentes, y, en casos excepcionales, urgencia médica.
5. Que el éxito depende también de la higiene en casa, la dieta, el uso de flúor según indicación y la asistencia a controles.

Autorizo la toma de radiografías y registros clínicos necesarios. Puedo hacer preguntas y revocar este consentimiento antes del procedimiento.

Declaro que firmo de forma libre y voluntaria en {{fecha}}.`,

  cirugia_oral: `CONSENTIMIENTO PARA INTERVENCIÓN DE CIRUGÍA ORAL Y MAXILOFACIAL

Procedimiento propuesto: {{procedimiento}}.
Prestador: {{prestador_nombre}}. Fecha: {{fecha}}.

1. Me han explicado la naturaleza de la intervención, su necesidad, alternativas, consecuencias de no realizarla y los riesgos que de ella pueden derivarse.
2. Comprendo que la cirugía bucal no es una ciencia exacta y que un resultado indeseable no implica necesariamente un error. Confío en el criterio del profesional tratante, buscando siempre mi beneficio.
3. El procedimiento se realizará bajo anestesia local, que bloquea de forma reversible la transmisión del dolor. Notaré adormecimiento e inflamación en labios, lengua u otras zonas de la cara, que suelen desaparecer entre 2 y 4 horas. Pueden presentarse reacciones alérgicas, incluso shock anafiláctico, que requeriría tratamiento urgente.
4. La anestesia local puede producir ulceraciones, dolor en el punto de inyección y dificultad transitoria para mover la lengua o abrir la boca. En ocasiones se complementa con sedación; se me recomienda no conducir ni realizar actividades que requieran plena alerta.
5. Complicaciones posibles, infrecuentes e imprevisibles, incluyen: inflamación, dolor, infección, alveolitis, celulitis, sangrado, hematoma, limitación de apertura bucal, daño a dientes o restauraciones vecinas, fracturas óseas, desplazamiento de fragmentos, comunicaciones bucosinusales y lesiones de ramas del trigémino y/o facial, que podrían requerir tratamientos adicionales y, excepcionalmente, dejar secuelas.
6. Consiento la toma de radiografías y registros antes y después de la intervención.
7. He podido preguntar y aclarar dudas. Puedo revocar este consentimiento en cualquier momento antes del acto quirúrgico.

INSTRUCCIONES POSTQUIRÚRGICAS (resumen): no escupir; no fumar; mantener la gasa el tiempo indicado; no exponerse a calor intenso; hielo extraoral según indicación; dieta líquida/blanda las primeras 24 horas; no enjuagues vigorosos; no ejercicio; higiene oral cuidadosa.

En estas condiciones consiento que se efectúe la intervención con anestesia local y las maniobras urgentes que el equipo estime necesarias.`,

  cirugia_apical: `CONSENTIMIENTO INFORMADO — CIRUGÍA APICAL ENDODÓNTICA

Manifiesto y autorizo, en pleno uso de mis facultades, de forma libre y espontánea, el procedimiento: {{procedimiento}} (cirugía apical o perirradicular) en {{prestador_nombre}}. Fecha: {{fecha}}.

He sido informado(a) de la necesidad del acto odontológico-quirúrgico y de riesgos tales como: parestesia transitoria y/o permanente, hemorragia, perforación de piso de senos paranasales, comunicación oroantral, laceración de nervios bucales, fractura de instrumental en el conducto, laceración de tejidos blandos, enfisema, inflamación, dolor postoperatorio y aumento de movilidad dentaria por extensión de la lesión.

Autorizo pruebas diagnósticas (radiografías, interconsultas) y posibles cambios del plan según hallazgos en el acto. Es mi responsabilidad seguir las indicaciones postoperatorias (higiene, cuidados y restricciones), el control a los ocho días (clínica y retiro de suturas) y el control clínico-radiográfico a los seis meses. Su omisión puede alterar el resultado esperado.

La salud oral no es una ciencia exacta: no hay garantía de un resultado puntual. Los materiales no reemplazan las estructuras naturales. Si surge una situación inesperada, autorizo las maniobras que el especialista estime oportunas.

He tenido oportunidad de leer este documento, preguntar y recibir respuestas a satisfacción.`,

  endodoncia: `CONSENTIMIENTO INFORMADO — TRATAMIENTO CONVENCIONAL DE CONDUCTOS

Manifiesto y autorizo, en pleno uso de mis facultades, de forma libre y espontánea, el procedimiento: {{procedimiento}} en {{prestador_nombre}}. Fecha: {{fecha}}.

He sido informado(a) de riesgos tales como: parestesia transitoria y/o permanente, desadaptación de coronas al perforarlas, perforación de furca, fractura de instrumental en el conducto, perforación apical y/o radicular, accidentes con hipoclorito de sodio, laceración de tejidos blandos, enfisema, sobreobturación o sobreextensión de material, inflamación y dolor postoperatorio.

Se me explicó que si no se restaura el diente de inmediato tras el tratamiento de conductos, puede contaminarse y requerir retratamiento, con menor pronóstico de éxito.

Autorizo radiografías e interconsultas. El plan puede cambiar según hallazgos clínicos. Debo cumplir higiene oral y controles clínico-radiográficos. Puede ser necesario un procedimiento quirúrgico posterior, con sus propios riesgos.

La salud oral no es una ciencia exacta y no se garantiza un resultado puntual. Informaré alergias (látex, hipoclorito u otros insumos). He podido preguntar y recibir respuestas a satisfacción.`,

  ortodoncia: `CONSENTIMIENTO INFORMADO — ORTODONCIA Y ORTOPEDIA MAXILAR

Declaro haber sido informado(a) sobre el tratamiento de ortodoncia/ortopedia: {{procedimiento}}, en {{prestador_nombre}}. Fecha: {{fecha}}.

Comprendo que:
1. El tratamiento busca alinear dientes y mejorar oclusión y función; la duración estimada puede variar según biología, cooperación y asistencia.
2. Riesgos y limitaciones: molestias, ulceraciones, reabsorción radicular, recesión gingival, manchas por higiene deficiente, caries, descalcificaciones, dolor articular (ATM), recidiva si no se usa retención, necesidad de extracciones u otras especialidades, rotura de aparatología.
3. El resultado depende de higiene rigurosa, dieta, uso de elásticos/alineadores/retenedores según indicación, y controles periódicos.
4. Existen alternativas (no tratar, camuflaje, cirugía ortognática en casos indicados) y puedo revocar el consentimiento antes de iniciar o continuar, asumiendo las consecuencias clínicas.

Autorizo registros (fotos, modelos, radiografías) para diagnóstico y seguimiento. Firmo de forma libre y voluntaria.`,

  periodoncia: `CONSENTIMIENTO INFORMADO — PERIODONCIA

Declaro haber sido informado(a) sobre el tratamiento periodontal: {{procedimiento}}, en {{prestador_nombre}}. Fecha: {{fecha}}.

He comprendido el diagnóstico (gingivitis/periodontitis u otra condición), el objetivo (control de inflamación, reducción de bolsas, mantenimiento) y las alternativas, incluida la no intervención y el riesgo de progresión (movilidad, pérdida dentaria, halitosis, abscesos).

Procedimientos posibles: tartrectomía, raspado y alisado radicular, cirugías (colgajo, injertos, regeneración), según criterio clínico. Riesgos: dolor, sangrado, sensibilidad, recesión, movilidad transitoria, infección, necesidad de retratamiento, resultados estéticos variables, y, raramente, reacción a medicamentos o materiales.

El éxito a largo plazo exige higiene diaria, abandono de tabaco si aplica, y terapia de mantenimiento. Autorizo radiografías y cambios de plan según respuesta tisular. Puedo preguntar y revocar este consentimiento antes del acto. Firmo de forma libre en {{fecha}}.`
};

export function claveNativaDeEspecialidad(especialidad) {
  const s = String(especialidad || '').toLowerCase();
  if (!s) return null;
  if (s.includes('apical')) return 'cirugia_apical';
  if (s.includes('cirugía oral') || s.includes('cirugia oral') || s.includes('maxilofacial')) {
    return 'cirugia_oral';
  }
  if (s.includes('endodon')) return 'endodoncia';
  if (s.includes('periodon')) return 'periodoncia';
  if (s.includes('ortodon')) return 'ortodoncia';
  if (s.includes('odontoped')) return 'odontopediatria';
  return null;
}

export function plantillaNativaPorClave(clave) {
  const meta = PLANTILLAS_NATIVAS.find((p) => p.clave === clave);
  if (!meta) return null;
  return { ...meta, contenido: TEXTOS[clave] || '' };
}

export function aplicarMarcadores(texto, vars = {}) {
  let out = String(texto || '');
  for (const [k, v] of Object.entries(vars)) {
    out = out.replace(new RegExp(`\\{\\{${k}\\}\\}`, 'g'), v == null ? '' : String(v));
  }
  return out;
}

export function parseCustomMap(raw) {
  try {
    const o = typeof raw === 'string' ? JSON.parse(raw || '{}') : raw || {};
    return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  } catch {
    return {};
  }
}

/**
 * Prioridad: texto enviado por el usuario → plantilla personalizada de esa
 * especialidad → plantilla nativa → plantilla general de configuración.
 */
export function resolverContenidoYTitulo({
  especialidad,
  contenidoManual,
  tituloManual,
  customMap,
  plantillaGeneral,
  prestadorNombre,
  procedimiento,
  clavePlantilla
}) {
  const manual = String(contenidoManual || '').trim();
  const custom = customMap?.[especialidad];
  const clave = clavePlantilla || claveNativaDeEspecialidad(especialidad);
  const nativa = clave ? plantillaNativaPorClave(clave) : null;

  let titulo = String(tituloManual || '').trim();
  let contenido = manual;
  let origen = 'manual';

  if (!contenido && custom?.contenido) {
    contenido = custom.contenido;
    if (!titulo) titulo = custom.titulo || '';
    origen = 'personalizada';
  }
  if (!contenido && nativa) {
    contenido = nativa.contenido;
    if (!titulo) titulo = nativa.titulo;
    origen = 'nativa';
  }
  if (!contenido) {
    contenido = plantillaGeneral || '';
    origen = 'general';
  }
  if (!titulo) {
    titulo = nativa?.titulo || 'Consentimiento informado odontológico';
  }

  const fecha = new Date().toLocaleDateString('es-CO');
  contenido = aplicarMarcadores(contenido, {
    prestador_nombre: prestadorNombre || 'la IPS',
    procedimiento: procedimiento || 'el procedimiento indicado',
    fecha
  });

  return { titulo, contenido, origen, tieneNativa: !!nativa };
}
