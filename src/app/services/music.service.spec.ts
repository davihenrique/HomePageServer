import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { formatTime, MusicService } from './music.service';

const ok = (body: object) => ({ 'subsonic-response': { status: 'ok', ...body } });

describe('MusicService', () => {
  let service: MusicService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(MusicService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('available: true com ping ok, false com erro do proxy ou do Navidrome', async () => {
    let p = service.available();
    http.expectOne('/api/music/ping').flush(ok({}));
    expect(await p).toBe(true);

    p = service.available();
    http.expectOne('/api/music/ping').flush('', { status: 503, statusText: 'Unavailable' });
    expect(await p).toBe(false);

    p = service.available();
    http
      .expectOne('/api/music/ping')
      .flush({ 'subsonic-response': { status: 'failed', error: { code: 40, message: 'Wrong' } } });
    expect(await p).toBe(false);
  });

  it('lista playlists e as faixas de uma playlist', async () => {
    const lista = service.playlists();
    http.expectOne('/api/music/getPlaylists').flush(
      ok({ playlists: { playlist: [{ id: 'p1', name: 'Rock', songCount: 2, coverArt: 'pl-p1' }] } })
    );
    expect(await lista).toEqual([{ id: 'p1', name: 'Rock', songCount: 2, coverArt: 'pl-p1' }]);

    const faixas = service.playlist('p1');
    const req = http.expectOne((r) => r.url === '/api/music/getPlaylist');
    expect(req.request.params.get('id')).toBe('p1');
    req.flush(ok({ playlist: { entry: [{ id: 's1', title: 'Uma', artist: 'A', album: 'X', duration: 61 }] } }));
    expect(await faixas).toEqual([
      { id: 's1', title: 'Uma', artist: 'A', album: 'X', duration: 61, coverArt: undefined },
    ]);
  });

  it('busca albuns e musicas, e lista vazia quando nao acha nada', async () => {
    const busca = service.search('beat');
    const req = http.expectOne((r) => r.url === '/api/music/search3');
    expect(req.request.params.get('query')).toBe('beat');
    req.flush(ok({ searchResult3: {} }));
    expect(await busca).toEqual({ albums: [], songs: [] });
  });

  it('monta as URLs de audio e capa codificando o id', () => {
    expect(service.streamUrl('a b&c')).toBe('/api/music/stream?id=a%20b%26c');
    expect(service.coverUrl('al-1', 96)).toBe('/api/music/getCoverArt?id=al-1&size=96');
    expect(service.coverUrl(undefined, 96)).toBeNull();
  });

  it('formatTime', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(245.9)).toBe('4:05');
    expect(formatTime(NaN)).toBe('0:00');
  });
});
