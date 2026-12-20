import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { LinksData } from '../interfaces/link.interfaces';

@Injectable({ providedIn: 'root' })
export class LinksService {
  // services.json vem do repo ServicesContainers (homepage/services.json, montado no container);
  // em desenvolvimento, de public/data/services.json.
  private readonly linksUrl = '/data/services.json';

  constructor(private http: HttpClient) {}

  getLinks(): Observable<LinksData> {
    return this.http.get<LinksData>(this.linksUrl, { headers: { 'Cache-Control': 'no-store' } });
  }
}
