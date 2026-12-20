import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { MusicPlayerComponent } from './music-player.component';

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
}

describe('MusicPlayerComponent', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
    };
    TestBed.configureTestingModule({
      imports: [MusicPlayerComponent],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  async function render(pingOk: boolean) {
    const fixture = TestBed.createComponent(MusicPlayerComponent);
    fixture.detectChanges();
    const ping = http.expectOne('/api/music/ping');
    if (pingOk) ping.flush({ 'subsonic-response': { status: 'ok' } });
    else ping.flush('', { status: 503, statusText: 'Unavailable' });
    await settle();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('some quando o Navidrome nao responde', async () => {
    const el = await render(false);
    expect(el.querySelector('.player')).toBeNull();
  });

  it('fecha no X e reabre pelo botao Musica sem trocar o <audio> (a musica nao para)', async () => {
    localStorage.removeItem('homepage.music.collapsed');
    const el = await render(true);
    const audio = el.querySelector('audio');
    const player = el.querySelector('.player') as HTMLElement;
    const fab = el.querySelector('.fab') as HTMLButtonElement;
    expect(player.classList).not.toContain('closed');
    expect(fab.classList).not.toContain('shown');

    (el.querySelector('.player .close') as HTMLButtonElement).click();
    TestBed.tick();
    expect(player.classList).toContain('closed');
    expect(fab.classList).toContain('shown');
    expect(fab.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelector('audio')).toBe(audio);
    expect(localStorage.getItem('homepage.music.collapsed')).toBe('1');

    fab.click();
    TestBed.tick();
    expect(player.classList).not.toContain('closed');
    expect(fab.classList).not.toContain('shown');
    expect(el.querySelector('audio')).toBe(audio);
    localStorage.removeItem('homepage.music.collapsed');
  });

  it('mostra a barra vazia e abre a biblioteca com as playlists', async () => {
    const el = await render(true);
    expect(el.querySelector('.player .title')?.textContent).toContain('Nada tocando');

    (el.querySelector('.lib-btn') as HTMLButtonElement).click();
    http.expectOne('/api/music/getPlaylists').flush({
      'subsonic-response': { status: 'ok', playlists: { playlist: [{ id: 'p1', name: 'Rock', songCount: 3 }] } },
    });
    await settle();
    const dialog = el.querySelector('dialog.library') as HTMLDialogElement;
    expect(dialog.open).toBe(true);
    await new Promise((r) => setTimeout(r, 0));
    TestBed.tick();
    expect(dialog.querySelector('.tile .title')?.textContent).toContain('Rock');
    expect(dialog.querySelector('.tile .artist')?.textContent).toContain('3 faixas');
  });
});
