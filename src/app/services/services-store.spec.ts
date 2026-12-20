import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { DEFAULT_URL, ServicesStore, sha256, USER_URL } from './services-store';

const DEFAULT_TEXT = JSON.stringify({
  version: 2,
  title: 'srv01',
  sections: [{ id: 'a', title: 'A', items: [{ id: 'x', title: 'X', port: '80' }] }],
});

function userText(baseHash: string): string {
  return JSON.stringify({
    version: 2,
    title: 'srv01',
    baseHash,
    sections: [{ id: 'b', title: 'Minha', items: [] }],
  });
}

describe('ServicesStore', () => {
  let store: ServicesStore;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    store = TestBed.inject(ServicesStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  // Responde as duas leituras do load(), na ordem em que chegarem
  async function answer(user: { body?: string; status?: number }): Promise<void> {
    await Promise.resolve();
    http.expectOne((r) => r.url.startsWith(DEFAULT_URL)).flush(DEFAULT_TEXT);
    const req = http.expectOne((r) => r.url.startsWith(USER_URL));
    if (user.status && user.status >= 400) {
      req.flush('nao achei', { status: user.status, statusText: 'Erro' });
    } else {
      req.flush(user.body ?? '');
    }
  }

  it('sem arquivo do usuario (404): usa o padrao, sem aviso', async () => {
    const result = store.load();
    await answer({ status: 404 });
    const r = await result;
    expect(r.source).toBe('default');
    expect(r.warning).toBeNull();
    expect(r.hasUserFile).toBe(false);
    expect(r.doc.sections[0].id).toBe('a');
  });

  it('resposta HTML com 200 (nginx antigo): conta como ausente', async () => {
    const result = store.load();
    await answer({ body: '<!doctype html><html></html>' });
    const r = await result;
    expect(r.source).toBe('default');
    expect(r.hasUserFile).toBe(false);
  });

  it('arquivo do usuario com o hash do padrao atual: usa ele, sem aviso', async () => {
    const hash = await sha256(DEFAULT_TEXT);
    const result = store.load();
    await answer({ body: userText(hash) });
    const r = await result;
    expect(r.source).toBe('user');
    expect(r.warning).toBeNull();
    expect(r.doc.sections[0].title).toBe('Minha');
  });

  it('padrao mudou desde o ultimo Salvar: avisa base-changed', async () => {
    const result = store.load();
    await answer({ body: userText('hash-antigo') });
    const r = await result;
    expect(r.source).toBe('user');
    expect(r.warning).toBe('base-changed');
  });

  it('arquivo do usuario invalido: usa o padrao e avisa user-invalid', async () => {
    const result = store.load();
    await answer({ body: '{ quebrado' });
    const r = await result;
    expect(r.source).toBe('default');
    expect(r.warning).toBe('user-invalid');
    expect(r.hasUserFile).toBe(true);
  });

  it('save grava com PUT e baseHash do padrao atual', async () => {
    const doc = { version: 2 as const, title: 't', sections: [] };
    const done = store.save(doc);
    await Promise.resolve();
    http.expectOne((r) => r.url.startsWith(DEFAULT_URL)).flush(DEFAULT_TEXT);
    // o sha256 e assincrono: espera o PUT aparecer
    let put;
    for (let i = 0; i < 20 && !put; i++) {
      await new Promise((r) => setTimeout(r, 5));
      put = http.match((r) => r.method === 'PUT')[0];
    }
    expect(put).toBeTruthy();
    expect(put!.request.url).toBe(USER_URL);
    expect(JSON.parse(put!.request.body).baseHash).toBe(await sha256(DEFAULT_TEXT));
    put!.flush('', { status: 201, statusText: 'Created' });
    await done;
  });

  it('save com erro do servidor rejeita', async () => {
    const done = store.save({ version: 2, title: 't', sections: [] });
    await Promise.resolve();
    http.expectOne((r) => r.url.startsWith(DEFAULT_URL)).flush(DEFAULT_TEXT);
    let put;
    for (let i = 0; i < 20 && !put; i++) {
      await new Promise((r) => setTimeout(r, 5));
      put = http.match((r) => r.method === 'PUT')[0];
    }
    put!.flush('grande demais', { status: 413, statusText: 'Too Large' });
    await expect(done).rejects.toBeTruthy();
  });

  it('restore apaga com DELETE e aceita 404', async () => {
    const done = store.restore();
    http.expectOne((r) => r.method === 'DELETE' && r.url === USER_URL).flush('', {
      status: 404,
      statusText: 'Not Found',
    });
    await done;
  });
});
