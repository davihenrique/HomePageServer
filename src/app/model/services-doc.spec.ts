import { itemLink, normalize, uniqueId, validate, ServicesDoc } from './services-doc';

describe('normalize', () => {
  it('converte o formato antigo em 4 secoes, na ordem e com os titulos fixos', () => {
    const doc = normalize({
      podmans: [{ id: '1', title: 'Nextcloud', port: '8080' }],
      vms: [],
      administracao: [{ id: '2', title: 'Cockpit', port: '9090', https: true }],
      externos: [{ id: 'e1', title: 'Tailscale', url: 'https://x' }],
    });
    expect(doc.version).toBe(2);
    expect(doc.title).toBe('Podmans');
    expect(doc.sections.map((s) => s.id)).toEqual(['podmans', 'vms', 'administracao', 'externos']);
    expect(doc.sections.map((s) => s.title)).toEqual([
      'Podmans',
      'VMs',
      'Administração',
      'Links Externos',
    ]);
    expect(doc.sections[0].items[0].title).toBe('Nextcloud');
  });

  it('da ids unicos aos cards repetidos do formato antigo', () => {
    const doc = normalize({
      podmans: [{ id: '7', title: 'Immich', port: '1' }],
      administracao: [{ id: '7', title: 'Uptime Kuma', port: '2' }],
    });
    const ids = doc.sections.flatMap((s) => s.items.map((i) => i.id));
    expect(ids).toEqual(['7', '7-2']);
  });

  it('mantem um documento v2 como esta', () => {
    const v2: ServicesDoc = {
      version: 2,
      title: 'srv01',
      sections: [{ id: 'a', title: 'A', items: [{ id: 'x', title: 'X', url: 'https://x' }] }],
    };
    expect(normalize(v2)).toEqual(v2);
  });

  it('recusa o que nao e objeto', () => {
    expect(() => normalize('oi')).toThrow();
    expect(() => normalize(null)).toThrow();
    expect(() => normalize({ version: 2, sections: 'x' })).toThrow();
  });
});

describe('validate', () => {
  const doc = (items: any[], extra: any[] = []): ServicesDoc => ({
    version: 2,
    title: 't',
    sections: [{ id: 's', title: 'S', items }, ...extra],
  });

  it('aceita um documento valido', () => {
    expect(validate(doc([{ id: 'a', title: 'A', port: '80' }]))).toEqual([]);
  });

  it('acusa titulo vazio, porta fora da faixa, url sem esquema e ids repetidos', () => {
    expect(validate(doc([{ id: 'a', title: ' ', port: '80' }])).length).toBe(1);
    expect(validate(doc([{ id: 'a', title: 'A', port: '0' }])).length).toBe(1);
    expect(validate(doc([{ id: 'a', title: 'A', port: '70000' }])).length).toBe(1);
    expect(validate(doc([{ id: 'a', title: 'A', url: 'srv01:80' }])).length).toBe(1);
    expect(validate(doc([{ id: 'a', title: 'A' }])).length).toBe(1);
    expect(
      validate(doc([{ id: 'a', title: 'A', port: '1' }, { id: 'a', title: 'B', port: '2' }])).length
    ).toBe(1);
  });

  it('acusa secao sem titulo e ids de secao repetidos', () => {
    expect(validate(doc([], [{ id: 's', title: '', items: [] }])).length).toBe(2);
  });
});

describe('uniqueId', () => {
  it('gera um slug e acrescenta sufixo quando ja existe', () => {
    expect(uniqueId('Uptime Kuma', new Set())).toBe('uptime-kuma');
    expect(uniqueId('Nextcloud', new Set(['nextcloud']))).toBe('nextcloud-2');
    expect(uniqueId('Nextcloud', new Set(['nextcloud', 'nextcloud-2']))).toBe('nextcloud-3');
    expect(uniqueId('Administração', new Set())).toBe('administracao');
    expect(uniqueId('???', new Set())).toBe('item');
  });
});

describe('itemLink', () => {
  it('usa a url quando existe, senao monta com o host da pagina', () => {
    expect(itemLink({ id: 'a', title: 'A', url: 'https://x:1' }, 'h')).toBe('https://x:1');
    expect(itemLink({ id: 'a', title: 'A', port: '9090', https: true }, 'h')).toBe('https://h:9090');
    expect(itemLink({ id: 'a', title: 'A', port: '80' }, 'h')).toBe('http://h:80');
  });
});
