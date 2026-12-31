// Pass something small to the next page this tab loads. Browsers can refuse to store it, so
// nothing may depend on it arriving.
export function keep(name: string, value: unknown) {
  try {
    sessionStorage.setItem(name, JSON.stringify(value));
  } catch (error) {
    console.warn(error);
  }
}

export function kept(name: string): unknown {
  try {
    return JSON.parse(sessionStorage.getItem(name) ?? 'null');
  } catch {
    return null;
  }
}

// Only for this page, and not for any after it.
export function take(name: string) {
  const value = kept(name);
  if (value !== null) sessionStorage.removeItem(name);
  return value;
}
