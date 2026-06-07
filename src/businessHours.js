const DAY = {
  Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3,
  Thursday: 4, Friday: 5, Saturday: 6,
};

function partsInTz(now, tz) {
  const weekday = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long' }).format(now);
  const hourStr = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hour12: false }).format(now);
  return { day: DAY[weekday], hour: parseInt(hourStr, 10) % 24 };
}

export function isWithinBusinessHours(now, cfg) {
  const { day, hour } = partsInTz(now, cfg.timezone);
  if (!cfg.workdays.includes(day)) return false;
  return hour >= cfg.startHour && hour < cfg.endHour;
}
