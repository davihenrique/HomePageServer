# Homepage editável — Plano de implementação

> **Para agentes:** use superpowers:executing-plans. Os passos usam checkbox (`- [ ]`).

**Objetivo:** a homepage lê seções do JSON (v2) e ganha um modo edição que grava `services-user.json` pelo WebDAV do nginx, com cards arrastáveis.

**Arquitetura:**
- Um modelo puro (`services-doc.ts`) normaliza, valida e gera ids.
- Um store carrega o arquivo do usuário ou o padrão, calcula o hash e grava ou apaga.
- O `HomeComponent` renderiza seções com `@angular/cdk/drag-drop`. Um `CardEditorComponent` (`<dialog>` nativo) edita um card.
- No ServicesContainers, o `nginx.conf` ganha DAV e autoindex JSON; a imagem ganha o chown da pasta do usuário; o `services.json` vai para a v2.

**Stack:** Angular 21 (standalone, zoneless, signals), `@angular/cdk` ^21, vitest. nginx:alpine.

**Spec:** `docs/superpowers/specs/2026-12-20-homepage-editavel-design.md`

## Restrições globais

- O Node local é v16 e não roda o Angular 21. Testes e build rodam no srv01: `podman run docker.io/library/node:24-alpine`, com o repo copiado para uma pasta temporária.
- Contrato do servidor:
  - `GET`, `PUT` e `DELETE` em `/data/services-user.json`;
  - `GET /data/services.json`;
  - `GET /data/icons/` devolve o JSON do autoindex do nginx (`[{name,type}]`);
  - `GET /api/uptime/home` devolve `publicGroupList[].monitorList[]{id,name}`.
- O arquivo do usuário é o documento v2 mais `baseHash` (sha256 hex do texto do `services.json`, recalculado a cada Salvar).

## Foco de revisão

1. `services-user.json` respondendo HTML com status 200 (nginx antigo): tratar como ausente.
2. JSON antigo com ids repetidos (`"7"` duas vezes): a conversão gera ids únicos, e a validação não bloqueia o Salvar.
3. Falha no PUT (rede, 403, 413): o modo edição continua com as alterações e mostra o erro.
4. Kuma fora do ar no editor: o campo de monitor vira texto livre.
5. Arrastar fora do modo edição: impossível (`cdkDragDisabled`).

---

### Tarefa 1: modelo `services-doc.ts`

**Arquivos:** criar `src/app/model/services-doc.ts` e `src/app/model/services-doc.spec.ts`; apagar `src/app/interfaces/link.interfaces.ts` (os tipos migram, e `MonitorStatus` vai para o modelo).

**Produz:**
- tipos `Item {id,title,description?,icon?,port?,https?,url?,monitor?}`, `Section {id,title,items}`, `ServicesDoc {version:2,title,sections}` e `UserDoc = ServicesDoc & {baseHash:string}`;
- `normalize(raw: unknown): ServicesDoc`: aceita v2 ou o formato antigo; lança `Error` se não for objeto;
- `validate(doc): string[]`: lista de erros; vazia se estiver válido;
- `uniqueId(base: string, taken: Set<string>): string`;
- `itemLink(item, host): string`.

- [ ] Testes:
  - o formato antigo vira 4 seções na ordem `podmans`/`vms`/`administracao`/`externos`, com os títulos `Podmans`/`VMs`/`Administração`/`Links Externos` e o title `"Podmans"`;
  - ids repetidos viram `7` e `7-2`;
  - a v2 passa inalterada;
  - `validate` acusa título vazio, porta 0 ou 70000, URL sem esquema e ids repetidos;
  - `uniqueId('Nextcloud', {'nextcloud'})` devolve `'nextcloud-2'`;
  - `itemLink` com `url` devolve a `url`; com `port` e `https`, devolve `https://host:port`.
- [ ] Implementar e rodar `ng test` no servidor: tudo passa.

### Tarefa 2: store (`services-store.ts`) + ícones + monitores

**Arquivos:**
- criar `src/app/services/services-store.ts` e o spec dele;
- trocar `links.service.ts` pelo store;
- `status.service.ts` ganha `monitors(): Observable<{id:string,name:string}[] | null>` (null se der erro);
- criar `icons.service.ts` com `list(): Observable<string[]>` (nomes sem `.svg`, ordenados; `[]` se der erro).

**Produz:**
- `ServicesStore.load(): Promise<LoadResult>`, onde `LoadResult = {doc, source:'user'|'default', warning:'base-changed'|'user-invalid'|null, hasUserFile:boolean}`;
- `save(doc): Promise<void>`: recalcula `baseHash`, faz o PUT e lança erro se não for 2xx;
- `restore(): Promise<void>`: faz o DELETE;
- `sha256(text): Promise<string>`.

- [ ] Testes com `HttpTestingController`:
  - user 404 → `default`, sem aviso;
  - user com HTML e 200 → `default`;
  - user válido com hash igual → `user`, sem aviso;
  - hash diferente → `base-changed`;
  - user com JSON inválido → `default` + `user-invalid` + `hasUserFile` true;
  - `save` faz PUT com `baseHash` = sha256 do texto do padrão.
- [ ] Implementar e rodar os testes: tudo passa.

### Tarefa 3: página e modo edição

**Arquivos:**
- reescrever `home.component.{ts,html,css}`;
- criar `card-editor.component.{ts,html,css}` e `confirm-dialog.component.ts`;
- `package.json`: adicionar `@angular/cdk` ^21;
- `public/data/services.json` (exemplo) passa para a v2.

- [ ] **Fora do modo edição:**
  - seções vindas do doc; seções vazias escondidas;
  - o card é um link, com status como hoje;
  - o título do doc fica no cabeçalho.
- [ ] **Modo edição:**
  - barra com Salvar, Descartar, + Seção e Restaurar padrão (só com `hasUserFile`);
  - drag and drop de cards entre listas conectadas e de seções;
  - ↑/↓ por card e por seção;
  - título de seção editável no lugar;
  - apagar seção só quando vazia;
  - + Card abre o editor.
- [ ] **Editor:**
  - campos do spec, grade de ícones, alternância URL/Porta, select de monitores (texto livre se for null) e "Mover para a seção";
  - Aplicar, Cancelar e Apagar (com confirmação).
- [ ] **Avisos e saída:**
  - banners `base-changed` e `user-invalid` com Restaurar padrão;
  - `beforeunload` quando houver alterações;
  - Descartar pede confirmação.
- [ ] **Acessibilidade e movimento:** `aria-label` nos botões só de ícone, foco visível e `prefers-reduced-motion`.
- [ ] **Verificação:** `ng build --configuration production` no servidor passa.

### Tarefa 4: servidor (ServicesContainers)

**Arquivos:** `homepage/nginx.conf`, `homepage/Dockerfile`, `homepage/compose.yml`, `homepage/update.sh`, `homepage/services.json` (v2, ids únicos) e o README.

- [ ] **`nginx.conf`:**
  - `location = /data/services-user.json`: alias, `dav_methods PUT DELETE`, `limit_except`, `client_max_body_size 256k`, `no-store`;
  - `autoindex on; autoindex_format json;` em `/data/icons/`.
- [ ] **`Dockerfile`:** criar `/docker-entrypoint.d/10-user-dir.sh` com o chown de `/srv/homepage-user`.
- [ ] **`compose.yml`:** volume `./user:/srv/homepage-user:z`.
- [ ] **`update.sh`:** `mkdir -p user`.
- [ ] **Teste num container temporário**, em outra porta:
  - GET dá 404, PUT dá 201, GET dá 200, DELETE dá 204;
  - PUT em `/data/services.json` dá 405 ou 403;
  - `/data/icons/` devolve JSON.

### Tarefa 5: publicação

- [ ] Rodar o `update.sh` em produção com o código local (antes do commit, só para validar) e conferir no navegador do servidor por curl.
- [ ] Entregar ao usuário para commit e push dos dois repos.
