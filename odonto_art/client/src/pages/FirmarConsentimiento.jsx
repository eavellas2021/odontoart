import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import SignaturePad from '../components/SignaturePad';
import { publicGet, publicPost } from '../api';

export default function FirmarConsentimiento() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [firma, setFirma] = useState(null);
  const [acepto, setAcepto] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLoading(true);
    publicGet(`/consentimientos/firmar/${token}`)
      .then((d) => {
        setData(d);
        if (d.yaFirmado) setOk(true);
      })
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false));
  }, [token]);

  async function firmar(e) {
    e.preventDefault();
    setErr('');
    if (!acepto) {
      setErr('Debe marcar que acepta el consentimiento');
      return;
    }
    if (!firma) {
      setErr('Dibuje su firma en el recuadro');
      return;
    }
    setSaving(true);
    try {
      await publicPost(`/consentimientos/firmar/${token}`, {
        acepto: true,
        firma_paciente: firma
      });
      setOk(true);
      setData((d) => (d ? { ...d, yaFirmado: true, estado: 'firmado' } : d));
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="firmar-screen">
        <div className="firmar-card">Cargando consentimiento…</div>
      </div>
    );
  }

  if (!data && err) {
    return (
      <div className="firmar-screen">
        <div className="firmar-card">
          <h1>No disponible</h1>
          <p className="alert">{err}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="firmar-screen">
      <div className="firmar-card">
        <header className="firmar-head">
          {data.prestador?.logo ? (
            <img src={data.prestador.logo} alt="" className="firmar-logo" />
          ) : null}
          <div>
            <strong>{data.prestador?.nombre || 'OdontoArt'}</strong>
            <h1>{data.titulo}</h1>
          </div>
        </header>

        <div className="firmar-meta">
          <div>
            <span className="muted">Paciente</span>
            <strong>
              {data.paciente.nombres} {data.paciente.apellidos}
            </strong>
            <div className="muted">
              {data.paciente.tipo_identificacion} {data.paciente.numero_identificacion}
            </div>
          </div>
          <div>
            <span className="muted">Odontólogo(a)</span>
            <strong>
              {data.especialista.nombres} {data.especialista.apellidos}
            </strong>
            <div className="muted">{data.especialista.especialidad}</div>
          </div>
        </div>

        <p>
          <strong>Procedimiento:</strong> {data.procedimiento}
        </p>

        <div className="firmar-texto">{data.contenido}</div>

        {data.especialista?.firma ? (
          <div className="firmar-firma-esp">
            <span className="muted">Firma del especialista</span>
            <img src={data.especialista.firma} alt="Firma del especialista" />
            <strong>
              {data.especialista.nombres} {data.especialista.apellidos}
            </strong>
            <div className="muted">{data.especialista.especialidad}</div>
          </div>
        ) : null}

        {ok || data.yaFirmado ? (
          <div className="alert alert-ok">
            Consentimiento firmado correctamente.
            <div style={{ marginTop: 12 }}>
              <a
                className="btn btn-primary"
                href={`/api/consentimientos/firmar/${token}/pdf`}
                target="_blank"
                rel="noreferrer"
              >
                Ver / descargar PDF
              </a>
            </div>
          </div>
        ) : (
          <form onSubmit={firmar}>
            {err && <div className="alert">{err}</div>}
            <label className="firmar-check">
              <input type="checkbox" checked={acepto} onChange={(e) => setAcepto(e.target.checked)} />
              He leído y acepto el consentimiento informado de forma libre y voluntaria.
            </label>
            <label className="field-label">Firma del paciente / representante</label>
            <SignaturePad onChange={setFirma} height={200} />
            <button className="btn btn-primary firmar-submit" type="submit" disabled={saving}>
              {saving ? 'Guardando…' : 'Firmar consentimiento'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
