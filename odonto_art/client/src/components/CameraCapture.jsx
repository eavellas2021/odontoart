import { useEffect, useRef, useState } from 'react';

export function CameraCapture({ value, onChange, required }) {
  const videoRef = useRef(null);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    return () => stop();
  }, []);

  async function start() {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      setStreaming(true);
    } catch {
      setError('No se pudo acceder a la cámara. Revise permisos del navegador.');
    }
  }

  function stop() {
    const stream = videoRef.current?.srcObject;
    if (stream) stream.getTracks().forEach((t) => t.stop());
    if (videoRef.current) videoRef.current.srcObject = null;
    setStreaming(false);
  }

  function capture() {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 320;
    canvas.height = video.videoHeight || 240;
    canvas.getContext('2d').drawImage(video, 0, 0);
    onChange(canvas.toDataURL('image/jpeg', 0.85));
    stop();
  }

  return (
    <div className="photo-box">
      <label>
        Foto del paciente {required ? '(obligatoria)' : '(opcional)'}
      </label>
      {value ? (
        <img className="photo-preview" src={value} alt="Paciente" />
      ) : (
        <div className="photo-preview placeholder">Sin foto</div>
      )}
      {streaming && <video ref={videoRef} className="camera" muted playsInline />}
      <div className="actions">
        {!streaming ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={start}>
            Abrir cámara
          </button>
        ) : (
          <>
            <button type="button" className="btn btn-primary btn-sm" onClick={capture}>
              Tomar foto
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={stop}>
              Cancelar
            </button>
          </>
        )}
        {value && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange('')}>
            Quitar foto
          </button>
        )}
      </div>
      {error && <div className="alert">{error}</div>}
    </div>
  );
}
