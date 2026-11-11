/** Aviso de bioseguridad al atender un paciente con enfermedad de posible contagio. */
export default function AlertaContagio({ alerta, onCerrar }) {
  if (!alerta?.riesgo) return null;
  const lista = alerta.enfermedades?.length
    ? alerta.enfermedades
    : ['Enfermedad de posible contagio registrada en la anamnesis'];

  return (
    <div className="modal-backdrop alerta-contagio-backdrop" role="dialog" aria-modal="true" aria-labelledby="alerta-contagio-titulo">
      <div className="modal-card alerta-contagio-card">
        <h2 id="alerta-contagio-titulo">Precaución de bioseguridad</h2>
        <p>
          {alerta.pacienteNombre ? (
            <>
              El paciente <strong>{alerta.pacienteNombre}</strong> tiene registrada en la anamnesis una
              enfermedad de posible contagio.
            </>
          ) : (
            <>En la anamnesis consta una enfermedad de posible contagio.</>
          )}
        </p>
        <ul className="alerta-contagio-lista">
          {lista.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
        <p className="alerta-contagio-accion">
          Tome precauciones adicionales al atender: barrera, desinfección y protocolo de la IPS.
        </p>
        <div className="actions">
          <button type="button" className="btn btn-primary" onClick={onCerrar}>
            Entendido, atender con precaución
          </button>
        </div>
      </div>
    </div>
  );
}
