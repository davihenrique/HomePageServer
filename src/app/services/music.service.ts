import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

// Player de musica: API Subsonic do Navidrome, pelo proxy /api/music/ do nginx (repo
// ServicesContainers, homepage/nginx.conf). O nginx acrescenta o login: a pagina nunca ve
// usuario nem senha, e so os metodos de leitura usados aqui passam.
const API = '/api/music';

export interface Song {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  coverArt?: string;
}

export interface Playlist {
  id: string;
  name: string;
  songCount: number;
  coverArt?: string;
}

export interface Album {
  id: string;
  name: string;
  artist: string;
  songCount: number;
  year?: number;
  coverArt?: string;
}

export interface SearchResult {
  albums: Album[];
  songs: Song[];
}

// Uma pagina de albuns por vez (lista em ordem alfabetica, com "Carregar mais")
export const ALBUM_PAGE = 60;

@Injectable({ providedIn: 'root' })
export class MusicService {
  private readonly http = inject(HttpClient);

  // false se o proxy nao tem login (503), o Navidrome caiu ou recusou o usuario
  async available(): Promise<boolean> {
    try {
      await this.call('ping');
      return true;
    } catch {
      return false;
    }
  }

  async playlists(): Promise<Playlist[]> {
    const r = await this.call('getPlaylists');
    return (r.playlists?.playlist ?? []).map(toPlaylist);
  }

  async playlist(id: string): Promise<Song[]> {
    const r = await this.call('getPlaylist', { id });
    return (r.playlist?.entry ?? []).map(toSong);
  }

  async albums(offset = 0): Promise<Album[]> {
    const r = await this.call('getAlbumList2', {
      type: 'alphabeticalByName',
      size: String(ALBUM_PAGE),
      offset: String(offset),
    });
    return (r.albumList2?.album ?? []).map(toAlbum);
  }

  async album(id: string): Promise<Song[]> {
    const r = await this.call('getAlbum', { id });
    return (r.album?.song ?? []).map(toSong);
  }

  async search(query: string): Promise<SearchResult> {
    const r = await this.call('search3', {
      query,
      artistCount: '0',
      albumCount: '20',
      songCount: '40',
    });
    return {
      albums: (r.searchResult3?.album ?? []).map(toAlbum),
      songs: (r.searchResult3?.song ?? []).map(toSong),
    };
  }

  coverUrl(coverArt: string | undefined, size: number): string | null {
    return coverArt ? `${API}/getCoverArt?${new HttpParams({ fromObject: { id: coverArt, size } })}` : null;
  }

  streamUrl(id: string): string {
    return `${API}/stream?${new HttpParams({ fromObject: { id } })}`;
  }

  // "Tocando agora" (submission=false) e reproducao concluida (true): alimenta o historico
  // e as contagens do Navidrome. Falha aqui nao interessa ao player.
  scrobble(id: string, submission: boolean): void {
    this.call('scrobble', { id, submission: String(submission) }).catch(() => undefined);
  }

  private async call(method: string, params: Record<string, string> = {}): Promise<any> {
    const body = await firstValueFrom(this.http.get<any>(`${API}/${method}`, { params }));
    const response = body?.['subsonic-response'];
    if (response?.status !== 'ok') {
      throw new Error(response?.error?.message ?? 'Resposta inválida do Navidrome');
    }
    return response;
  }
}

function toSong(s: any): Song {
  return {
    id: String(s.id),
    title: s.title ?? 'Sem título',
    artist: s.artist ?? '',
    album: s.album ?? '',
    duration: Number(s.duration) || 0,
    coverArt: s.coverArt,
  };
}

function toPlaylist(p: any): Playlist {
  return { id: String(p.id), name: p.name ?? '', songCount: Number(p.songCount) || 0, coverArt: p.coverArt };
}

function toAlbum(a: any): Album {
  return {
    id: String(a.id),
    name: a.name ?? a.title ?? '',
    artist: a.artist ?? '',
    songCount: Number(a.songCount) || 0,
    year: a.year,
    coverArt: a.coverArt,
  };
}

// 245 -> "4:05"
export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
