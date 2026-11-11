import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

export default function Home() {
  const [stats, setStats] = useState({ pacientes: 0, citas: 0, historias: 0, especialistas: 0 });

  useEffect(() => {
    Promise.all([
      api.get('/pacientes'),
      api.get('/citas'),
      api.get('/especialistas'),
      api.get('/rips')
    ]).then(([p, c, e, r]) => {
      setStats({
        pacientes: p.length,
        citas: c.length,
        especialistas: e.length,
        historias: r.length
      });
    }).catch(() => {});
  }, []);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>OdontoArt</h1>
          <p>Historia clínica odontológica para IPS — servidor local</p>
        </div>
      </div>

      <div className="stat-row">
        <div className="stat"><strong>{stats.pacientes}</strong><span>Pacientes</span></div>
        <div className="stat"><strong>{stats.citas}</strong><span>Citas</span></div>
        <div className="stat"><strong>{stats.especialistas}</strong><span>Especialistas</span></div>
        <div className="stat"><strong>{stats.historias}</strong><span>Exportaciones RIPS</span></div>
      </div>

      <div className="grid-3">
        <Link className="card" to="/pacientes">
          <h3>Pacientes</h3>
          <p>Registro por identificación, foto, EPS y autorización.</p>
        </Link>
        <Link className="card" to="/agenda">
          <h3>Agenda y citas</h3>
          <p>Abra agenda del especialista y asigne citas odontológicas.</p>
        </Link>
        <Link className="card" to="/historias">
          <h3>Historia clínica</h3>
          <p>Odontograma, fórmula, labs, endodoncia e impresión.</p>
        </Link>
        <Link className="card" to="/consentimientos">
          <h3>Consentimientos</h3>
          <p>PDF con firma del odontólogo y firma del paciente en tablet.</p>
        </Link>
      </div>
    </div>
  );
}
