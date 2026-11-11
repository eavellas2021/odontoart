import { NavLink, Route, Routes, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import Login from './pages/Login';
import Home from './pages/Home';
import Pacientes from './pages/Pacientes';
import Agenda from './pages/Agenda';
import Historias from './pages/Historias';
import Configuracion from './pages/Configuracion';
import Facturacion from './pages/Facturacion';
import Consentimientos from './pages/Consentimientos';
import FirmarConsentimiento from './pages/FirmarConsentimiento';

function Shell() {
  const { user, loading, logout, isAdmin } = useAuth();

  if (loading) {
    return <div className="login-screen"><div className="login-card">Cargando sesión…</div></div>;
  }
  if (!user) return <Login />;

  return (
    <div className="app-shell">
      <aside className="sidebar no-print">
        <div className="brand">
          <strong>OdontoArt</strong>
          <span>IPS odontológica · HC local</span>
        </div>
        <nav className="nav">
          <NavLink to="/" end>Inicio</NavLink>
          <NavLink to="/pacientes">Pacientes</NavLink>
          <NavLink to="/agenda">Agenda y citas</NavLink>
          <NavLink to="/historias">Historia clínica</NavLink>
          <NavLink to="/consentimientos">Consentimientos</NavLink>
          <NavLink to="/facturacion">Facturación / CUPS</NavLink>
          {isAdmin && <NavLink to="/config">Configuración</NavLink>}
        </nav>
        <div className="sidebar-user">
          <div>
            <strong>{user.nombres}</strong>
            <span className="badge" style={{ marginLeft: 6 }}>{user.rol}</span>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={logout} style={{ color: '#fff', borderColor: 'rgba(255,255,255,0.25)' }}>
            Salir
          </button>
        </div>
      </aside>
      <main className="main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/pacientes" element={<Pacientes />} />
          <Route path="/agenda" element={<Agenda />} />
          <Route path="/historias" element={<Historias />} />
          <Route path="/consentimientos" element={<Consentimientos />} />
          <Route path="/facturacion" element={<Facturacion />} />
          <Route path="/config" element={isAdmin ? <Configuracion /> : <Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/firmar/:token" element={<FirmarConsentimiento />} />
        <Route path="/*" element={<Shell />} />
      </Routes>
    </AuthProvider>
  );
}
