import { Component, computed, input } from '@angular/core';
import { MonitorStatus } from '../model/services-doc';
import { formatBytes, formatUptime, summarizeHealth, usageLevel } from '../model/summary';
import { ServerStats } from '../services/stats.service';

interface Bar {
  label: string;
  percent: number;
  detail: string;
  level: 'ok' | 'warn' | 'crit';
}

// Os dois widgets do topo: saude dos servicos (Uptime Kuma) e recursos do srv01 (stats.py)
@Component({
  selector: 'app-widgets',
  standalone: true,
  templateUrl: './widgets.component.html',
  styleUrls: ['./widgets.component.css'],
})
export class WidgetsComponent {
  readonly status = input.required<Record<string, MonitorStatus>>();
  readonly names = input.required<Record<string, string>>();
  readonly stats = input.required<ServerStats | null>();

  protected readonly health = computed(() => summarizeHealth(this.status(), this.names()));

  protected readonly bars = computed<Bar[]>(() => {
    const stats = this.stats();
    if (!stats) return [];
    const bar = (label: string, percent: number, detail: string): Bar => ({
      label,
      percent: Math.min(100, Math.max(0, Math.round(percent))),
      detail,
      level: usageLevel(percent),
    });
    return [
      bar('CPU', stats.cpu.percent, `${stats.cpu.count} núcleos`),
      bar(
        'RAM',
        (100 * stats.memory.used) / stats.memory.total,
        `${formatBytes(stats.memory.used)} de ${formatBytes(stats.memory.total)}`
      ),
      ...stats.disks.map((d) =>
        bar(
          d.mount === '/' ? 'Disco /' : `Disco ${d.mount}`,
          (100 * d.used) / d.total,
          `${formatBytes(d.used)} de ${formatBytes(d.total)}`
        )
      ),
    ];
  });

  protected readonly formatUptime = formatUptime;

  protected percent(value: number | null): string {
    return value === null ? '—' : `${(value * 100).toFixed(1).replace('.', ',')}%`;
  }

  protected problemLabel(status: number): string {
    return ['fora do ar', '', 'pendente', 'em manutenção'][status] ?? 'desconhecido';
  }

  protected load(stats: ServerStats): string {
    return stats.cpu.load.map((v) => v.toFixed(2).replace('.', ',')).join(' · ');
  }
}
