import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { normalize, ServicesDoc, UserDoc } from '../model/services-doc';

// services.json: o padrao, versionado no repo ServicesContainers (homepage/services.json).
// services-user.json: a copia editada pela pagina, gravada pelo nginx (WebDAV). Se existir,
// e ela que vale; Restaurar padrao a apaga.
export const DEFAULT_URL = '/data/services.json';
export const USER_URL = '/data/services-user.json';

export type LoadWarning = 'base-changed' | 'user-invalid' | null;

export interface LoadResult {
  doc: ServicesDoc;
  source: 'user' | 'default';
  warning: LoadWarning;
  hasUserFile: boolean;
}

const NO_CACHE = { 'Cache-Control': 'no-store' };

export async function sha256(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

@Injectable({ providedIn: 'root' })
export class ServicesStore {
  constructor(private http: HttpClient) {}

  async load(): Promise<LoadResult> {
    const [defaultText, userText] = await Promise.all([
      this.getText(DEFAULT_URL),
      this.getText(USER_URL),
    ]);
    if (defaultText === null) throw new Error('services.json nao encontrado');
    const defaultDoc = normalize(JSON.parse(defaultText));

    if (userText === null) {
      return { doc: defaultDoc, source: 'default', warning: null, hasUserFile: false };
    }

    let userDoc: ServicesDoc;
    let baseHash: unknown;
    try {
      const raw = JSON.parse(userText);
      baseHash = raw?.baseHash;
      userDoc = normalize(raw);
    } catch {
      // Arquivo do usuario quebrado: a pagina segue com o padrao e oferece restaurar
      return { doc: defaultDoc, source: 'default', warning: 'user-invalid', hasUserFile: true };
    }

    const changed = baseHash !== (await sha256(defaultText));
    return {
      doc: userDoc,
      source: 'user',
      warning: changed ? 'base-changed' : null,
      hasUserFile: true,
    };
  }

  // Salvar conta como "vi a versao atual do padrao": o hash e sempre recalculado agora.
  async save(doc: ServicesDoc): Promise<void> {
    const defaultText = await this.getText(DEFAULT_URL);
    if (defaultText === null) throw new Error('services.json nao encontrado');
    const userDoc: UserDoc = {
      version: 2,
      title: doc.title,
      baseHash: await sha256(defaultText),
      sections: doc.sections,
    };
    await firstValueFrom(
      this.http.put(USER_URL, JSON.stringify(userDoc, null, 2) + '\n', {
        headers: { 'Content-Type': 'application/json' },
        responseType: 'text',
      })
    );
  }

  async restore(): Promise<void> {
    try {
      await firstValueFrom(this.http.delete(USER_URL, { responseType: 'text' }));
    } catch (error) {
      // Ja nao existir e o resultado pedido
      if (!(error instanceof HttpErrorResponse && error.status === 404)) throw error;
    }
  }

  // Texto do arquivo, ou null se nao existir. Enquanto o nginx antigo estiver no ar, o
  // services-user.json cai no fallback do Angular e volta o index.html com 200: uma
  // resposta que nao comeca como JSON tambem conta como ausente.
  private async getText(url: string): Promise<string | null> {
    try {
      const text = await firstValueFrom(
        this.http.get(`${url}?t=${Date.now()}`, { headers: NO_CACHE, responseType: 'text' })
      );
      return /^\s*[{[]/.test(text) ? text : null;
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return null;
      throw error;
    }
  }
}
