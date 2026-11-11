export function normalizeCie10(codigo) {
  return String(codigo || '')
    .trim()
    .toUpperCase()
    .replace(/[\s.,]/g, '');
}

export function findCie10(catalogo, codigo) {
  const n = normalizeCie10(codigo);
  if (!n) return null;
  const compact = n.replace(/\./g, '');
  return (
    (catalogo || []).find((c) => {
      const cn = normalizeCie10(c.codigo);
      return cn === n || cn.replace(/\./g, '') === compact;
    }) || null
  );
}
