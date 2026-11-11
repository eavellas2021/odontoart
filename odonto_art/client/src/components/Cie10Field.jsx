import { useEffect, useMemo, useRef, useState } from 'react';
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
  const match = findCie10(catalogo, value);
  const typed = String(value || '').trim();
  const seleccionado = match ? `${match.codigo} — ${match.nombre}` : typed;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/\./g, '');
    const list = catalogo || [];
    if (!q) return list.slice(0, 50);
    return list
      .filter((c) => {
        const codigo = String(c.codigo || '').toLowerCase().replace(/\./g, '');
        const nombre = String(c.nombre || '').toLowerCase();
        return codigo.includes(q) || nombre.includes(q);
      })
      .slice(0, 50);
  }, [catalogo, query]);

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
