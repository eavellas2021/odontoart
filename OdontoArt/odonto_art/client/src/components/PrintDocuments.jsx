import { OdontogramaGrafico } from './Odontograma';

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

export function PrintPatientBlock({ historia, mostrarEspecialista = true }) {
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
        {mostrarEspecialista && (
          <>
            <div><strong>Especialista:</strong> {historia.especialista_nombre || '—'}</div>
            <div><strong>Especialidad:</strong> {historia.especialista_especialidad || historia.especialidad || '—'}</div>
          </>
        )}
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

export function PrintHistoria({ config, historia, form, dientes, dientesCatalogo = [] }) {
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
        {(() => {
          const a = form.anamnesis && typeof form.anamnesis === 'object' ? form.anamnesis : {};
          return (
            <div className="print-grid">
              <div><strong>Alergias:</strong> {a.alergias || '—'}</div>
              <div><strong>Medicamentos actuales:</strong> {a.medicamentos_actuales || '—'}</div>
              <div><strong>Enfermedades sistémicas:</strong> {a.enfermedades_sistemicas || '—'}</div>
              <div><strong>Antecedentes personales:</strong> {a.antecedentes_personales || '—'}</div>
              <div><strong>Antecedentes familiares:</strong> {a.antecedentes_familiares || '—'}</div>
              <div><strong>Hábitos:</strong> {a.habitos || '—'}</div>
              {a.revision_sistemas && (
                <div><strong>Revisión por sistemas:</strong> {a.revision_sistemas}</div>
              )}
            </div>
          );
        })()}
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
      <section className="print-section">
        <h3>Evolución</h3>
        <p>{form.observaciones || '—'}</p>
      </section>
      <section className="print-section print-odontograma-block">
        <h3>Odontograma ({form.tipo_odontograma === 'nino' ? 'niño' : 'adulto'})</h3>
        <OdontogramaGrafico
          tipo={form.tipo_odontograma}
          dientesCatalogo={dientesCatalogo?.length ? dientesCatalogo : []}
          value={dientes || []}
        />
        {(dientes || []).length > 0 && (
          <>
            <h3 style={{ marginTop: '1rem' }}>Información por diente</h3>
            <table className="print-table">
              <thead>
                <tr>
                  <th>Diente</th>
                  <th>Condición</th>
                  <th>Superficie</th>
                  <th>Diagnóstico</th>
                  <th>CIE</th>
                  <th>Tratamiento</th>
                  <th>Observaciones</th>
                </tr>
              </thead>
              <tbody>
                {dientes.map((d) => (
                  <tr key={d.numero_diente}>
                    <td>{d.numero_diente}</td>
                    <td>{d.condicion || '—'}</td>
                    <td>{d.superficie || '—'}</td>
                    <td>{d.diagnostico || '—'}</td>
                    <td>{d.diagnostico_cie || '—'}</td>
                    <td>{d.tratamiento || '—'}</td>
                    <td>{d.observaciones || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>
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
      {((historia?.ordenes || []).filter((o) => o.tipo === 'imagen')).length > 0 && (
        <section className="print-section">
          <h3>Lectura y diagnóstico de imágenes</h3>
          {(historia.ordenes || [])
            .filter((o) => o.tipo === 'imagen')
            .map((o) => (
              <div key={o.id} className="print-block">
                <strong>{o.fecha} — {(o.examenes || '').replace(/\n/g, ', ')}</strong>
                <div>Lectura: {o.lectura || '—'}</div>
                <div>Diagnóstico: {o.impresion_diagnostica || '—'}</div>
              </div>
            ))}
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
              </tr>
            </thead>
            <tbody>
              {historia.sesion_procedimientos.map((it) => (
                <tr key={it.id}>
                  <td>{it.cups_codigo}</td>
                  <td>{it.descripcion}</td>
                  <td>{it.diente || '—'}</td>
                  <td>{it.cantidad}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <PrintFooter
        especialista={historia?.especialista_nombre}
        especialidad={historia?.especialista_especialidad}
        registro={historia?.especialista_registro}
        documento={historia?.especialista_documento}
        firma={historia?.especialista_firma}
      />
    </article>
  );
}

export function PrintFormula({ config, historia, formula }) {
  const meds = parseMeds(formula?.medicamentos);
  return (
    <article className="print-sheet">
      <PrintHeader config={config} titulo="FÓRMULA MÉDICA / PRESCRIPCIÓN" />
      <PrintPatientBlock historia={historia} mostrarEspecialista={false} />
      <section className="print-section">
        <h3>Profesional que prescribe</h3>
        <div className="print-grid">
          <div><strong>Nombre:</strong> {historia?.especialista_nombre || '—'}</div>
          <div><strong>Especialidad:</strong> {historia?.especialista_especialidad || '—'}</div>
        </div>
      </section>
      <section className="print-section">
        <h3>Medicamentos</h3>
        {(meds || []).map((m, i) => (
          <div key={i} className="print-med-line">
            <span className="med-item">
              {i + 1}. {m.nombre}
              {m.dosis ? ` ${m.dosis}` : ''}
            </span>
            <span className="med-cant">Cant. {m.cantidad || 1}</span>
            <span className="med-ind">{m.indicaciones || formula?.indicaciones || '—'}</span>
          </div>
        ))}
        <p><strong>Fecha:</strong> {formula?.fecha}</p>
      </section>
      <PrintFooter
        especialista={historia?.especialista_nombre}
        especialidad={historia?.especialista_especialidad}
        registro={historia?.especialista_registro}
        documento={historia?.especialista_documento}
        firma={historia?.especialista_firma}
      />
    </article>
  );
}

export function PrintIncapacidad({ config, historia, incapacidad }) {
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
        especialidad={historia?.especialista_especialidad}
        registro={historia?.especialista_registro}
        documento={historia?.especialista_documento}
        firma={historia?.especialista_firma}
      />
    </article>
  );
}

export function PrintRemision({ config, historia, remision }) {
  return (
    <article className="print-sheet">
      <PrintHeader config={config} titulo="REMISIÓN A ESPECIALIDAD ODONTOLÓGICA" />
      <PrintPatientBlock historia={historia} />
      <section className="print-section">
        <div className="print-grid">
          <div><strong>Fecha:</strong> {remision?.fecha}</div>
          <div><strong>Urgencia:</strong> {remision?.urgencia || 'Rutina'}</div>
          <div><strong>Especialidad destino:</strong> {remision?.especialidad_destino}</div>
          <div><strong>Remite:</strong> {historia?.especialista_nombre || '—'}</div>
        </div>
        <h3>Motivo de remisión</h3>
        <p>{remision?.motivo || '—'}</p>
        {(remision?.diagnostico || remision?.diagnostico_cie) && (
          <>
            <h3>Diagnóstico</h3>
            <p>
              {remision?.diagnostico || '—'}
              {remision?.diagnostico_cie ? ` (${remision.diagnostico_cie})` : ''}
            </p>
          </>
        )}
        {remision?.hallazgos && (
          <>
            <h3>Hallazgos / resumen clínico</h3>
            <p>{remision.hallazgos}</p>
          </>
        )}
      </section>
      <PrintFooter
        especialista={historia?.especialista_nombre}
        especialidad={historia?.especialista_especialidad}
        registro={historia?.especialista_registro}
        documento={historia?.especialista_documento}
        firma={historia?.especialista_firma}
      />
    </article>
  );
}

export function PrintOrden({ config, historia, orden }) {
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
        especialidad={historia?.especialista_especialidad}
        registro={historia?.especialista_registro}
        documento={historia?.especialista_documento}
        firma={historia?.especialista_firma}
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
export function PrintCuentaCobro({ config, paciente, factura, items, historia }) {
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
          {historia?.especialista_firma ? (
            <img src={historia.especialista_firma} alt="Firma del odontólogo" className="print-firma" />
          ) : (
            <div className="print-sign-line" />
          )}
          <div>{historia?.especialista_nombre || config?.prestador_nombre || 'Prestador'}</div>
          {historia?.especialista_especialidad && <div>{historia.especialista_especialidad}</div>}
          {historia?.especialista_registro && <div>Reg. profesional: {historia.especialista_registro}</div>}
          <div>NIT {config?.prestador_nit || ''}</div>
          <div>Firma y sello</div>
        </div>
      </footer>
      <div className="print-generated" style={{ marginTop: 12 }}>
        Documento generado por OdontoArt — {new Date().toLocaleString('es-CO')}
      </div>
    </article>
  );
}

function PrintFooter({ especialista, especialidad, registro, documento, firma }) {
  return (
    <footer className="print-footer">
      <div className="print-sign">
        {firma ? (
          <img src={firma} alt="Firma del odontólogo" className="print-firma" />
        ) : (
          <div className="print-sign-line" />
        )}
        <div>{especialista || 'Profesional tratante'}</div>
        {especialidad && <div>{especialidad}</div>}
        {documento && <div>CC / Doc: {documento}</div>}
        {registro && <div>Reg. profesional: {registro}</div>}
        <div>Firma y sello</div>
      </div>
      <div className="print-generated">
        Documento generado por OdontoArt — {new Date().toLocaleString('es-CO')}
      </div>
    </footer>
  );
}
