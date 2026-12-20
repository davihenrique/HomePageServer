# HomePage
## Sobre o projeto
Esse projeto é uma página inicial com o objetivo de anexar links, sendo o ponto de partida de um homelab, anexando links por meio de um arquivo Json para fácil gerenciamento.

## Imagem do projeto
![Imagem do projeto](docs/homepage.png)

# Como executar localmente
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

O arquivo tem tres grupos, um por secao da pagina, nesta ordem:

```json
{
  "servidor": [
    { "id": "3", "title": "Gitea", "port": "3000", "icon": "gitea" }
  ],
  "administracao": [
    { "id": "2", "title": "Cockpit", "port": "9090", "https": true,
      "icon": "cockpit" }
  ],
  "externos": [
    { "id": "e1", "title": "Tailscale",
      "url": "https://console.tailscale.com/admin/machines", "icon": "tailscale" }
  ]
}
```

Em `servidor` e `administracao` voce informa so a `port` (e `https: true` quando
o servico usa TLS): o host vem de onde a propria pagina esta aberta, entao os
links continuam validos pelo IP da Tailscale, pelo hostname local ou por
`localhost`.

Em `externos` voce informa a `url` completa, porque o destino nao esta no
servidor.

Uma secao vazia nao aparece na pagina. Os titulos ficam no template
(`home.component.html`), entao criar uma quarta secao exige mexer no codigo.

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

A lista de servicos e os icones ficam no ServicesContainers, em
`homepage/services.json` e `homepage/imgs/`. Edite la e de push: o container monta a
pasta e a mudanca vale no proximo carregamento da pagina, sem rebuild do Angular.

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
