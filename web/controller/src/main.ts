const status = document.querySelector<HTMLElement>('#status')!;

try {
  const response = await fetch('/api/health');
  status.textContent = response.ok ? 'Server reachable' : `Server error ${response.status}`;
} catch {
  status.textContent = 'Server unreachable';
}
