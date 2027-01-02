// A starry night, a bright afternoon, then sunset, in minutes past midnight.
const hours = [21.5 * 60, 17 * 60 + 40, 20 * 60];

function remembered() {
  try {
    return Number(localStorage.getItem('derby hour'));
  } catch {
    return 0;
  }
}

// Each round of the derby has the next of these, starting with night. The first round of a visit
// carries on from the last visit, if the browser remembers it.
export function nextHour(last = remembered()) {
  const hour = hours[(hours.indexOf(last) + 1) % hours.length];
  try {
    localStorage.setItem('derby hour', String(hour));
  } catch {
    // The next visit starts at night again.
  }
  return hour;
}
