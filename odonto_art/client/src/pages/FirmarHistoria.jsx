import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import SignaturePad from '../components/SignaturePad';
import { publicGet, publicPost } from '../api';

export default function FirmarHistoria() {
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
    publicGet(`/historias/firmar/${token}`)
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
      setErr('Debe aceptar la firma de la historia clínica');
      return;
    }
    if (!firma) {
      setErr('Dibuje su firma en el recuadro');
      return;
    }
    setSaving(true);
    try {
      await publicPost(`/historias/firmar/${token}`, { acepto: true, firma_paciente: firma });
      setOk(true);
      setData((d) => (d ? { ...d, yaFirmado: true } : d));
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="firmar-screen">
        <div className="firmar-card">Cargando historia clínica…</div>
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
            <h1>Firma de historia clínica</h1>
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
            <span className="muted">Atención</span>
            <strong>Fecha {data.fecha}</strong>
            {data.especialista?.nombres && (
              <div className="muted">
                {data.especialista.nombres} {data.especialista.apellidos}
                {data.especialista.especialidad ? ` · ${data.especialista.especialidad}` : ''}
              </div>
            )}
          </div>
        </div>

        {data.motivo_consulta && (
          <p>
            <strong>Motivo de consulta:</strong> {data.motivo_consulta}
          </p>
        )}

        <p className="muted">
          Al firmar, declaro que he sido informado(a) sobre la atención odontológica recibida y que los
          datos registrados en mi historia clínica son correctos según mi conocimiento.
        </p>

        {ok || data.yaFirmado ? (
          <div className="alert alert-ok">Historia clínica firmada correctamente.</div>
        ) : (
          <form onSubmit={firmar}>
            {err && <div className="alert">{err}</div>}
            <label className="firmar-check">
              <input type="checkbox" checked={acepto} onChange={(e) => setAcepto(e.target.checked)} />
              Confirmo que he revisado la información y autorizo la firma de mi historia clínica.
            </label>
            <label className="field-label">Firma del paciente / representante</label>
            <SignaturePad onChange={setFirma} height={200} />
            <button className="btn btn-primary firmar-submit" type="submit" disabled={saving}>
              {saving ? 'Guardando…' : 'Firmar historia clínica'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
