import os from 'os';

/** IPv4 de la máquina (cable LAN) alcanzables desde Wi‑Fi del consultorio. */
export function lanHttpBases(port) {
  const urls = [];
  const nets = os.networkInterfaces();
  for (const addrs of Object.values(nets)) {
    for (const a of addrs || []) {
      const family = a.family === 4 || a.family === 'IPv4';
      if (!family || a.internal) continue;
      if (String(a.address).startsWith('169.254.')) continue;
      urls.push(`http://${a.address}:${port}`);
    }
  }
  return [...new Set(urls)];
}
