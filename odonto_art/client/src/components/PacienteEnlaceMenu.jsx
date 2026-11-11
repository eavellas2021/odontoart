import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';

/**
 * Nombre de paciente con submenú (hover/clic) hacia ficha e historia clínica.
 */
export default function PacienteEnlaceMenu({ pacienteId, nombre, children }) {
  const wrapRef = useRef(null);
  const menuRef = useRef(null);
  const hideTimer = useRef(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0 });

  function clearHide() {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  }

  function place() {
    const el = wrapRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const width = 220;
    const left = Math.min(Math.max(8, r.left), window.innerWidth - width - 8);
    const top = r.bottom + 6;
    setCoords({ top, left, width });
  }

  function show() {
    if (!pacienteId) return;
    clearHide();
    place();
    setOpen(true);
  }

  function hideSoon() {
    clearHide();
    hideTimer.current = setTimeout(() => setOpen(false), 180);
  }

  useEffect(() => () => clearHide(), []);

  useEffect(() => {
    if (!open) return undefined;
    function onWin() {
      place();
    }
    window.addEventListener('resize', onWin);
    window.addEventListener('scroll', onWin, true);
    return () => {
      window.removeEventListener('resize', onWin);
      window.removeEventListener('scroll', onWin, true);
    };
  }, [open]);

  if (!pacienteId) {
    return children || nombre || '—';
  }

  return (
    <span
      className="paciente-menu"
      ref={wrapRef}
      onMouseEnter={show}
      onMouseLeave={hideSoon}
      onClick={(e) => {
        e.stopPropagation();
        if (open) {
          setOpen(false);
        } else {
          show();
        }
      }}
    >
      <span className="paciente-menu-name">{children || nombre || 'Paciente'}</span>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            className="paciente-menu-flyout"
            style={{ top: coords.top, left: coords.left, width: coords.width }}
            onMouseEnter={clearHide}
            onMouseLeave={hideSoon}
            onClick={(e) => e.stopPropagation()}
            role="menu"
          >
            <div className="paciente-menu-title">{nombre || 'Paciente'}</div>
            <Link className="paciente-menu-link" to={`/pacientes?id=${pacienteId}`} role="menuitem">
              Ir a Pacientes
            </Link>
            <Link
              className="paciente-menu-link"
              to={`/historias?paciente_id=${pacienteId}`}
              role="menuitem"
            >
              Ir a Historia clínica
            </Link>
          </div>,
          document.body
        )}
    </span>
  );
}
