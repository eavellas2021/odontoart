export function PrintHeader({ config, titulo }) {
  const nombre = config?.prestador_nombre || 'IPS OdontoArt';
  const nit = config?.prestador_nit || '';
  const dir = config?.prestador_direccion || '';
  const tel = config?.prestador_telefono || '';
  const logo = config?.prestador_logo || '';

  return (
    <header className="print-header">
      <div className="print-header-brand">
        {logo ? (
          <img src={logo} alt="Logo" className="print-logo" />
        ) : (
          <div className="print-logo-placeholder">{nombre.slice(0, 1)}</div>
        )}
        <div>
          <h1>{nombre}</h1>
          {nit && <div>NIT: {nit}</div>}
          {dir && <div>{dir}</div>}
          {tel && <div>Tel: {tel}</div>}
        </div>
      </div>
      <div className="print-header-title">{titulo}</div>
    </header>
  );
}

export function PrintPatientBlock({ historia }) {
  if (!historia) return null;
  return (
    <section className="print-section">
      <h3>Datos del paciente</h3>
      <div className="print-grid">
        <div><strong>Nombre:</strong> {historia.paciente_nombre}</div>
        <div><strong>Identificación:</strong> {historia.tipo_identificacion} {historia.numero_identificacion}</div>
        <div><strong>Edad:</strong> {historia.edad ?? '—'}</div>
        <div><strong>Sexo:</strong> {historia.sexo || '—'}</div>
        <div><strong>EPS:</strong> {historia.eps_nombre || '—'}</div>
        <div><strong>Régimen:</strong> {historia.regimen_nombre || historia.tipo_afiliado || '—'}</div>
        <div><strong>Autorización:</strong> {historia.numero_autorizacion || '—'}</div>
        <div><strong>Fecha atención:</strong> {historia.fecha}</div>
        <div><strong>Especialista:</strong> {historia.especialista_nombre || '—'}</div>
        <div><strong>Especialidad:</strong> {historia.especialista_especialidad || historia.especialidad || '—'}</div>
      </div>
    </section>
  );
}

function parseMeds(raw) {
  try {
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return [{ nombre: raw }];
  }
}

function odontogramaTipoLabel(tipo) {
  if (tipo === 'nino') return 'niño';
  if (tipo === 'adolescente') return 'adolescente';
  return 'adulto';
}

const ODONTO_PRINT_COLOR = {
  Sano: '#dff5ea',
  Caries: '#f8d4cb',
  Obturado: '#dce9f8',
  Endodoncia: '#f3e0ff',
  Corona: '#fff0c9',
  Ausente: '#e6e6e6',
  'Extracción indicada': '#ffd0d0',
  Fractura: '#ffe0c2',
  default: '#ffffff'
};

function PrintTooth({ n, data }) {
  const bg = ODONTO_PRINT_COLOR[data?.condicion] || ODONTO_PRINT_COLOR.default;
  return (
    <div className="print-diente" style={{ background: bg }}>
      <span className="num">{n}</span>
      {data?.condicion ? <span className="cond">{data.condicion}</span> : null}
    </div>
  );
}

function OdontogramPrintGraphic({ tipo, dientesCatalogo, dientes }) {
  if (!dientesCatalogo?.length) return null;
  const map = {};
  for (const d of dientes || []) map[d.numero_diente] = d;
  const superior = dientesCatalogo.filter(
    (n) => n.startsWith('1') || n.startsWith('2') || n.startsWith('5') || n.startsWith('6')
  );
  const inferior = dientesCatalogo.filter(
    (n) => n.startsWith('3') || n.startsWith('4') || n.startsWith('7') || n.startsWith('8')
  );
  const tipoLabel =
    tipo === 'nino'
      ? 'Dentición temporal (FDI)'
      : tipo === 'adolescente'
        ? 'Mixta permanente / temporal (FDI)'
        : 'Dentición permanente (FDI)';
  return (
    <div className="print-odontograma">
      <p className="print-odontograma-tipo">{tipoLabel}</p>
      <div className="print-arcada">
        {superior.map((n) => (
          <PrintTooth key={n} n={n} data={map[n]} />
        ))}
      </div>
      <div className="print-arcada">
        {inferior.map((n) => (
          <PrintTooth key={n} n={n} data={map[n]} />
        ))}
      </div>
    </div>
  );
}

function OdontogramPrintColumns({ dientes }) {
  if (!dientes?.length) return null;
  const mid = Math.ceil(dientes.length / 2);
  const cols = [dientes.slice(0, mid), dientes.slice(mid)];
  return (
    <div className="print-odonto-cols">
      {cols.map((col, i) => (
        <table key={i} className="print-table">
          <thead>
            <tr>
              <th>Diente</th>
              <th>Condición</th>
              <th>Superf.</th>
              <th>Diagnóstico</th>
              <th>CIE</th>
              <th>Trat.</th>
            </tr>
          </thead>
          <tbody>
            {col.map((d) => (
              <tr key={d.numero_diente}>
                <td>{d.numero_diente}</td>
                <td>{d.condicion || '—'}</td>
                <td>{d.superficie || '—'}</td>
                <td>{d.diagnostico || '—'}</td>
                <td>{d.diagnostico_cie || '—'}</td>
                <td>{d.tratamiento || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ))}
    </div>
  );
}

export function PrintHistoria({ config, historia, form, dientes, dientesCatalogo, firma }) {
  return (
    <article className="print-sheet">
      <PrintHeader config={config} titulo="HISTORIA CLÍNICA ODONTOLÓGICA" />
      <PrintPatientBlock historia={historia} />
      {historia?.foto && (
        <div className="print-photo-wrap">
          <img src={historia.foto} alt="Paciente" className="print-patient-photo" />
        </div>
      )}
      <section className="print-section">
        <h3>Motivo de consulta</h3>
        <p>{form.motivo_consulta || '—'}</p>
      </section>
      <section className="print-section">
        <h3>Enfermedad actual</h3>
        <p>{form.enfermedad_actual || '—'}</p>
      </section>
      <section className="print-section">
        <h3>Anamnesis</h3>
        <p>
          {typeof form.anamnesis === 'string'
            ? form.anamnesis || '—'
            : form.anamnesis?.texto || '—'}
        </p>
      </section>
      <section className="print-section">
        <h3>Antecedentes</h3>
        <p>{form.antecedentes || '—'}</p>
      </section>
      <section className="print-section">
        <h3>Examen estomatológico</h3>
        <p>{form.examen_estomatologico || '—'}</p>
      </section>
      <section className="print-section">
        <h3>Plan de tratamiento</h3>
        <p>{form.plan_tratamiento || '—'}</p>
      </section>
      {(form.diagnostico_cie || form.diagnostico) && (
        <section className="print-section">
          <h3>Diagnóstico CIE-10</h3>
          <p>
            {form.diagnostico_cie || '—'}
            {form.diagnostico ? ` — ${form.diagnostico}` : ''}
          </p>
        </section>
      )}
      {form.observaciones && (
        <section className="print-section">
          <h3>Evolución</h3>
          <p>{form.observaciones}</p>
        </section>
      )}
      {(dientes?.length > 0 || dientesCatalogo?.length > 0) && (
        <section className="print-section">
          <h3>Odontograma / diagnósticos por diente ({odontogramaTipoLabel(form.tipo_odontograma)})</h3>
          <OdontogramPrintGraphic
            tipo={form.tipo_odontograma}
            dientesCatalogo={dientesCatalogo}
            dientes={dientes}
          />
          {(dientes || []).length > 0 && <OdontogramPrintColumns dientes={dientes} />}
        </section>
      )}
      {(historia?.endodoncias || []).length > 0 && (
        <section className="print-section">
          <h3>Control de endodoncia</h3>
          {historia.endodoncias.map((en) => (
            <div key={en.id} className="print-block">
              <strong>Diente {en.diente}</strong>
              <div>Diagnóstico: {en.diagnostico || '—'}</div>
              <div>Plan: {en.plan_tratamiento || '—'}</div>
              <div>Preparación biomecánica: {en.preparacion_biomecanica || '—'}</div>
              {en.longitud_trabajo != null && <div>Longitud de trabajo: {en.longitud_trabajo} mm</div>}
              {en.instrumental && <div>Instrumental: {en.instrumental}</div>}
              {en.irrigacion && <div>Irrigación: {en.irrigacion}</div>}
              {en.obturacion && <div>Obturación: {en.obturacion}</div>}
            </div>
          ))}
        </section>
      )}
      {(historia?.periodontograma || []).length > 0 && (
        <section className="print-section">
          <h3>Periodontograma</h3>
          <table className="print-table">
            <thead>
              <tr>
                <th>Diente</th>
                <th>Vest. M-C-D</th>
                <th>Ling. M-C-D</th>
                <th>Sangrado</th>
                <th>Placa</th>
                <th>Rec.</th>
                <th>Mov.</th>
                <th>Furca</th>
              </tr>
            </thead>
            <tbody>
              {historia.periodontograma.map((d) => (
                <tr key={d.numero_diente}>
                  <td>{d.numero_diente}</td>
                  <td>{[d.pv_md, d.pv_c, d.pv_di].map((x) => x ?? '—').join('-')}</td>
                  <td>{[d.pl_md, d.pl_c, d.pl_di].map((x) => x ?? '—').join('-')}</td>
                  <td>{d.sangrado || '—'}</td>
                  <td>{d.placa || '—'}</td>
                  <td>{d.recesion ?? '—'}</td>
                  <td>{d.movilidad ?? '—'}</td>
                  <td>{d.furca ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {(historia?.sesion_procedimientos || []).length > 0 && (
        <section className="print-section">
          <h3>Procedimientos de la sesión clínica</h3>
          <table className="print-table">
            <thead>
              <tr>
                <th>CUPS</th>
                <th>Descripción</th>
                <th>Diente</th>
                <th>Cant.</th>
                <th>Autorización</th>
              </tr>
            </thead>
            <tbody>
              {historia.sesion_procedimientos.map((it) => (
                <tr key={it.id}>
                  <td>{it.cups_codigo}</td>
                  <td>{it.descripcion}</td>
                  <td>{it.diente || '—'}</td>
                  <td>{it.cantidad}</td>
                  <td>{it.numero_autorizacion || historia?.numero_autorizacion || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {historia?.firma_paciente_hc && (
        <section className="print-section">
          <h3>Firma del paciente</h3>
          <img
            src={historia.firma_paciente_hc}
            alt="Firma paciente"
            style={{ maxWidth: 220, borderBottom: '1px solid #333' }}
          />
          {historia.firma_paciente_fecha && (
            <div style={{ fontSize: '0.85rem', marginTop: 4 }}>
              Firmado: {historia.firma_paciente_fecha}
            </div>
          )}
        </section>
      )}
      <PrintFooter
        especialista={historia?.especialista_nombre}
        registro={historia?.especialista_registro}
        documento={historia?.especialista_documento}
        firma={firma || historia?.especialista_firma}
      />
    </article>
  );
}

export function PrintFormula({ config, historia, formula, firma }) {
  const meds = parseMeds(formula?.medicamentos) || [];
  return (
    <article className="print-sheet print-formula">
      <PrintHeader config={config} titulo="FÓRMULA MÉDICA / PRESCRIPCIÓN" />
      <PrintPatientBlock historia={historia} />
      <section className="print-section">
        <h3>Profesional que prescribe</h3>
        <div className="print-grid">
          <div><strong>Nombre:</strong> {historia?.especialista_nombre || '—'}</div>
          <div><strong>Especialidad:</strong> {historia?.especialista_especialidad || '—'}</div>
          <div>
            <strong>Identificación:</strong>{' '}
            {historia?.especialista_documento || '—'}
          </div>
          <div>
            <strong>Registro profesional:</strong>{' '}
            {historia?.especialista_registro || '—'}
          </div>
          <div><strong>Régimen del paciente:</strong> {historia?.regimen_nombre || historia?.tipo_afiliado || '—'}</div>
          <div><strong>EPS:</strong> {historia?.eps_nombre || '—'}</div>
        </div>
      </section>
      <section className="print-section print-formula-meds">
        <h3>Medicamentos</h3>
        <table className="print-meds">
          <thead>
            <tr>
              <th>Medicamento</th>
              <th>Presentación</th>
              <th>Posología</th>
              <th>Cant.</th>
            </tr>
          </thead>
          <tbody>
            {meds.map((m, i) => (
              <tr key={i}>
                <td>
                  {m.codigo ? <strong>{m.codigo}</strong> : null}
                  {m.codigo ? ' — ' : ''}
                  <strong>{m.nombre}</strong>
                </td>
                <td>{m.presentacion || '—'}</td>
                <td>{m.dosis || '—'}</td>
                <td>{m.cantidad ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {formula?.indicaciones && (
          <p className="print-formula-note"><strong>Indicaciones:</strong> {formula.indicaciones}</p>
        )}
        <p className="print-formula-note"><strong>Fecha:</strong> {formula?.fecha}</p>
      </section>
      <PrintFooter
        especialista={historia?.especialista_nombre}
        registro={historia?.especialista_registro}
        documento={historia?.especialista_documento}
        firma={firma || historia?.especialista_firma}
      />
    </article>
  );
}

export function PrintIncapacidad({ config, historia, incapacidad, firma }) {
  return (
    <article className="print-sheet">
      <PrintHeader config={config} titulo="CERTIFICADO DE INCAPACIDAD" />
      <PrintPatientBlock historia={historia} />
      <section className="print-section">
        <p>
          Se certifica que el(la) paciente requiere incapacidad médica odontológica
          por <strong>{incapacidad?.dias}</strong> día(s), desde <strong>{incapacidad?.fecha_inicio}</strong> hasta{' '}
          <strong>{incapacidad?.fecha_fin}</strong>.
        </p>
        <div className="print-grid" style={{ marginTop: 12 }}>
          <div><strong>Diagnóstico:</strong> {incapacidad?.diagnostico || '—'}</div>
          <div><strong>CIE:</strong> {incapacidad?.diagnostico_cie || '—'}</div>
        </div>
        {incapacidad?.observaciones && (
          <>
            <h3>Observaciones</h3>
            <p>{incapacidad.observaciones}</p>
          </>
        )}
      </section>
      <PrintFooter
        especialista={historia?.especialista_nombre}
        registro={historia?.especialista_registro}
        documento={historia?.especialista_documento}
        firma={firma || historia?.especialista_firma}
      />
    </article>
  );
}

export function PrintRemision({ config, historia, remision, firma }) {
  const items = (Array.isArray(remision?.items) && remision.items.length
    ? remision.items
    : remision
      ? [remision]
      : []
  )
    .slice()
    .sort((a, b) => Number(a.id || 0) - Number(b.id || 0));
  const fecha = remision?.fecha || items[0]?.fecha;
  return (
    <article className="print-sheet print-remision">
      <PrintHeader config={config} titulo="REFERENCIA A ESPECIALIDAD ODONTOLÓGICA" />
      <PrintPatientBlock historia={historia} />
      <section className="print-section">
        <div className="print-grid">
          <div><strong>Fecha:</strong> {fecha || '—'}</div>
          <div><strong>Remite:</strong> {historia?.especialista_nombre || '—'}</div>
        </div>
        {items.map((r) => (
          <div key={r.id || r.especialidad_destino} className="print-remision-item">
            <h3>
              {r.especialidad_destino || '—'}
              {r.urgencia ? ` · ${r.urgencia}` : ''}
            </h3>
            <p><strong>Motivo:</strong> {r.motivo || '—'}</p>
            {(r.diagnostico || r.diagnostico_cie) && (
              <p>
                <strong>Diagnóstico:</strong> {r.diagnostico || '—'}
                {r.diagnostico_cie ? ` (${r.diagnostico_cie})` : ''}
              </p>
            )}
          </div>
        ))}
      </section>
      <PrintFooter
        especialista={historia?.especialista_nombre}
        registro={historia?.especialista_registro}
        documento={historia?.especialista_documento}
        firma={firma || historia?.especialista_firma}
      />
    </article>
  );
}

export function PrintContrareferencia({ config, historia, contrareferencia, firma }) {
  return (
    <article className="print-sheet">
      <PrintHeader config={config} titulo="CONTRA-REFERENCIA ODONTOLÓGICA" />
      <PrintPatientBlock historia={historia} />
      <section className="print-section">
        <div className="print-grid">
          <div><strong>Fecha:</strong> {contrareferencia?.fecha}</div>
          <div><strong>Especialidad origen:</strong> {contrareferencia?.especialidad_origen}</div>
          <div><strong>Atiende:</strong> {historia?.especialista_nombre || '—'}</div>
        </div>
        {(contrareferencia?.diagnostico || contrareferencia?.diagnostico_cie) && (
          <>
            <h3>Diagnóstico</h3>
            <p>
              {contrareferencia?.diagnostico || '—'}
              {contrareferencia?.diagnostico_cie ? ` (${contrareferencia.diagnostico_cie})` : ''}
            </p>
          </>
        )}
        {contrareferencia?.tratamiento_realizado && (
          <>
            <h3>Tratamiento realizado</h3>
            <p>{contrareferencia.tratamiento_realizado}</p>
          </>
        )}
        {contrareferencia?.recomendaciones && (
          <>
            <h3>Recomendaciones</h3>
            <p>{contrareferencia.recomendaciones}</p>
          </>
        )}
      </section>
      <PrintFooter
        especialista={historia?.especialista_nombre}
        registro={historia?.especialista_registro}
        documento={historia?.especialista_documento}
        firma={firma || historia?.especialista_firma}
      />
    </article>
  );
}

export function PrintOrden({ config, historia, orden, firma }) {
  const esImagen = orden?.tipo === 'imagen';
  const tipoLabel = esImagen ? 'IMAGEN DIAGNÓSTICA' : 'LABORATORIO CLÍNICO';
  const items = String(orden?.examenes || '')
    .split(/\n|;|,/)
    .map((x) => x.trim())
    .filter(Boolean);

  return (
    <article className="print-sheet print-orden-lab">
      <PrintHeader config={config} titulo={`ORDEN DE ${tipoLabel}`} />
      <PrintPatientBlock historia={historia} />

      <section className="print-section">
        <div className="print-grid">
          <div><strong>Fecha de la orden:</strong> {orden?.fecha || '—'}</div>
          <div><strong>Prioridad:</strong> {orden?.prioridad || 'Rutina'}</div>
          <div><strong>Tipo:</strong> {esImagen ? 'Imagen diagnóstica' : 'Laboratorio clínico'}</div>
          <div><strong>No. autorización:</strong> {historia?.numero_autorizacion || '—'}</div>
        </div>
      </section>

      {(orden?.diagnostico || orden?.diagnostico_cie) && (
        <section className="print-section">
          <h3>Diagnóstico / justificación clínica</h3>
          <p>
            {orden?.diagnostico || '—'}
            {orden?.diagnostico_cie ? ` (CIE: ${orden.diagnostico_cie})` : ''}
          </p>
        </section>
      )}

      <section className="print-section">
        <h3>Exámenes solicitados</h3>
        {items.length ? (
          <ul className="print-exam-list">
            {items.map((item, i) => (
              <li key={`${item}-${i}`}>
                <span className="print-check">☐</span> {item}
              </li>
            ))}
          </ul>
        ) : (
          <p>—</p>
        )}
      </section>

      {orden?.indicaciones && (
        <section className="print-section">
          <h3>Indicaciones / preparación del paciente</h3>
          <p>{orden.indicaciones}</p>
        </section>
      )}

      {!esImagen && (
        <section className="print-section">
          <h3>Uso del laboratorio</h3>
          <div className="print-grid">
            <div>☐ Muestra tomada en IPS</div>
            <div>☐ Paciente acude al laboratorio</div>
            <div>☐ Ayuno requerido</div>
            <div>☐ Resultado urgente</div>
          </div>
        </section>
      )}

      <PrintFooter
        especialista={historia?.especialista_nombre}
        registro={historia?.especialista_registro}
        documento={historia?.especialista_documento}
        firma={firma || historia?.especialista_firma}
      />
    </article>
  );
}

function money(n) {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0
  }).format(Number(n) || 0);
}

/** Cuenta de cobro para atención particular (pago directo) */
export function PrintCuentaCobro({ config, paciente, factura, items, firma, especialista, registro, documento }) {
  const lineas = items || factura?.items || [];
  const total = factura?.total ?? lineas.reduce((s, i) => s + (Number(i.valor_total) || 0), 0);

  return (
    <article className="print-sheet">
      <PrintHeader config={config} titulo="CUENTA DE COBRO — ATENCIÓN PARTICULAR" />
      <section className="print-section">
        <h3>Datos del paciente / deudor</h3>
        <div className="print-grid">
          <div><strong>Nombre:</strong> {paciente?.paciente_nombre || `${paciente?.nombres || ''} ${paciente?.apellidos || ''}`.trim()}</div>
          <div>
            <strong>Identificación:</strong>{' '}
            {paciente?.tipo_identificacion} {paciente?.numero_identificacion}
          </div>
          <div><strong>Teléfono:</strong> {paciente?.telefono_movil || '—'}</div>
          <div><strong>Ciudad:</strong> {paciente?.ciudad || '—'}</div>
        </div>
      </section>
      <section className="print-section">
        <div className="print-grid">
          <div><strong>No. documento:</strong> {factura?.numero || '—'}</div>
          <div><strong>Fecha:</strong> {factura?.fecha || new Date().toISOString().slice(0, 10)}</div>
          <div><strong>Concepto:</strong> Servicios odontológicos particulares</div>
          <div><strong>Forma de pago:</strong> Particular / pago directo</div>
        </div>
      </section>
      <section className="print-section">
        <h3>Detalle de servicios</h3>
        <table className="print-table">
          <thead>
            <tr>
              <th>CUPS</th>
              <th>Descripción</th>
              <th>Diente</th>
              <th>Cant.</th>
              <th>Valor</th>
            </tr>
          </thead>
          <tbody>
            {lineas.map((it, idx) => (
              <tr key={it.id || idx}>
                <td>{it.cups_codigo}</td>
                <td>{it.descripcion}</td>
                <td>{it.diente || '—'}</td>
                <td>{it.cantidad || 1}</td>
                <td>{money(it.valor_total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p style={{ textAlign: 'right', marginTop: 12, fontSize: '1.1rem' }}>
          <strong>TOTAL A PAGAR: {money(total)}</strong>
        </p>
      </section>
      <section className="print-section">
        <p>
          Recibí a satisfacción los servicios odontológicos descritos y me obligo al pago
          del valor total indicado en esta cuenta de cobro.
        </p>
      </section>
      <footer className="print-footer">
        <div className="print-sign">
          <div className="print-sign-line" />
          <div>Firma del paciente / responsable</div>
        </div>
        <div className="print-sign">
          {firma ? (
            <img src={firma} alt="Firma del especialista" className="print-firma-esp" />
          ) : (
            <div className="print-sign-line" />
          )}
          {especialista ? (
            <>
              <div>{especialista}</div>
              {documento && <div>CC / Doc: {documento}</div>}
              {registro && <div>Reg. profesional: {registro}</div>}
              <div>{firma ? 'Firma del especialista' : 'Firma y sello'}</div>
            </>
          ) : (
            <>
              <div>{config?.prestador_nombre || 'Prestador'}</div>
              <div>NIT {config?.prestador_nit || ''}</div>
            </>
          )}
        </div>
      </footer>
      <div className="print-generated" style={{ marginTop: 12 }}>
        Documento generado por OdontoArt — {new Date().toLocaleString('es-CO')}
      </div>
    </article>
  );
}

function PrintFooter({ especialista, registro, documento, firma }) {
  return (
    <footer className="print-footer">
      <div className="print-sign">
        {firma ? (
          <img src={firma} alt="Firma del especialista" className="print-firma-esp" />
        ) : (
          <div className="print-sign-line" />
        )}
        <div>{especialista || 'Profesional tratante'}</div>
        {documento && <div>CC / Doc: {documento}</div>}
        {registro && <div>Reg. profesional: {registro}</div>}
        <div>{firma ? 'Firma del especialista' : 'Firma y sello'}</div>
      </div>
      <div className="print-generated">
        Documento generado por OdontoArt — {new Date().toLocaleString('es-CO')}
      </div>
    </footer>
  );
}
