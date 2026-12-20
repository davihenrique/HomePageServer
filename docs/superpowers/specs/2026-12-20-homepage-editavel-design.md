# Homepage editável: seções no JSON, edição pela página e arrastar cards

## Intenção

A homepage (`https://srv01.tail5569e.ts.net`) é o ponto de partida do homelab. Hoje:

- as seções "Podmans", "VMs", "Administração" e "Links Externos" estão fixas no código (template e interface `LinksData`);
- a lista só muda por commit no repo ServicesContainers.

O usuário quer:

1. Seções definidas no próprio JSON: quantas, quais, com que nome e em que ordem.
2. Editar a lista pela página: clicar num card e mudar as opções dele.
3. Arrastar os cards para reorganizá-los.
4. Tudo com boas práticas de design.

O único usuário é o dono do tailnet. A página só é alcançável pelo tailnet.

## Decisões do usuário

- **Arquivo do usuário.** Ao salvar uma edição, o servidor grava `services-user.json`. Se ele existir, a página usa ele; se não existir, usa o padrão `services.json`. Só o padrão é versionado (repo ServicesContainers, `homepage/services.json`).
- **Cópia completa + aviso.**
  - O `services-user.json` é uma cópia completa da lista, não um diff.
  - Se o padrão mudar depois da edição, a página mostra um aviso com **Restaurar padrão**, que apaga o `services-user.json` depois de confirmar.
  - Não há mescla automática nem "trazer novidades".
- **Sem senha.** Só o dono acessa, pelo tailnet.
- **Gravação pelo próprio nginx (WebDAV).** Não há backend nem processo novo: o nginx aceita `PUT` e `DELETE` só no `services-user.json`.

## Objetivos

- Formato novo do JSON, com seções ordenadas, cada uma com título e cards.
- **Modo edição**, ligado por um botão. Fora dele, a página funciona como hoje: o card é um link.
- No modo edição:
  - **Card:** abrir um editor; mudar título, descrição, ícone, endereço e monitor; criar card; apagar card (com confirmação).
  - **Arrastar:** cards dentro da seção e entre seções.
  - **Seções:** criar, renomear, apagar (só vazia) e reordenar.
- **Salvar** grava o `services-user.json` inteiro; **Descartar** volta ao último estado carregado.
- Aviso quando o padrão mudou desde a edição, com Restaurar padrão.
- Restaurar padrão também fica disponível sempre que existir um `services-user.json`.

## Não objetivos

- Mesclar o padrão com a cópia do usuário.
- Autenticação.
- Editar o padrão (`services.json`) pela página: ele continua mudando só por commit.
- Upload de ícones: a grade usa os `.svg` que já estão em `imgs/` do ServicesContainers.
- Histórico ou desfazer além de Descartar e Restaurar padrão.

## Anti-objetivos

- A página nunca pode ficar inutilizável por causa do arquivo do usuário. Se o `services-user.json` estiver ilegível ou inválido, a página usa o padrão e mostra o aviso.
- Fora do modo edição, nada se move nem abre editor: o clique no card abre o serviço, como hoje.
- Um arraste acidental não pode criar o `services-user.json` sozinho. A gravação só acontece no Salvar.
- O nginx não pode aceitar escrita em nenhum outro caminho.
- O deploy de qualquer um dos dois repos nunca apaga nem sobrescreve o `services-user.json`.

## Restrições

- **App:** Angular 21 standalone, em `src/app/` do HomePageServer. A build é feita no servidor pelo `homepage/Dockerfile` do ServicesContainers (Node 24, depois `nginx:alpine`).
- **nginx:** escuta em `127.0.0.1:20010`, rede host, container rootful. O `nginx:alpine` tem `--with-http_dav_module` (conferido) e roda os workers como `nginx` (uid 101).
- **Montagens atuais:** a pasta `/opt/homepage` é montada `ro` em `/srv/homepage`. `services.json` e `imgs/` são servidos por alias em `/data/services.json` e `/data/icons/`.
- **Status do Kuma:**
  - O proxy `/api/uptime/` aponta para `http://127.0.0.1:20910/api/status-page/`.
  - `/api/uptime/home` devolve `publicGroupList[].monitorList[]` com `id` e `name`: é a fonte da lista de monitores.
  - `/api/uptime/heartbeat/home` traz os estados.
- **Hash:** usa `crypto.subtle`, que exige contexto seguro. Funciona em produção (HTTPS no tailnet) e em `localhost`.
- **Ordem de deploy:** os dois repos fazem deploy de forma independente. O app novo precisa aceitar o formato antigo do `services.json`, para não quebrar se for publicado antes do JSON novo.

## Abordagens consideradas para gravar

1. **Escolhida: WebDAV do nginx.**
   - `PUT` e `DELETE` só em `/data/services-user.json`.
   - A lista de ícones vem do `autoindex_format json`.
   - Nenhum backend. A validação fica no navegador, o que basta com um único usuário.
2. **Servidor Node no lugar do nginx.** Valida no servidor, mas vira código de backend para manter e perde o nginx.
3. **nginx + backend separado.** Mais flexível, mas são duas peças para o que o nginx resolve sozinho.

## Desenho

### Formato do JSON (versão 2)

```json
{
  "version": 2,
  "title": "srv01",
  "sections": [
    {
      "id": "podmans",
      "title": "Podmans",
      "items": [
        {
          "id": "nextcloud",
          "title": "Nextcloud",
          "description": "Arquivos",
          "icon": "nextcloud",
          "url": "https://srv01.tail5569e.ts.net:20210",
          "monitor": "25"
        }
      ]
    }
  ]
}
```

- **`items[]`** mantém os campos atuais do `Link`: `id`, `title`, `description?`, `icon?`, `port?`, `https?`, `url?`, `monitor?`.
- **Regra de endereço**, a mesma de hoje: com `url`, usa a URL; sem `url`, monta `http(s)://<host da página>:<port>`.
- **`title`** do topo é o título da página no cabeçalho, ao lado do logo. Substitui o "Podmans" fixo do `<h1>`.
- **`id`** de seção e de card são strings únicas no arquivo. Os criados pela página usam um slug do título, com sufixo numérico se já existir.

**Arquivo do usuário.** Tem o mesmo formato, mais `"baseHash": "<sha256 hex do texto do services.json padrão no momento do Salvar>"`.

**Compatibilidade.** Um JSON sem `version` (formato antigo, com `podmans`, `vms`, `administracao` e `externos`) é convertido ao carregar. Cada chave vira uma seção, nesta ordem, com os títulos "Podmans", "VMs", "Administração" e "Links Externos". Grupos vazios são mantidos.

**Migração.** O `homepage/services.json` do ServicesContainers passa para a versão 2, com as mesmas quatro seções e os mesmos cards.

Hoje o arquivo usa o id `"7"` duas vezes (Immich e Uptime Kuma). Na migração, cada card ganha um id único. Na conversão do formato antigo, um id repetido recebe um sufixo. (decisão minha)

### Servidor (repo ServicesContainers, `homepage/`)

- **Pasta do usuário:**
  - Nova pasta `/opt/homepage/user/`, montada com escrita em `/srv/homepage-user`.
  - O arquivo fica em `/opt/homepage/user/services-user.json`.
  - A pasta não está no repo, então o deploy (sync-files) não toca nela; o `.dockerignore` já exclui tudo fora de `src/` e `nginx.conf`.
  - O `update.sh` cria a pasta (`mkdir -p user`) antes do `compose up`.
- **Permissão:**
  - O worker do nginx (uid 101) precisa gravar na pasta.
  - O `Dockerfile` adiciona `/docker-entrypoint.d/10-user-dir.sh`, que roda como root antes do nginx subir: `chown nginx:nginx /srv/homepage-user`.
- **`nginx.conf`:**
  - `location = /data/services-user.json`:
    - `alias /srv/homepage-user/services-user.json`;
    - `dav_methods PUT DELETE`;
    - `limit_except GET PUT DELETE { deny all; }`;
    - `client_max_body_size 256k`;
    - `Cache-Control: no-store`.
  - Um `GET` de arquivo inexistente devolve 404, que significa "use o padrão".
  - `location /data/icons/` ganha `autoindex on; autoindex_format json;`. A página lista os `.svg` para a grade de ícones.
  - Nenhum outro `location` aceita `PUT` ou `DELETE`.

### Página (repo HomePageServer)

- **Carregamento:**
  1. `GET /data/services-user.json`.
  2. Se der 200 e o JSON for válido, usa esse arquivo. Depois baixa `/data/services.json`, calcula o sha256 do texto e compara com `baseHash`; se for diferente, mostra o aviso "A lista padrão mudou desde a sua edição".
  3. Se der 404, ou se a resposta não for JSON, usa o padrão. Antes do `nginx.conf` novo entrar no ar, o fallback do Angular devolve o `index.html` com 200 nesse caminho. (decisão minha)
  4. Se o arquivo for inválido, usa o padrão e mostra o aviso "Sua lista editada está com problema e foi ignorada", com Restaurar padrão.
- **Barra de topo:**
  - logo, título da página e o botão **Editar** (ícone de lápis);
  - no modo edição, a barra mostra **Salvar**, **Descartar**, **+ Seção** e, se existir um arquivo do usuário, **Restaurar padrão**.
- **Modo edição:**
  - Os cards ganham alça de arraste e deixam de ser links; clicar abre o editor.
  - Cada seção tem: título editável no lugar, alça para arrastar a seção, **+ Card** e apagar (desabilitado se a seção tiver cards).
  - Arrastar usa `@angular/cdk/drag-drop`, com listas conectadas entre seções e uma lista para as próprias seções.
- **Editor do card**, numa janela de diálogo:
  - título (obrigatório), descrição;
  - ícone: grade com os `.svg` de `/data/icons/`, mais a opção "sem ícone";
  - endereço: alternância **URL** ou **Porta + HTTPS** (porta de 1 a 65535; URL precisa começar com `http://` ou `https://`);
  - monitor: lista com os monitores de `/api/uptime/home`, mais "nenhum". Se o Kuma estiver fora, o campo vira texto livre;
  - ações: **Aplicar**, **Cancelar** e **Apagar card** (com confirmação).
- **Salvar:**
  - valida o documento inteiro: ids únicos, título obrigatório e endereço válido em todos os cards;
  - faz `PUT /data/services-user.json` com o JSON formatado e um `baseHash` **recalculado na hora** a partir do `services.json` atual. Decisão do usuário: salvar conta como "vi a versão atual do padrão", então o aviso some e só volta se o padrão mudar de novo. Não existe botão "Manter minha lista";
  - se der certo, sai do modo edição e mostra uma confirmação curta; se der erro, mantém o modo edição e mostra a mensagem.
- **Restaurar padrão:** depois da confirmação, faz `DELETE /data/services-user.json` e recarrega.
- **Sair com alterações:** se houver alterações não salvas, sair da página dispara `beforeunload`, e Descartar pede confirmação.
- **Status do Kuma:** continua como hoje, com indicador e uptime de 24h por `monitor`, também no modo edição.

### Boas práticas de design

- **Consistência:** mantém o tema escuro e a grade de cards atuais. O modo edição é sinalizado por uma borda tracejada nas áreas que aceitam soltar e pela barra de topo em destaque.
- **Acessibilidade:**
  - todos os controles são alcançáveis pelo teclado, com foco visível;
  - o diálogo prende o foco e fecha com Esc;
  - botões só de ícone têm `aria-label`;
  - contraste AA.
- **Arrastar pelo teclado:** como o CDK não tem arraste por teclado, o editor do card tem "Mover para a seção…", e cada card tem botões ↑/↓ no modo edição.
- **Movimento:** as animações de arraste respeitam `prefers-reduced-motion`.
- **Ações destrutivas:** apagar card, apagar seção, Descartar e Restaurar padrão pedem confirmação, com o texto do que será perdido.
- **Responsivo:** a grade continua `auto-fill`; no celular o modo edição funciona com toque (o CDK suporta).

## Decisões de construção (minhas)

- O `title` da página não é editável pela página; no formato antigo, ele vale "Podmans".
- Fora do modo edição, seções vazias ficam escondidas.
- Um ícone guardado como URL é mantido, embora a grade só liste os `.svg`.
- Desenvolvimento local (`ng serve`): um proxy de dev ou um mock atende PUT e DELETE.

## Deixado para quem constrói

- Divisão em componentes e serviços dentro do app.
- Estilo exato de botões, diálogo e banners, dentro do tema atual.
- Usar `<dialog>` nativo ou o `Dialog` do CDK.
- A mensagem exata dos avisos.
