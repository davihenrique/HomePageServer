import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { fromEvent, merge, Observable, of, timer } from 'rxjs';
import { catchError, filter, switchMap } from 'rxjs/operators';

// Recursos do srv01. O nginx repassa o pedido ao systemd do host, que roda o stats.py na
// hora (repo ServicesContainers, homepage/stats.py): so ha leitura com a pagina aberta.
const STATS_URL = '/data/stats.json';
const REFRESH_MS = 15000;

export interface ServerStats {
  hostname: string;
  cpu: { percent: number; count: number; load: number[] };
  memory: { total: number; used: number };
  disks: { mount: string; total: number; used: number }[];
  temperatures: { label: string; celsius: number }[];
  uptime: number;
}

@Injectable({ providedIn: 'root' })
export class StatsService {
  constructor(private http: HttpClient) {}

  // null se o pedido falhar: o widget some, a pagina segue
  watch(): Observable<ServerStats | null> {
    const aoVoltarParaAba = fromEvent(document, 'visibilitychange').pipe(
      filter(() => document.visibilityState === 'visible')
    );
    return merge(timer(0, REFRESH_MS), aoVoltarParaAba).pipe(
      switchMap(() =>
        this.http
          .get<ServerStats>(`${STATS_URL}?t=${Date.now()}`, { headers: { 'Cache-Control': 'no-store' } })
          .pipe(catchError(() => of(null)))
      )
    );
  }
}
