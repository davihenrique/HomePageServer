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
