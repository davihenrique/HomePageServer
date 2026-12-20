import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { fromEvent, merge, Observable, of, timer } from 'rxjs';
import { catchError, filter, map, switchMap } from 'rxjs/operators';
import { MonitorStatus } from '../model/services-doc';

// O nginx encaminha /api/uptime/ para a status page do Uptime Kuma; sem esse
// proxy a chamada seria cross-origin e o navegador a bloquearia.
const HEARTBEAT_URL = '/api/uptime/heartbeat/home';
// Configuracao da status page: traz a lista de monitores (id e nome) para o editor.
const PAGE_URL = '/api/uptime/home';
const REFRESH_MS = 30000;

@Injectable({ providedIn: 'root' })
export class StatusService {
  constructor(private http: HttpClient) {}

  watch(): Observable<Record<string, MonitorStatus>> {
    // Voltar para a aba deve mostrar o estado atual na hora, sem esperar o
    // proximo ciclo do timer.
    const aoVoltarParaAba = fromEvent(document, 'visibilitychange').pipe(
      filter(() => document.visibilityState === 'visible')
    );

    return merge(timer(0, REFRESH_MS), aoVoltarParaAba).pipe(
      switchMap(() => this.buscar()),
      map((body) => this.parse(body))
    );
  }

  private buscar(): Observable<any> {
    // O parametro muda a cada chamada para que nenhum cache do navegador
    // devolva um estado antigo.
    return (
      this.http
        .get<any>(`${HEARTBEAT_URL}?t=${Date.now()}`, {
          headers: { 'Cache-Control': 'no-store' },
        })
        // O Kuma fora do ar nao pode derrubar a pagina: os cards apenas ficam
        // sem indicador.
        .pipe(catchError(() => of(null)))
    );
  }

  private parse(body: any): Record<string, MonitorStatus> {
    const porMonitor: Record<string, MonitorStatus> = {};
    if (!body) return porMonitor;

    const batimentos = body.heartbeatList || {};
    const uptimes = body.uptimeList || {};

    for (const id of Object.keys(batimentos)) {
      const lista = batimentos[id] || [];
      const ultimo = lista[lista.length - 1];
      if (!ultimo) continue;
      const uptime = uptimes[`${id}_24`];
      porMonitor[id] = {
        status: ultimo.status,
        uptime24: typeof uptime === 'number' ? uptime : null,
      };
    }
    return porMonitor;
  }

  // Monitores da status page "home", para escolher no editor. null se o Kuma estiver fora:
  // o editor troca a lista por um campo de texto.
  monitors(): Observable<{ id: string; name: string }[] | null> {
    return this.http.get<any>(`${PAGE_URL}?t=${Date.now()}`, { headers: { 'Cache-Control': 'no-store' } }).pipe(
      map((body) =>
        (body?.publicGroupList || [])
          .flatMap((group: any) => group.monitorList || [])
          .map((m: any) => ({ id: String(m.id), name: String(m.name) }))
          .sort((a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name))
      ),
      catchError(() => of(null))
    );
  }
}
