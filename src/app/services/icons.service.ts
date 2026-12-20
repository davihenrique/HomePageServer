import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

// Os icones moram na pasta homepage/imgs do ServicesContainers. O nginx lista a pasta em
// JSON (autoindex_format json): [{ "name": "gitea.svg", "type": "file", ... }].
export const ICON_BASE = '/data/icons';

@Injectable({ providedIn: 'root' })
export class IconsService {
  constructor(private http: HttpClient) {}

  // Nomes sem a extensao, em ordem. Vazio se a listagem falhar: o editor ainda permite
  // "sem icone" e mantem o icone atual do card.
  list(): Observable<string[]> {
    return this.http.get<{ name: string; type: string }[]>(`${ICON_BASE}/`).pipe(
      map((entries) =>
        (Array.isArray(entries) ? entries : [])
          .filter((e) => e.type === 'file' && e.name.endsWith('.svg'))
          .map((e) => e.name.slice(0, -4))
          .sort((a, b) => a.localeCompare(b))
      ),
      catchError(() => of([]))
    );
  }
}

export function iconUrl(icon?: string): string {
  if (!icon) return '';
  return icon.startsWith('http') ? icon : `${ICON_BASE}/${icon}.svg`;
}
