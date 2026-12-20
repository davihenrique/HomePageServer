import { MonitorStatus } from './services-doc';

export interface HealthSummary {
  up: number;
  total: number;
  // Media do uptime de 24 h dos monitores que tem o dado; null se nenhum tiver
  uptime24: number | null;
  // Monitores fora do ar (0) ou pendentes (2) e em manutencao (3), pelo nome
  problems: { name: string; status: number }[];
}

export function summarizeHealth(
  status: Record<string, MonitorStatus>,
  names: Record<string, string>
): HealthSummary {
  const entries = Object.entries(status);
  const uptimes = entries.map(([, m]) => m.uptime24).filter((u): u is number => u !== null);
  return {
    up: entries.filter(([, m]) => m.status === 1).length,
    total: entries.length,
    uptime24: uptimes.length ? uptimes.reduce((a, b) => a + b, 0) / uptimes.length : null,
    problems: entries
      .filter(([, m]) => m.status !== 1)
      .map(([id, m]) => ({ name: names[id] ?? `Monitor ${id}`, status: m.status }))
      // Fora do ar primeiro, depois pendente e manutencao
      .sort((a, b) => a.status - b.status || a.name.localeCompare(b.name)),
  };
}

// Nivel de uma barra de uso: ate 70% ok, ate 85% atencao, acima disso critico
export function usageLevel(percent: number): 'ok' | 'warn' | 'crit' {
  if (percent >= 85) return 'crit';
  if (percent >= 70) return 'warn';
  return 'ok';
}

export function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  const digits = value >= 100 || unit === 0 ? 0 : 1;
  return `${value.toFixed(digits).replace('.', ',')} ${units[unit]}`;
}

export function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days) return `${days} d ${hours} h`;
  if (hours) return `${hours} h ${minutes} min`;
  return `${minutes} min`;
}
