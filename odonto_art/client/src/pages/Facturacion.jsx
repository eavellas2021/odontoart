import { useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth/AuthContext';
import { PrintCuentaCobro } from '../components/PrintDocuments';
import ComboBox from '../components/ComboBox';
import { BuilderPad, useBuilderWindow } from '../components/BuilderList';

function money(n) {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0
  }).format(n || 0);
}

function esParticular(tipo) {
  return tipo === '04' || String(tipo || '').toLowerCase() === 'particular';
}

export default function Facturacion() {
  const { isAdmin } = useAuth();
  const [cups, setCups] = useState([]);
  const [facturas, setFacturas] = useState([]);
  const [paquetes, setPaquetes] = useState([]);
  const [config, setConfig] = useState({});
  const [detalle, setDetalle] = useState(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [editCodigo, setEditCodigo] = useState(null);
  const [editNombre, setEditNombre] = useState('');
  const [editValor, setEditValor] = useState('');
  const [nuevoCups, setNuevoCups] = useState({
    codigo: '',
    nombre: '',
    tipo: 'procedimiento',
    valor: ''
  });
  const [printCobro, setPrintCobro] = useState(false);
  const [consecutivo, setConsecutivo] = useState('');
  const [paqueteForm, setPaqueteForm] = useState({
    codigo: '',
    nombre: '',
    descripcion: '',
    items: []
  });
  const [paqueteCups, setPaqueteCups] = useState('');
  const [paqueteCant, setPaqueteCant] = useState('1');
  const [epsList, setEpsList] = useState([]);
  const [relMes, setRelMes] = useState(String(new Date().getMonth() + 1));
  const [relAnio, setRelAnio] = useState(String(new Date().getFullYear()));
  const [relEps, setRelEps] = useState('RES004');

  async function refresh() {
    const [c, f, cfg, pq] = await Promise.all([
      api.get('/cups'),
      api.get('/facturas'),
      api.get('/config'),
      api.get('/paquetes')
    ]);
    setCups(c);
    setFacturas(f);
    setConfig(cfg);
    setPaquetes(pq || []);
    setConsecutivo(String(cfg.factura_consecutivo || '1'));
  }

  function proximaFactura(valor) {
    const n = Number(valor);
    const prefijo = config.factura_prefijo || 'FEV';
    if (!Number.isInteger(n) || n < 1) return '—';
    return `${prefijo}-${String(n).padStart(5, '0')}`;
  }

  async function guardarConsecutivo(e) {
    e.preventDefault();
    setErr('');
    const n = Number(consecutivo);
    if (!Number.isInteger(n) || n < 1) {
      setErr('Indique el consecutivo de la factura en la que va, un número entero mayor que cero.');
      return;
    }
    try {
      const r = await api.put('/facturas/consecutivo', { consecutivo: n });
      setConfig((c) => ({ ...c, factura_consecutivo: r.factura_consecutivo }));
      setConsecutivo(String(r.factura_consecutivo));
      setMsg(`Consecutivo guardado. La próxima factura será ${r.proxima} y aumentará en 1 con cada una que se genere.`);
    } catch (ex) {
      setErr(ex.message);
    }
  }

  useEffect(() => {
    refresh().catch((e) => setErr(e.message));
    api.get('/catalogos').then((c) => setEpsList(c.eps || [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (!printCobro) return undefined;
    const t = setTimeout(() => {
      window.print();
      setTimeout(() => setPrintCobro(false), 250);
    }, 150);
    return () => clearTimeout(t);
  }, [printCobro]);

  async function crearCups(e) {
    e.preventDefault();
    setErr('');
    const codigo = nuevoCups.codigo.trim();
    const nombre = nuevoCups.nombre.trim();
    const valor = Number(nuevoCups.valor);
    if (!codigo) {
      setErr('Indique el código del CUPS');
      return;
    }
    if (!nombre) {
      setErr('Indique el nombre del CUPS');
      return;
    }
    if (!Number.isInteger(valor) || valor < 0) {
      setErr('Indique un valor entero mayor o igual a cero');
      return;
    }
    try {
      await api.post('/cups', { codigo, nombre, tipo: nuevoCups.tipo, valor });
      setNuevoCups({ codigo: '', nombre: '', tipo: 'procedimiento', valor: '' });
      setMsg(`CUPS ${codigo} creado`);
      await refresh();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function guardarTarifa(codigo) {
    const nombre = editNombre.trim();
    if (!nombre) {
      setErr('Indique el nombre del CUPS');
      return;
    }
    try {
      await api.put(`/cups/${codigo}`, { valor: Number(editValor), nombre });
      setEditCodigo(null);
      setMsg(`CUPS ${codigo} actualizado`);
      await refresh();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function anularRipsFactura(factura) {
    if (!factura?.rips_export_id) return;
    if (!window.confirm(`¿Anular el RIPS de la factura ${factura.numero}? Después podrá volver a generar el JSON desde la historia clínica.`)) {
      return;
    }
    setErr('');
    try {
      await api.post(`/rips/${factura.rips_export_id}/anular`);
      setMsg(`RIPS de la factura ${factura.numero} anulado. Puede volver a generarlo desde la historia clínica.`);
      await refresh();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function verFactura(id) {
    setDetalle(await api.get(`/facturas/${id}`));
  }

  function imprimirCuentaCobro() {
    if (!detalle) return;
    if (!esParticular(detalle.tipo_afiliado)) {
      setErr(
        'La cuenta de cobro aplica a atención particular (tipo afiliado Particular / 04). Este paciente tiene otro régimen.'
      );
      return;
    }
    setErr('');
    setPrintCobro(true);
  }

  function addItemPaquete() {
    if (!paqueteCups) return;
    const c = cups.find((x) => x.codigo === paqueteCups);
    if (!c) return;
    setPaqueteForm((f) => ({
      ...f,
      items: [
        ...f.items,
        { cups_codigo: c.codigo, nombre: c.nombre, cantidad: Number(paqueteCant) || 1 }
      ]
    }));
    setPaqueteCups('');
    setPaqueteCant('1');
  }

  async function descargarRelacion(e) {
    e.preventDefault();
    setErr('');
    const eps = epsList.find((x) => x.codigo === relEps);
    const nombreEps = String(eps?.nombre || (relEps ? relEps : 'TODAS')).replace(/\s+/g, '_');
    const mes = String(relMes).padStart(2, '0');
    try {
      await api.download(
        `/facturas/relacion-atenciones?anio=${encodeURIComponent(relAnio)}&mes=${encodeURIComponent(relMes)}&eps=${encodeURIComponent(relEps)}`,
        `Relacion_${nombreEps}_${relAnio}-${mes}.xlsx`
      );
      setMsg('Relación de pacientes descargada');
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function crearPaquete(e) {
    e.preventDefault();
    setErr('');
    try {
      await api.post('/paquetes', paqueteForm);
      setPaqueteForm({ codigo: '', nombre: '', descripcion: '', items: [] });
      setMsg('Paquete de servicios creado');
      await refresh();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  const ventanaCups = useBuilderWindow(cups.length, 52, 440);
  const ventanaFacturas = useBuilderWindow(facturas.length, 56, 440);

  return (
    <div>
      <div className="screen-only">
        <div className="page-head no-print">
          <div>
            <h1>Facturación y CUPS</h1>
            <p>Tarifas, paquetes de servicios, facturas y cuenta de cobro</p>
          </div>
        </div>

        {err && <div className="alert no-print">{err}</div>}
        {msg && <div className="alert alert-ok no-print">{msg}</div>}

        <form className="card no-print" onSubmit={descargarRelacion} style={{ marginBottom: '1rem' }}>
          <h3 style={{ marginTop: 0 }}>Relación de pacientes atendidos</h3>
          <p className="muted" style={{ marginTop: 0 }}>
            Descarga el Excel de las facturas generadas en el mes, aunque la atención sea de otro mes. Incluye documento, régimen, autorización, nombres, CUPS, valores, factura, diagnóstico, municipio y sector. Elija la EPS o Todas.
          </p>
          <div className="form-grid">
            <div className="field">
              <label>Mes</label>
              <select value={relMes} onChange={(e) => setRelMes(e.target.value)}>
                {['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'].map((nombre, i) => (
                  <option key={nombre} value={String(i + 1)}>{nombre}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Año</label>
              <input
                type="number"
                min="2000"
                max="2100"
                required
                value={relAnio}
                onChange={(e) => setRelAnio(e.target.value)}
              />
            </div>
            <div className="field">
              <label>EPS</label>
              <select value={relEps} onChange={(e) => setRelEps(e.target.value)}>
                <option value="">Todas</option>
                {epsList.map((e) => (
                  <option key={e.codigo} value={e.codigo}>{e.nombre}</option>
                ))}
              </select>
            </div>
            <div className="actions">
              <button className="btn btn-primary" type="submit">Generar relación</button>
            </div>
          </div>
        </form>

        <form className="card no-print" onSubmit={guardarConsecutivo} style={{ marginBottom: '1rem' }}>
          <h3 style={{ marginTop: 0 }}>Consecutivo de factura</h3>
          <p className="muted" style={{ marginTop: 0 }}>
            Escriba el número en el que va. La próxima factura usará ese consecutivo y, al generarse, pasará al siguiente.
          </p>
          <div className="form-grid">
            <div className="field">
              <label>Consecutivo actual</label>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={consecutivo}
                onChange={(e) => setConsecutivo(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Próxima factura</label>
              <input readOnly value={proximaFactura(consecutivo)} />
            </div>
            <div className="actions">
              <button className="btn btn-primary" type="submit">
                Guardar consecutivo
              </button>
            </div>
          </div>
        </form>

        <div className="card no-print" style={{ marginBottom: '1rem' }}>
          <h3>Paquetes de servicios (varios CUPS)</h3>
          <p className="muted" style={{ marginTop: 0 }}>
            Defina paquetes (ej. higiene + flúor + sellantes) para cargarlos juntos en una sesión clínica.
          </p>
          <div className="grid-2">
            <form onSubmit={crearPaquete} className="form-grid">
              <div className="field">
                <label>Código paquete</label>
                <input
                  required
                  value={paqueteForm.codigo}
                  onChange={(e) => setPaqueteForm({ ...paqueteForm, codigo: e.target.value })}
                  placeholder="PKG-HIGIENE"
                />
              </div>
              <div className="field">
                <label>Nombre</label>
                <input
                  required
                  value={paqueteForm.nombre}
                  onChange={(e) => setPaqueteForm({ ...paqueteForm, nombre: e.target.value })}
                />
              </div>
              <div className="field full">
                <label>Descripción</label>
                <input
                  value={paqueteForm.descripcion}
                  onChange={(e) => setPaqueteForm({ ...paqueteForm, descripcion: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Agregar CUPS</label>
                <ComboBox value={paqueteCups} onChange={(e) => setPaqueteCups(e.target.value)}>
                  <option value="">—</option>
                  {cups.map((c) => (
                    <option key={c.codigo} value={c.codigo}>
                      {c.codigo} — {c.nombre}
                    </option>
                  ))}
                </ComboBox>
              </div>
              <div className="field">
                <label>Cantidad</label>
                <input
                  type="number"
                  min="1"
                  value={paqueteCant}
                  onChange={(e) => setPaqueteCant(e.target.value)}
                />
              </div>
              <div className="actions">
                <button type="button" className="btn btn-ghost" onClick={addItemPaquete}>
                  Agregar CUPS al paquete
                </button>
                <button className="btn btn-primary" type="submit" disabled={!paqueteForm.items.length}>
                  Guardar paquete
                </button>
              </div>
              {paqueteForm.items.length > 0 && (
                <ul className="field full" style={{ margin: 0 }}>
                  {paqueteForm.items.map((it, i) => (
                    <li key={`${it.cups_codigo}-${i}`}>
                      {it.cups_codigo} ×{it.cantidad} — {it.nombre}{' '}
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() =>
                          setPaqueteForm((f) => ({
                            ...f,
                            items: f.items.filter((_, idx) => idx !== i)
                          }))
                        }
                      >
                        Quitar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </form>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Código</th>
                    <th>Nombre</th>
                    <th>Ítems</th>
                  </tr>
                </thead>
                <tbody>
                  {paquetes.map((p) => (
                    <tr key={p.id}>
                      <td><code>{p.codigo}</code></td>
                      <td>
                        {p.nombre}
                        {p.descripcion && <div className="muted">{p.descripcion}</div>}
                      </td>
                      <td>
                        {(p.items || [])
                          .map((it) => `${it.cups_codigo}×${it.cantidad}`)
                          .join(', ') || '—'}
                      </td>
                    </tr>
                  ))}
                  {!paquetes.length && (
                    <tr>
                      <td colSpan={3} className="muted">
                        Aún no hay paquetes
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="grid-2 no-print">
          <div className="card table-wrap">
            <h3>Catálogo CUPS / tarifas</h3>
            {isAdmin && (
              <form className="form-grid" onSubmit={crearCups} style={{ marginBottom: 12 }}>
                <div className="field">
                  <label>Código</label>
                  <input
                    required
                    value={nuevoCups.codigo}
                    maxLength={16}
                    onChange={(e) => setNuevoCups({ ...nuevoCups, codigo: e.target.value })}
                    placeholder="890705"
                  />
                </div>
                <div className="field">
                  <label>Nombre</label>
                  <input
                    required
                    value={nuevoCups.nombre}
                    maxLength={255}
                    onChange={(e) => setNuevoCups({ ...nuevoCups, nombre: e.target.value })}
                    placeholder="Descripción del CUPS"
                  />
                </div>
                <div className="field">
                  <label>Tipo</label>
                  <select
                    value={nuevoCups.tipo}
                    onChange={(e) => setNuevoCups({ ...nuevoCups, tipo: e.target.value })}
                  >
                    <option value="consulta">consulta</option>
                    <option value="procedimiento">procedimiento</option>
                  </select>
                </div>
                <div className="field">
                  <label>Valor</label>
                  <input
                    required
                    type="number"
                    min="0"
                    step="1"
                    value={nuevoCups.valor}
                    onChange={(e) => setNuevoCups({ ...nuevoCups, valor: e.target.value })}
                  />
                </div>
                <div className="actions">
                  <button className="btn btn-primary" type="submit">Crear CUPS</button>
                </div>
              </form>
            )}
            <div className="table-wrap builder-viewport" style={{ maxHeight: ventanaCups.viewport }} onScroll={ventanaCups.onScroll}>
            <table>
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Descripción</th>
                  <th>Tipo</th>
                  <th>Valor</th>
                  {isAdmin && <th></th>}
                </tr>
              </thead>
              <tbody>
                <BuilderPad height={ventanaCups.padBefore} colSpan={isAdmin ? 5 : 4} />
                {cups.slice(ventanaCups.start, ventanaCups.end).map((c) => (
                  <tr key={c.codigo}>
                    <td>
                      <code>{c.codigo}</code>
                    </td>
                    <td>
                      {editCodigo === c.codigo ? (
                        <input
                          value={editNombre}
                          onChange={(e) => setEditNombre(e.target.value)}
                          maxLength={255}
                          style={{ width: '100%', minWidth: 220 }}
                        />
                      ) : (
                        c.nombre
                      )}
                    </td>
                    <td>
                      <span className="badge">{c.tipo}</span>
                    </td>
                    <td>
                      {editCodigo === c.codigo ? (
                        <input
                          type="number"
                          value={editValor}
                          onChange={(e) => setEditValor(e.target.value)}
                          style={{ width: 110 }}
                        />
                      ) : (
                        money(c.valor)
                      )}
                    </td>
                    {isAdmin && (
                      <td>
                        {editCodigo === c.codigo ? (
                          <div className="actions">
                            <button
                              className="btn btn-primary btn-sm"
                              onClick={() => guardarTarifa(c.codigo)}
                            >
                              OK
                            </button>
                            <button
                              className="btn btn-ghost btn-sm"
                              onClick={() => setEditCodigo(null)}
                            >
                              X
                            </button>
                          </div>
                        ) : (
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => {
                              setEditCodigo(c.codigo);
                              setEditNombre(c.nombre || '');
                              setEditValor(String(c.valor));
                            }}
                          >
                            Editar
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
                <BuilderPad height={ventanaCups.padAfter} colSpan={isAdmin ? 5 : 4} />
              </tbody>
            </table>
            </div>
          </div>

          <div className="card">
            <h3>Facturas / cuentas recientes</h3>
            <div className="table-wrap builder-viewport" style={{ maxHeight: ventanaFacturas.viewport }} onScroll={ventanaFacturas.onScroll}>
              <table>
                <thead>
                  <tr>
                    <th>Número</th>
                    <th>Paciente</th>
                    <th>Régimen</th>
                    <th>Fecha</th>
                    <th>Total</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  <BuilderPad height={ventanaFacturas.padBefore} colSpan={6} />
                  {facturas.slice(ventanaFacturas.start, ventanaFacturas.end).map((f) => (
                    <tr key={f.id}>
                      <td>{f.numero}</td>
                      <td>{f.paciente_nombre}</td>
                      <td>
                        {esParticular(f.tipo_afiliado) ? (
                          <span className="badge">Particular</span>
                        ) : (
                          f.tipo_afiliado || '—'
                        )}
                      </td>
                      <td>{f.fecha}</td>
                      <td>{money(f.total)}</td>
                      <td>
                        <div className="actions">
                          <button className="btn btn-ghost btn-sm" onClick={() => verFactura(f.id)}>
                            Ver
                          </button>
                          {f.rips_export_id && (
                            <button className="btn btn-ghost btn-sm" type="button" onClick={() => anularRipsFactura(f)}>
                              Anular RIPS
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  <BuilderPad height={ventanaFacturas.padAfter} colSpan={6} />
                </tbody>
              </table>
            </div>

            {detalle && (
              <div style={{ marginTop: 16, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
                <h3>{detalle.numero}</h3>
                <p style={{ color: 'var(--ink-soft)', margin: 0 }}>
                  {detalle.paciente_nombre} · {detalle.tipo_identificacion}{' '}
                  {detalle.numero_identificacion}
                  {esParticular(detalle.tipo_afiliado) ? ' · Particular' : ''}
                </p>
                <p style={{ margin: '0.3rem 0' }}>
                  Total: <strong>{money(detalle.total)}</strong>
                </p>
                <table>
                  <thead>
                    <tr>
                      <th>CUPS</th>
                      <th>Descripción</th>
                      <th>Diente</th>
                      <th>Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(detalle.items || []).map((it) => (
                      <tr key={it.id}>
                        <td>{it.cups_codigo}</td>
                        <td>{it.descripcion}</td>
                        <td>{it.diente || '—'}</td>
                        <td>{money(it.valor_total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="actions" style={{ marginTop: 12 }}>
                  <button className="btn btn-primary" type="button" onClick={imprimirCuentaCobro}>
                    Imprimir cuenta de cobro
                  </button>
                </div>
                {!esParticular(detalle.tipo_afiliado) && (
                  <p style={{ color: 'var(--ink-soft)', fontSize: '0.85rem' }}>
                    Tip: la cuenta de cobro está pensada para afiliados particulares (código 04).
                    Puede imprimirla de todos modos solo si el paciente está marcado como particular.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="print-root" aria-hidden={!printCobro}>
        {printCobro && detalle && (
          <PrintCuentaCobro
            config={config}
            paciente={detalle}
            factura={detalle}
            items={detalle.items}
          />
        )}
      </div>
    </div>
  );
}
