// Formato do services.json (versao 2) e as regras sobre ele. Codigo puro, sem Angular,
// para ser testado sem montar componente.

export interface Item {
  id: string;
  title: string;
  description?: string;
  // Nome de um .svg em /data/icons (sem extensao) ou uma URL completa.
  icon?: string;
  // Sem url: o link e montado com o host da propria pagina e esta porta.
  port?: string;
  https?: boolean;
  // Com url: o link e ela, e port/https sao ignorados.
  url?: string;
  // Id do monitor no Uptime Kuma (status page "home").
  monitor?: string;
}

export interface Section {
  id: string;
  title: string;
  items: Item[];
}

export interface ServicesDoc {
  version: 2;
  title: string;
  sections: Section[];
}

// O services-user.json: o documento mais o hash do services.json padrao em vigor no
// ultimo Salvar. Se o padrao mudar, o hash deixa de bater e a pagina avisa.
export interface UserDoc extends ServicesDoc {
  baseHash: string;
}

// Codigos do Uptime Kuma: 0 caiu, 1 no ar, 2 pendente, 3 em manutencao.
export interface MonitorStatus {
  status: number;
  uptime24: number | null;
}

// Formato antigo: quatro grupos fixos. Convertido ao carregar, para o app novo funcionar
// mesmo se for publicado antes do services.json novo.
const LEGACY_GROUPS: [string, string][] = [
  ['podmans', 'Podmans'],
  ['vms', 'VMs'],
  ['administracao', 'Administração'],
  ['externos', 'Links Externos'],
];

const ITEM_FIELDS = ['id', 'title', 'description', 'icon', 'port', 'https', 'url', 'monitor'];

function isObject(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Copia so os campos conhecidos, como string (a porta e o monitor ja vieram como numero
// em arquivos escritos a mao).
function toItem(raw: unknown): Item {
  if (!isObject(raw)) throw new Error('card invalido');
  const item: Record<string, unknown> = {};
  for (const field of ITEM_FIELDS) {
    const value = raw[field];
    if (value === undefined || value === null || value === '') continue;
    item[field] = field === 'https' ? Boolean(value) : String(value);
  }
  return item as unknown as Item;
}

function toSection(raw: unknown): Section {
  if (!isObject(raw) || !Array.isArray(raw['items'])) throw new Error('secao invalida');
  return {
    id: String(raw['id'] ?? ''),
    title: String(raw['title'] ?? ''),
    items: raw['items'].map(toItem),
  };
}

export function normalize(raw: unknown): ServicesDoc {
  if (!isObject(raw)) throw new Error('o arquivo nao e um objeto JSON');

  if (raw['version'] === 2) {
    if (!Array.isArray(raw['sections'])) throw new Error('"sections" precisa ser uma lista');
    return {
      version: 2,
      title: String(raw['title'] ?? ''),
      sections: raw['sections'].map(toSection),
    };
  }

  // Formato antigo: ids podiam se repetir entre grupos, entao ganham sufixo
  const taken = new Set<string>();
  const sections = LEGACY_GROUPS.map(([id, title]) => ({
    id,
    title,
    items: (Array.isArray(raw[id]) ? raw[id] : []).map((rawItem: unknown) => {
      const item = toItem(rawItem);
      const base = item.id || item.title || 'item';
      item.id = taken.has(base) ? uniqueId(base, taken) : base;
      taken.add(item.id);
      return item;
    }),
  }));
  return { version: 2, title: 'Podmans', sections };
}

const PORT = /^\d+$/;

export function validate(doc: ServicesDoc): string[] {
  const errors: string[] = [];
  const sectionIds = new Set<string>();
  const itemIds = new Set<string>();

  for (const section of doc.sections) {
    const name = section.title.trim() || '(sem título)';
    if (!section.title.trim()) errors.push('Há uma seção sem título.');
    if (sectionIds.has(section.id)) errors.push(`Seção "${name}": id repetido (${section.id}).`);
    sectionIds.add(section.id);

    for (const item of section.items) {
      const label = item.title.trim() || '(sem título)';
      if (!item.title.trim()) errors.push(`Seção "${name}": há um card sem título.`);
      if (itemIds.has(item.id)) errors.push(`Card "${label}": id repetido (${item.id}).`);
      itemIds.add(item.id);

      if (item.url) {
        if (!/^https?:\/\/\S+$/.test(item.url)) {
          errors.push(`Card "${label}": a URL precisa começar com http:// ou https://.`);
        }
      } else if (!item.port) {
        errors.push(`Card "${label}": informe uma URL ou uma porta.`);
      } else if (!PORT.test(item.port) || +item.port < 1 || +item.port > 65535) {
        errors.push(`Card "${label}": a porta precisa estar entre 1 e 65535.`);
      }
    }
  }
  return errors;
}

// Slug do texto ("Uptime Kuma" -> "uptime-kuma"), com sufixo se ja estiver em uso.
export function uniqueId(base: string, taken: Set<string>): string {
  const slug =
    base
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'item';
  if (!taken.has(slug)) return slug;
  let n = 2;
  while (taken.has(`${slug}-${n}`)) n++;
  return `${slug}-${n}`;
}

export function itemLink(item: Item, host: string): string {
  if (item.url) return item.url;
  return `${item.https ? 'https' : 'http'}://${host}:${item.port}`;
}
