import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { HomeComponent } from './home.component';

const DEFAULT_TEXT = JSON.stringify({
  version: 2,
  title: 'srv01',
  sections: [
    {
      id: 'podmans',
      title: 'Podmans',
      items: [
        { id: 'a', title: 'Alfa', port: '80' },
        { id: 'b', title: 'Beta', url: 'https://b.example' },
      ],
    },
    { id: 'vazia', title: 'Vazia', items: [] },
  ],
});

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
}

describe('HomeComponent', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    // jsdom nao implementa <dialog>
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
    };
    TestBed.configureTestingModule({
      imports: [HomeComponent],
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  async function render() {
    const fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
    await settle();
    http.match((r) => r.url.startsWith('/api/uptime/heartbeat')).forEach((r) => r.flush({}));
    http.expectOne((r) => r.url.startsWith('/data/services.json')).flush(DEFAULT_TEXT);
    http
      .expectOne((r) => r.url.startsWith('/data/services-user.json'))
      .flush('', { status: 404, statusText: 'Not Found' });
    await settle();
    await fixture.whenStable();
    return fixture;
  }

  const text = (el: HTMLElement) => el.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  it('mostra o titulo e as secoes com cards, escondendo a vazia', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(text(el.querySelector('h1')!)).toBe('srv01');
    expect(Array.from(el.querySelectorAll('h2.section-title')).map((h) => text(h as HTMLElement))).toEqual([
      'Podmans',
    ]);
    const links = Array.from(el.querySelectorAll('a.card-body')) as HTMLAnchorElement[];
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      `http://${window.location.hostname}:80`,
      'https://b.example',
    ]);
  });

  it('mostra os atalhos do topo na ordem e abre/fecha o menu lateral', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    const host = window.location.hostname;

    const acoes = el.querySelector('#menu-acoes') as HTMLElement;
    const botoes = Array.from(acoes.querySelectorAll(':scope > .btn')) as HTMLElement[];
    expect(botoes.map((b) => text(b))).toEqual([
      'Tailscale',
      'Uptime Kuma',
      'Cockpit',
      'Rodar Script',
      'Editar',
    ]);
    expect(botoes[0].getAttribute('href')).toBe('https://console.tailscale.com/admin/machines');
    expect(botoes[1].getAttribute('href')).toBe(`https://${host}:20910`);
    expect(botoes[2].getAttribute('href')).toBe(`https://${host}:20930`);

    const toggle = el.querySelector('.menu-toggle') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    await fixture.whenStable();
    expect(acoes.classList).toContain('open');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    // Esc fecha; clicar fora (no fundo) tambem
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(acoes.classList).not.toContain('open');

    toggle.click();
    await fixture.whenStable();
    (el.querySelector('.menu-backdrop') as HTMLElement).click();
    await fixture.whenStable();
    expect(acoes.classList).not.toContain('open');
    expect(el.querySelector('.menu-backdrop')).toBeNull();
  });

  it('no modo edicao: move um card, salva com PUT e sai do modo edicao', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    const button = (label: string) =>
      Array.from(el.querySelectorAll('button')).find((b) => text(b) === label) as HTMLButtonElement;

    button('Editar').click();
    await fixture.whenStable();
    http.match((r) => r.url.startsWith('/data/icons/')).forEach((r) => r.flush([]));
    http.match((r) => r.url.startsWith('/api/uptime/home')).forEach((r) => r.flush({ publicGroupList: [] }));
    await fixture.whenStable();

    // Secao vazia aparece no modo edicao; Salvar fica desabilitado sem mudanca
    expect(el.querySelectorAll('section.edit').length).toBe(2);
    expect(button('Salvar').disabled).toBe(true);

    // "Mover para frente" do primeiro card: Alfa passa para depois de Beta
    (el.querySelector('[aria-label="Mover Alfa para frente"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(button('Salvar').disabled).toBe(false);

    button('Salvar').click();
    await settle();
    http.expectOne((r) => r.url.startsWith('/data/services.json')).flush(DEFAULT_TEXT);
    let put;
    for (let i = 0; i < 20 && !put; i++) {
      await new Promise((r) => setTimeout(r, 5));
      put = http.match((r) => r.method === 'PUT')[0];
    }
    const saved = JSON.parse(put!.request.body);
    expect(saved.sections[0].items.map((i: any) => i.id)).toEqual(['b', 'a']);
    put!.flush('', { status: 201, statusText: 'Created' });
    await settle();
    await fixture.whenStable();

    expect(el.querySelector('section.edit')).toBeNull();
    expect(button('Restaurar padrão')).toBeUndefined();
    expect(text(el.querySelector('.toast')!)).toBe('Alterações salvas.');
  });

  it('erro ao salvar mantem o modo edicao e mostra a mensagem', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    const button = (label: string) =>
      Array.from(el.querySelectorAll('button')).find((b) => text(b) === label) as HTMLButtonElement;
    button('Editar').click();
    await fixture.whenStable();
    http.match(() => true).forEach((r) => r.flush([]));
    (el.querySelector('[aria-label="Mover Alfa para frente"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    button('Salvar').click();
    await settle();
    http.expectOne((r) => r.url.startsWith('/data/services.json')).flush(DEFAULT_TEXT);
    let put;
    for (let i = 0; i < 20 && !put; i++) {
      await new Promise((r) => setTimeout(r, 5));
      put = http.match((r) => r.method === 'PUT')[0];
    }
    put!.flush('x', { status: 403, statusText: 'Forbidden' });
    await settle();
    await fixture.whenStable();

    expect(el.querySelectorAll('section.edit').length).toBe(2);
    expect(text(el.querySelector('[role="alert"]')!)).toContain('HTTP 403');
  });
});
