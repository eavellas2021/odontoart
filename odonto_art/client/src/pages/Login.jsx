import { useState } from 'react';
import { useAuth } from '../auth/AuthContext';

export default function Login() {
  const { login } = useAuth();
  const [usuario, setUsuario] = useState('admin');
  const [password, setPassword] = useState('admin123');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      await login(usuario, password);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-screen">
      <form className="login-card" onSubmit={submit}>
        <div className="login-brand">
          <strong>OdontoArt</strong>
          <span>Historia clínica odontológica · acceso local</span>
        </div>
        {err && <div className="alert">{err}</div>}
        <div className="field">
          <label>Usuario</label>
          <input value={usuario} onChange={(e) => setUsuario(e.target.value)} autoFocus required />
        </div>
        <div className="field">
          <label>Contraseña</label>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        <button className="btn btn-primary" type="submit" disabled={busy} style={{ width: '100%', marginTop: 8 }}>
          {busy ? 'Ingresando…' : 'Ingresar'}
        </button>
        <p className="login-hint">
          Demo: <code>admin / admin123</code> · <code>odontologo / odonto123</code>
        </p>
        <p className="login-hint muted" style={{ marginTop: 8 }}>
          Si ve &quot;Failed to fetch&quot;, inicie el servidor: <code>npm run dev</code> en la carpeta
          OdontoArt, o abra <code>http://localhost:3001</code> si ya compiló la app.
        </p>
      </form>
    </div>
  );
}
