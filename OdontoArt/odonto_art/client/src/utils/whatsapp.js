/** Normaliza celular CO a formato internacional sin + (ej. 573001234567) */
export function normalizePhoneCO(raw) {
  if (!raw) return null;
  let d = String(raw).replace(/\D/g, '');
  if (d.startsWith('57') && d.length >= 12) return d;
  if (d.startsWith('3') && d.length === 10) return `57${d}`;
  if (d.length >= 10) return d;
  return null;
}

export function buildCitaReminderMessage({
  pacienteNombre,
  fecha,
  hora,
  horaFin,
  especialistaNombre,
  motivo,
  prestadorNombre = 'IPS OdontoArt'
}) {
  return (
    `Hola ${pacienteNombre || ''}, le recordamos su cita odontológica en *${prestadorNombre}*.\n\n` +
    `📅 Fecha: ${fecha}\n` +
    `🕐 Hora: ${hora}${horaFin ? ` – ${horaFin}` : ''}\n` +
    `👨‍⚕️ Especialista: ${especialistaNombre || '—'}\n` +
    `📝 Motivo: ${motivo || 'Consulta'}\n\n` +
    `Por favor confirme su asistencia. ¡Gracias!`
  );
}

/** Abre WhatsApp Web/App con el mensaje de recordatorio */
export function openWhatsAppReminder(telefono, message) {
  const phone = normalizePhoneCO(telefono);
  if (!phone) {
    throw new Error('El paciente no tiene un teléfono móvil válido');
  }
  const url = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
  return url;
}
