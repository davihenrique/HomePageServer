import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

// Scripts do srv01 (botao Rodar Script). O nginx repassa /api/scripts/ ao systemd do host,
// que roda o scripts-runner.py (repo ServicesContainers, homepage/scripts-runner.py).
const SCRIPTS_URL = '/api/scripts/';
// Ultima linha da saida, posta pelo runner: o codigo de saida do script
const EXIT_RE = /\n?\[\[homepage-exit:(-?\d+)\]\]\n?$/;

export interface ScriptInfo {
  name: string;
  description: string;
}

@Injectable({ providedIn: 'root' })
export class ScriptsService {
  constructor(private http: HttpClient) {}

  list(): Promise<ScriptInfo[]> {
    return firstValueFrom(
      this.http.get<ScriptInfo[]>(`${SCRIPTS_URL}?t=${Date.now()}`, {
        headers: { 'Cache-Control': 'no-store' },
      })
    );
  }

  // Roda o script e entrega a saida aos poucos (fetch, nao HttpClient: precisa do stream).
  // Resolve com o codigo de saida; rejeita com a mensagem de erro do runner.
  async run(name: string, args: string, onOutput: (text: string) => void): Promise<number> {
    const response = await fetch(`${SCRIPTS_URL}run/${encodeURIComponent(name)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ args }),
      cache: 'no-store',
    });
    if (!response.ok || !response.body) {
      let message = `HTTP ${response.status}`;
      try {
        message = (await response.json()).error ?? message;
      } catch {
        // resposta sem JSON (ex.: o nginx sem o runner): fica o codigo HTTP
      }
      throw new Error(message);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let text = '';
    // O marcador pode chegar partido entre pedacos: a saida mostrada segura o final ate o
    // tamanho maximo do marcador, e so o fim do stream decide.
    const HOLD = 40;
    let shown = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
      const safe = Math.max(shown, text.length - HOLD);
      if (safe > shown) {
        onOutput(text.slice(shown, safe));
        shown = safe;
      }
    }
    text += decoder.decode();
    const match = EXIT_RE.exec(text);
    const end = match ? match.index : text.length;
    if (end > shown) onOutput(text.slice(shown, end));
    if (!match) throw new Error('A conexão caiu antes do fim. O script pode ainda estar rodando.');
    return Number(match[1]);
  }
}
