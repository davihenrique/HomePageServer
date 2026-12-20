# HomePage
## Sobre o projeto
Esse projeto é uma página inicial com o objetivo de anexar links, sendo o ponto de partida de um homelab, anexando links por meio de um arquivo Json para fácil gerenciamento.

## Imagem do projeto
![Imagem do projeto](docs/homepage.png)

# Como executar localmente

Use Node 24. Os testes rodam com `npx ng test --watch=false`. No `ng serve` o Salvar nao
funciona: quem grava e o nginx do servidor.

1. Instalar o Angular CLI globalmente, caso ainda não tenha:
   ```bash
   npm install -g @angular/cli
   ```
2. Use  node versão 24

3. Instale o Angular CLI globalmente, caso ainda não tenha:
   ```bash
   npm install -g @angular/cli
   ```
4. Instale as dependências do projeto:
   ```bash
   npm install
   ```

5. Inicie o servidor de desenvolvimento:
   ```bash
   ng serve
   ```

# Deploy (Gitea Actions)

Este repo guarda só o código da aplicação. O container, o `nginx.conf`, a lista de
servicos (`services.json`) e os icones moram no repo **ServicesContainers**, pasta
`homepage/`, que no servidor fica em `/opt/homepage/`.

Todo push em `main` dispara [.gitea/workflows/deploy.yml](.gitea/workflows/deploy.yml),
que roda `/opt/homepage/update.sh` no servidor. O script clona ou atualiza este repo
em `/opt/homepage/src`, constrói a imagem (build do Angular + nginx) e só troca o
container se o build passar: um build quebrado deixa a versão anterior no ar. O deploy
do ServicesContainers roda o mesmo script, então os dois repos sempre publicam a
versão atual de `main` dos dois lados.

A pagina e acessada por `https://srv01.tail5569e.ts.net` (`tailscale serve` na porta
443, apontando para o nginx em `127.0.0.1:20010`).

## Estrutura do services.json

```json
{
  "version": 2,
  "title": "srv01",
  "sections": [
    {
      "id": "podmans",
      "title": "Podmans",
      "items": [
        { "id": "nextcloud", "title": "Nextcloud", "url": "https://srv01.tail5569e.ts.net:20210",
          "icon": "nextcloud", "monitor": "25" },
        { "id": "cockpit", "title": "Cockpit", "port": "9090", "https": true, "icon": "cockpit" }
      ]
    }
  ]
}
```

- `title` aparece no topo da pagina, ao lado do logo.
- `sections` define as secoes, na ordem da pagina. Secao vazia so aparece no modo edicao.
- Cada card tem `url` (link completo) ou `port` (+ `https`), e nesse caso o host vem de onde
  a pagina foi aberta. Os demais campos sao opcionais: `description`, `icon` e `monitor`.
- Os `id` precisam ser unicos no arquivo.
- O formato antigo (grupos fixos `podmans`, `vms`, `administracao` e `externos`) ainda e
  aceito: ele e convertido ao carregar.

## Editar pela pagina

O botao **Editar**, no topo, liga o modo edicao:

- **Cards:**
  - arrastar dentro da secao e entre secoes, ou usar as setas de cada card;
  - clicar no card abre o editor: titulo, descricao, icone (grade com os `.svg` de
    `imgs/`), URL ou porta, monitor do Kuma e secao;
  - **+ Card** adiciona um card na secao.
- **Secoes:**
  - **+ Secao** cria uma secao;
  - o titulo se edita no lugar;
  - a alca ⠿ ou as setas reordenam;
  - so uma secao vazia pode ser apagada.

**Salvar** grava o `services-user.json`, pelo WebDAV do nginx, em
`/opt/homepage/user/` no servidor. A partir dai a pagina usa esse arquivo no lugar do
`services.json` padrao. **Restaurar padrao** apaga o arquivo. Se o padrao mudar depois do
seu ultimo Salvar, a pagina avisa. O aviso some no proximo Salvar ou ao restaurar.

## Rodar Script

O botao **Rodar Script**, no topo (ao lado de Editar), abre um modal com os scripts de
`/opt/homepage/scripts` no servidor. Os scripts sao versionados no repo
**ServicesContainers**, pasta `homepage/scripts/`: basta criar o `.sh` la e fazer push.
A descricao mostrada e o primeiro paragrafo de comentarios do script, logo apos o `#!`.

Escolha o script, preencha os argumentos se precisar (ex.: `-y`) e clique em
**Executar**: a saida aparece ao vivo, e no fim o codigo de saida. Detalhes:

- Quem roda e o `homepage/scripts-runner.py` do ServicesContainers, pelo nginx em
  `/api/scripts/` (lista em `GET /api/scripts/`, execucao em `POST /api/scripts/run/<nome>`).
- O script roda como root (`sudo -n bash`), com a entrada vazia: nao da para responder
  perguntas, use a opcao do script que pula a confirmacao.
- Um script por vez. Fechar o modal ou a pagina nao interrompe o script.
- No `ng serve` o modal nao carrega a lista: o runner so existe no servidor.

## Widgets do topo

Fora do modo edicao, o topo da pagina mostra dois widgets:

- **Servicos:** quantos monitores da status page `home` estao no ar, o uptime medio de 24 h
  e quem esta fora do ar ou pendente. Usa os mesmos dados do Kuma que os cards.
- **srv01:** uso de CPU, RAM e discos, temperaturas, tempo ligado e carga. Vem de
  `/data/stats.json`, que o nginx repassa ao `stats.py` do host (repo ServicesContainers,
  `homepage/stats.py`), executado na hora de cada pedido. A pagina pede a cada 15 s.

As barras ficam ambar a partir de 70% e vermelhas a partir de 85%. Se uma das fontes
falhar, o widget dela some e o resto da pagina continua.

## Status dos servicos (Uptime Kuma)

Um servico que tenha monitor no Uptime Kuma ganha um indicador no card — ponto
colorido e uptime de 24h — bastando informar o id do monitor:

```json
{ "id": "1", "title": "Nextcloud", "port": "8090", "icon": "nextcloud",
  "monitor": "1" }
```

Os dados vem da status page de slug `home`, pelo endpoint
`/api/uptime/heartbeat/home`, que o nginx encaminha para o Kuma em
`127.0.0.1:20910` (veja `homepage/nginx.conf` no ServicesContainers). O proxy existe porque uma chamada direta a outra
porta seria cross-origin e o navegador a bloquearia.

A pagina recarrega o estado a cada 30 segundos e tambem no momento em que a aba
volta a ficar visivel, sem precisar de F5. Se o Kuma estiver fora do ar, os cards
apenas perdem o indicador — nada mais quebra. Link sem `monitor` fica exatamente
como antes.

O quanto a deteccao demora nao depende so daqui: o Uptime Kuma tem o intervalo
de checagem de cada monitor (60s por padrao), entao uma queda aparece no card
depois que o proprio Kuma a registrar.

Para descobrir o id de um monitor, abra a status page e leia a resposta de
`https://srv01.tail5569e.ts.net:20910/api/status-page/home`.

## Gerenciar os links e os icones

A lista padrao de servicos e os icones ficam no ServicesContainers, em
`homepage/services.json` e `homepage/imgs/`. Edite la e de push: o container monta a
pasta e a mudanca vale no proximo carregamento da pagina, sem rebuild do Angular. Se
existir uma lista editada pela pagina (`services-user.json`), ela continua valendo ate
voce restaurar o padrao.

O campo `icon` de cada link e o nome de um arquivo em `homepage/imgs/`, sem a
extensao. Os SVGs vieram de [dashboard-icons](https://github.com/homarr-labs/dashboard-icons)
e ficam versionados para que a pagina nao dependa de um CDN externo.

O `public/data/` deste repo (exemplo de `services.json` e alguns icones) serve so
ao desenvolvimento local (`ng serve`); em producao o nginx serve os do
ServicesContainers no lugar deles.

Um valor comecando com `http` e usado como URL literal, caso voce prefira apontar
para fora. Nome inexistente nao quebra o layout: o card aparece so com o texto.

## Pre-requisitos (uma vez)

- O repo e privado: a chave publica `~/.ssh/homepage_clone.pub` do `davi` no
  servidor precisa estar cadastrada como **Deploy Key** (somente leitura) deste repo,
  em Configuracoes -> Chaves de deploy. E com ela que o `update.sh` clona.
- Secret `DEPLOY_SSH_KEY_B64` (ou `DEPLOY_SSH_KEY`): chave privada que o workflow usa
  para entrar no servidor como `davi`, em base64 ou o PEM cru. A publica correspondente
  fica em `~/.ssh/authorized_keys`.

## Diagnostico

```bash
sudo podman logs homepage
sh /opt/homepage/update.sh   # roda o deploy a mao
```
