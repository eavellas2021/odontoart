import { useSearchParams } from 'react-router-dom';
import EspecialistasPanel from '../components/EspecialistasPanel';
import EspecialidadesAdmin from '../components/EspecialidadesAdmin';
import Medicamentos from './Medicamentos';

const SECCIONES = [
  ['especialistas', 'Especialistas'],
  ['especialidades', 'Especialidades'],
  ['medicamentos', 'Medicamentos']
];

export default function Parametros() {
  const [params, setParams] = useSearchParams();
  const seccion = SECCIONES.some(([id]) => id === params.get('seccion'))
    ? params.get('seccion')
    : 'especialistas';

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Parámetros</h1>
          <p>Especialistas, especialidades destino y medicamentos</p>
        </div>
      </div>
      <div className="tabs no-print">
        {SECCIONES.map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`tab ${seccion === id ? 'active' : ''}`}
            onClick={() => setParams({ seccion: id })}
          >
            {label}
          </button>
        ))}
      </div>
      {seccion === 'especialistas' && <EspecialistasPanel />}
      {seccion === 'especialidades' && <EspecialidadesAdmin />}
      {seccion === 'medicamentos' && <Medicamentos embedded />}
    </div>
  );
}
