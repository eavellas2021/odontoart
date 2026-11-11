import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api, getToken, setToken } from '../api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  async function loadMe() {
    if (!getToken()) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await Promise.race([
        api.get('/auth/me'),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('timeout')), 4000)
        )
      ]);
      setUser(me);
    } catch {
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadMe();
    const onLogout = () => {
      setUser(null);
      setToken(null);
    };
    window.addEventListener('odontoart:logout', onLogout);
    return () => window.removeEventListener('odontoart:logout', onLogout);
  }, []);

  async function login(usuario, password) {
    const res = await api.post('/auth/login', { usuario, password });
    setToken(res.token);
    setUser(res.user);
    return res.user;
  }

  function logout() {
    setToken(null);
    setUser(null);
  }

  const value = useMemo(
    () => ({
      user,
      loading,
      login,
      logout,
      isAdmin: user?.rol === 'admin',
      isOdontologo: user?.rol === 'odontologo' || user?.rol === 'admin'
    }),
    [user, loading]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth fuera de AuthProvider');
  return ctx;
}
