import { Children, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

function optionLabel(child) {
  const c = child.props.children;
  if (Array.isArray(c)) return c.map((x) => (typeof x === 'string' ? x : '')).join('');
  if (c == null) return String(child.props.value ?? '');
  return String(c);
}

/**
 * Lista desplegable en DOM (no usa &lt;select&gt; nativo).
 * En WebView2 de Windows el combo nativo no se ve; este sí.
 */
export default function ComboBox({
  value,
  onChange,
  children,
  required = false,
  disabled = false,
  className = '',
  name,
  defaultValue,
  searchable
}) {
  const wrapRef = useRef(null);
  const menuRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 0 });
  const isControlled = value !== undefined;
  const [inner, setInner] = useState(defaultValue ?? '');
  const current = isControlled ? String(value ?? '') : String(inner ?? '');

  const options = useMemo(
    () =>
      Children.toArray(children)
        .filter((c) => c?.type === 'option')
        .map((c) => ({
          value: String(c.props.value ?? ''),
          label: optionLabel(c).trim()
        })),
    [children]
  );

  const selected = options.find((o) => o.value === current);
  const enableSearch = searchable ?? options.length > 8;
  const filtered = !query.trim()
    ? options
    : options.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()));

  function emit(next) {
    if (!isControlled) setInner(next);
    onChange?.({ target: { value: next, name } });
  }

  function updateCoords() {
    const el = wrapRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - r.bottom;
    const maxH = Math.min(280, Math.max(120, spaceBelow - 8));
    setCoords({
      top: r.bottom + 4,
      left: r.left,
      width: Math.max(r.width, 180),
      maxHeight: maxH
    });
  }

  useLayoutEffect(() => {
    if (!open) return undefined;
    updateCoords();
    const onWin = () => updateCoords();
    window.addEventListener('resize', onWin);
    window.addEventListener('scroll', onWin, true);
    return () => {
      window.removeEventListener('resize', onWin);
      window.removeEventListener('scroll', onWin, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    function onDoc(e) {
      if (wrapRef.current?.contains(e.target)) return;
      if (menuRef.current?.contains(e.target)) return;
      setOpen(false);
      setQuery('');
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  return (
    <div className={`combo ${className}`} ref={wrapRef}>
      <button
        type="button"
        className="combo-trigger"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          if (disabled) return;
          setOpen((v) => !v);
          setQuery('');
        }}
      >
        <span className={selected?.value ? '' : 'combo-placeholder'}>
          {selected?.label || 'Seleccione…'}
        </span>
        <span className="combo-caret" aria-hidden>
          ▾
        </span>
      </button>
      {required && (
        <input
          tabIndex={-1}
          required
          value={current}
          onChange={() => {}}
          className="combo-required"
          aria-hidden
        />
      )}
      {open &&
        createPortal(
          <div
            ref={menuRef}
            className="combo-menu"
            style={{
              top: coords.top,
              left: coords.left,
              width: coords.width,
              maxHeight: coords.maxHeight
            }}
            role="listbox"
          >
            {enableSearch && (
              <input
                className="combo-search"
                autoFocus
                placeholder="Buscar…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onClick={(e) => e.stopPropagation()}
              />
            )}
            <div className="combo-options">
              {filtered.map((o) => (
                <button
                  type="button"
                  key={`${o.value}::${o.label}`}
                  className={`combo-option ${o.value === current ? 'active' : ''}`}
                  onClick={() => {
                    emit(o.value);
                    setOpen(false);
                    setQuery('');
                  }}
                >
                  {o.label || '—'}
                </button>
              ))}
              {!filtered.length && <div className="combo-empty">Sin coincidencias</div>}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
