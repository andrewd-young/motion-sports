// A starry night, a bright afternoon, then sunset, in minutes past midnight.
const hours = [21.5 * 60, 17 * 60 + 40, 20 * 60];

// The derby opens at the next of these each time, starting with night. A browser that
// refuses to remember always gets night.
export function nextHour() {
  try {
    const last = Number(localStorage.getItem('derby hour')),
      hour = hours[(hours.indexOf(last) + 1) % hours.length];
    localStorage.setItem('derby hour', String(hour));
    return hour;
  } catch {
    return hours[0];
  }
}
