import { useEffect, useState } from 'react';
import { NavLink, Route, Routes, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import Login from './pages/Login';
import Home from './pages/Home';
import Pacientes from './pages/Pacientes';
import Agenda from './pages/Agenda';
import Historias from './pages/Historias';
import Configuracion from './pages/Configuracion';
import Facturacion from './pages/Facturacion';
import Consentimientos from './pages/Consentimientos';
import Parametros from './pages/Parametros';
import FirmarConsentimiento from './pages/FirmarConsentimiento';
import FirmarHistoria from './pages/FirmarHistoria';

function Icon({ d }) {
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d={d} />
    </svg>
  );
}

const ICONS = {
  inicio: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
  pacientes: 'M12 12c2.7 0 5-2.3 5-5s-2.3-5-5-5-5 2.3-5 5 2.3 5 5 5zm0 2c-3.3 0-10 1.7-10 5v3h20v-3c0-3.3-6.7-5-10-5z',
  agenda: 'M19 4h-1V2h-2v2H8V2H6v2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V10h14v10zm0-12H5V6h14v2z',
  historia: 'M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm4 18H6V4h7v5h5v11zM8 12h8v2H8zm0 4h8v2H8z',
  consentimiento: 'M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z',
  facturacion: 'M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H4V8h16v10zM6 10h4v2H6zm6 0h6v2h-6z',
  medicamentos: 'M4.5 9.5c0-2.8 2.2-5 5-5h5c2.8 0 5 2.2 5 5v5c0 2.8-2.2 5-5 5h-5c-2.8 0-5-2.2-5-5v-5zm2.2 1.2h10.6v2.6H6.7v-2.6zm0 4h6.4v2.6H6.7v-2.6z',
  parametros: 'M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h8V7h-8v2z',
  config: 'M19.1 12.9c.1-.3.1-.6.1-.9s0-.6-.1-.9l2-1.6c.2-.1.2-.4.1-.6l-1.9-3.3c-.1-.2-.4-.3-.6-.2l-2.4 1c-.5-.4-1-.7-1.6-.9l-.4-2.5c0-.2-.2-.4-.5-.4h-3.8c-.2 0-.5.2-.5.4l-.4 2.5c-.6.2-1.1.5-1.6.9l-2.4-1c-.2-.1-.5 0-.6.2L2.6 9.9c-.1.2-.1.5.1.6l2 1.6c0 .3-.1.6-.1.9s0 .6.1.9l-2 1.6c-.2.1-.2.4-.1.6l1.9 3.3c.1.2.4.3.6.2l2.4-1c.5.4 1 .7 1.6.9l.4 2.5c0 .2.2.4.5.4h3.8c.2 0 .5-.2.5-.4l.4-2.5c.6-.2 1.1-.5 1.6-.9l2.4 1c.2.1.5 0 .6-.2l1.9-3.3c.1-.2.1-.5-.1-.6l-2-1.6zM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7z'
};

function NavItem({ to, end, icon, label, hint, active }) {
  return (
    <NavLink
      to={to}
      end={end}
      title={hint || label}
      className={({ isActive }) => {
        const on = typeof active === 'boolean' ? active : isActive;
        return `nav-item${on ? ' active' : ''}`;
      }}
    >
      {icon ? <Icon d={ICONS[icon]} /> : null}
      <span className="nav-item-text">
        <span className="nav-item-label">{label}</span>
        {hint ? <span className="nav-item-hint">{hint}</span> : null}
      </span>
    </NavLink>
  );
}

function NavCascade({ icon, label, hint, active, children }) {
  const [open, setOpen] = useState(active);
  useEffect(() => {
    if (active) setOpen(true);
  }, [active]);
  return (
    <div className="nav-cascade">
      <button
        type="button"
        className={`nav-cascade-toggle${open || active ? ' open' : ''}`}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon d={ICONS[icon]} />
        <span className="nav-item-text">
          <span className="nav-item-label">{label}</span>
          {hint ? <span className="nav-item-hint">{hint}</span> : null}
        </span>
        <span className="nav-caret" aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>
      {open ? <div className="nav-cascade-children">{children}</div> : null}
    </div>
  );
}

function Shell() {
  const { user, loading, logout, isAdmin } = useAuth();
  const location = useLocation();
  const seccionParametro = new URLSearchParams(location.search).get('seccion') || 'especialistas';
  const enParametros = location.pathname === '/parametros';
  const enAtencion = ['/pacientes', '/agenda', '/historias', '/consentimientos'].includes(location.pathname);
  const enGestion = enParametros || location.pathname === '/facturacion' || location.pathname === '/config';

  if (loading) {
    return <div className="login-screen"><div className="login-card">Cargando sesión…</div></div>;
  }
  if (!user) return <Login />;

  return (
    <div className="app-shell">
      <aside className="sidebar no-print">
        <div className="brand">
          <strong>OdontoArt</strong>
          <span>Historia clínica local</span>
        </div>
        <nav className="nav">
          <NavItem to="/" end icon="inicio" label="Inicio" hint="Resumen" />
          <NavCascade icon="pacientes" label="Atención" hint="Pacientes, agenda e historia" active={enAtencion}>
            <NavItem to="/pacientes" label="Pacientes" hint="Registro e identificación" />
            <NavItem to="/agenda" label="Agenda" hint="Citas y franjas" />
            <NavItem to="/historias" label="Historia clínica" hint="Atención y evolución" />
            <NavItem to="/consentimientos" label="Consentimientos" hint="Firma en tablet" />
          </NavCascade>
          <NavCascade icon="config" label="Gestión" hint="Parámetros, facturación y configuración" active={enGestion}>
            <NavCascade icon="parametros" label="Parámetros" hint="Catálogos de la consulta" active={enParametros}>
              <NavItem
                to="/parametros?seccion=especialistas"
                label="Especialistas"
                active={enParametros && seccionParametro === 'especialistas'}
              />
              <NavItem
                to="/parametros?seccion=especialidades"
                label="Especialidades"
                active={enParametros && seccionParametro === 'especialidades'}
              />
              <NavItem
                to="/parametros?seccion=medicamentos"
                label="Medicamentos"
                active={enParametros && seccionParametro === 'medicamentos'}
              />
            </NavCascade>
            <NavItem to="/facturacion" label="Facturación" hint="CUPS y RIPS" />
            {isAdmin && (
              <NavItem to="/config" label="Configuración" hint="IPS, tiempos y plantillas" />
            )}
          </NavCascade>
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
          <Route path="/parametros" element={<Parametros />} />
          <Route path="/medicamentos" element={<Navigate to="/parametros?seccion=medicamentos" replace />} />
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
        <Route path="/firmar-hc/:token" element={<FirmarHistoria />} />
        <Route path="/*" element={<Shell />} />
      </Routes>
    </AuthProvider>
  );
}
