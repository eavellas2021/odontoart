import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { findCie10, normalizeCie10 } from '../data/cie10';

/** Campo CIE-10 con filtro por código o nombre. Al elegir, muestra el código y el detalle. */
export default function Cie10Field({
  value,
  onChange,
  catalogo = [],
  disabled = false,
  label = 'CIE-10',
  className = 'field'
}) {
  const wrapRef = useRef(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [remote, setRemote] = useState([]);
  const [remotoSeleccionado, setRemotoSeleccionado] = useState(null);
  const matchLocal = findCie10(catalogo, value);
  const match = matchLocal || remotoSeleccionado;
  const typed = String(value || '').trim();
  const seleccionado = match ? `${match.codigo} — ${match.nombre}` : typed;

  const filteredLocal = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/\./g, '');
    const list = catalogo || [];
    if (!q) return list.slice(0, 40);
    return list
      .filter((c) => {
        const codigo = String(c.codigo || '').toLowerCase().replace(/\./g, '');
        const nombre = String(c.nombre || '').toLowerCase();
        return codigo.includes(q) || nombre.includes(q);
      })
      .slice(0, 40);
  }, [catalogo, query]);
  const tieneCatalogo = (catalogo || []).length > 0;
  const filtered = tieneCatalogo ? filteredLocal : remote;

  useEffect(() => {
    const code = String(value || '').trim();
    if (!code || matchLocal) {
      setRemotoSeleccionado(matchLocal || null);
      return undefined;
    }
    let cancel = false;
    api
      .get(`/cie10?codigo=${encodeURIComponent(code)}`)
      .then((rows) => {
        if (!cancel) setRemotoSeleccionado(rows[0] || null);
      })
      .catch(() => {
        if (!cancel) setRemotoSeleccionado(null);
      });
    return () => {
      cancel = true;
    };
  }, [value, matchLocal]);

  useEffect(() => {
    if (!open || tieneCatalogo) return undefined;
    const handle = setTimeout(() => {
      const q = query.trim();
      api
        .get(`/cie10?q=${encodeURIComponent(q)}&limit=40`)
        .then((rows) => setRemote(Array.isArray(rows) ? rows : []))
        .catch(() => setRemote([]));
    }, 180);
    return () => clearTimeout(handle);
  }, [open, query, tieneCatalogo]);

  useEffect(() => {
    function onDoc(e) {
      if (!wrapRef.current?.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  function elegir(item) {
    onChange(item.codigo, item);
    setQuery('');
    setOpen(false);
  }

  return (
    <div className={`cie10-wrap ${className}`} ref={wrapRef}>
      <label>{label}</label>
      <div className="cie10-control">
        <input
          value={open ? query : seleccionado}
          disabled={disabled}
          autoComplete="off"
          placeholder="Filtrar por código o diagnóstico"
          onFocus={() => {
            if (disabled) return;
            setQuery('');
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
          }}
          onChange={(e) => {
            const text = e.target.value;
            setQuery(text);
            setOpen(true);
            if (!text.trim()) {
              onChange('', null);
              return;
            }
            const found = findCie10(catalogo, text);
            if (found && normalizeCie10(text) === normalizeCie10(found.codigo)) {
              onChange(found.codigo, found);
            }
          }}
        />
        {open && !disabled && (
          <div className="cie10-menu" role="listbox">
            {filtered.length === 0 && <div className="cie10-empty">Sin coincidencias</div>}
            {filtered.map((c) => (
              <button
                type="button"
                key={c.codigo}
                className="cie10-option"
                onMouseDown={(e) => {
                  e.preventDefault();
                  elegir(c);
                }}
              >
                <code>{c.codigo}</code>
                <span>{c.nombre}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {match && (
        <div className="cie10-selected">
          <code>{match.codigo}</code>
          <span>{match.nombre}</span>
        </div>
      )}
      {typed && !match && !open && (
        <p className="cie10-desc cie10-miss">Código no encontrado en el catálogo CIE-10</p>
      )}
    </div>
  );
}
