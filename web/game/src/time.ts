// The time of day the page's address asks for, as in `?time=19:30`, in minutes past midnight.
// Kept from dawn until the last that suits the venue.
export function askedTime(last = 20.5 * 60) {
  const asked = /^(\d{1,2}):(\d\d)$/.exec(new URLSearchParams(location.search).get('time') ?? '');
  if (!asked) return undefined;
  return Math.min(last, Math.max(5.5 * 60, Number(asked[1]) * 60 + Number(asked[2])));
}
