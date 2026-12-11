export function formatEventDateTime(iso, timeZone = 'Asia/Kolkata') {
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
      return { formatted: iso, zoneLabel: timeZone };
    }
    const formatted = new Intl.DateTimeFormat('en-IN', {
      timeZone,
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);

    const tzPart = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'short',
    })
      .formatToParts(date)
      .find((part) => part.type === 'timeZoneName')?.value;

    return {
      formatted,
      zoneLabel: tzPart ? `${tzPart} (${timeZone})` : timeZone,
    };
  } catch {
    return { formatted: iso, zoneLabel: timeZone };
  }
}

export function formatPrice(amount) {
  return `₹${Number(amount ?? 0).toLocaleString('en-IN')}`;
}

export function hasEventStarted(iso, nowMs = Date.now()) {
  const ms = Date.parse(iso);
  return !Number.isNaN(ms) && ms <= nowMs;
}
