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

# Como usar em um HomeLab
Execute a aplicação em um container Docker, utilizando a porta 80 para acesso, utilize Volume para o arquivo `services.json` para fácil gerenciamento dos links.
# Deploy automatico (Gitea Actions)

Todo push em `main` dispara [.gitea/workflows/deploy.yml](.gitea/workflows/deploy.yml):
o runner compila o Angular, envia `dist/HomePage/browser/` por `rsync` para o
servidor e sobe um nginx rootless via quadlet, escutando so em `127.0.0.1:20010`.

A pagina e acessada por `https://srv01.tail5569e.ts.net`: o `tailscale serve` atende
a porta 443 no tailnet, com o certificado do proprio Tailscale, e repassa para o
nginx. Pela LAN, sem Tailscale, ela nao responde.

O servidor web faz parte do repositorio, em `deploy/`:

No servidor tudo fica sob `/opt/homepage/`, ao lado dos servicos do repo
ServicesContainers:

```
/opt/
|-- services.json    <- lista de servicos, versionada no repo ServicesContainers
`-- homepage/
    |-- site/        <- o build do Angular (substituido a cada deploy)
    |-- data/
    |   `-- icons/   <- pode vir do repositorio ou ser preenchido no servidor
    `-- nginx.conf
```

Os icones ficam em `data/` e nao no site porque o container monta `data/` por
cima de `/usr/share/nginx/html/data`: o que chega apenas pelo build fica
invisivel debaixo desse mount.

A unica peca deste repo fora dessa pasta e o quadlet, porque o caminho e imposto
pelo systemd:

| Arquivo | Vai para o servidor em |
| --- | --- |
| `deploy/homepage.container` | `~/.config/containers/systemd/` |
| `deploy/nginx.conf` | `/opt/homepage/nginx.conf` |

O `/opt/services.json` precisa existir antes do primeiro deploy (o deploy do
ServicesContainers o cria): sem ele o container nao sobe, e o workflow para com
uma mensagem antes de mexer em algo.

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
`/api/uptime/heartbeat/home`, que o nginx encaminha para o Kuma por HTTPS no
tailnet, porta 20910 (veja `deploy/nginx.conf`). O proxy existe porque uma chamada direta a outra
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

## Gerenciar os links sem rebuild

A lista de servicos e o `services.json` do repo ServicesContainers: edite la e
de push. O deploy daquele repo grava `/opt/services.json`, que o container monta
por fora do site, e a mudanca vale no proximo carregamento da pagina, sem
restart e sem deploy deste repo.

O arquivo em `public/data/services.json` serve so ao desenvolvimento local
(`ng serve`).

## Icones

Cada link aponta um icone pelo campo `icon`:

```json
{ "id": "5", "title": "Navidrome", "port": "4533", "icon": "navidrome" }
```

O valor e o nome de um arquivo em `public/data/icons/`, sem a extensao — os
SVGs vieram de [dashboard-icons](https://github.com/homarr-labs/dashboard-icons)
e estao versionados aqui para que a pagina nao dependa de um CDN externo.

Para um servico novo, ha dois caminhos:

- versionar o SVG em `public/data/icons/` e dar push;
- ou copiar o arquivo direto para `/opt/homepage/data/icons/` no servidor.

O deploy nao apaga o que esta no servidor e nem exige que a pasta do repositorio
exista — ela pode subir vazia e ser preenchida depois. Arquivos de mesmo nome sao
sobrescritos pelo que vem do repositorio.

Um valor comecando com `http` e usado como URL literal, caso voce prefira apontar
para fora. Nome inexistente nao quebra o layout: o card aparece so com o texto.

## Pre-requisitos no servidor (uma vez)

Servicos `--user` precisam sobreviver ao logout:

```bash
sudo loginctl enable-linger davi
```

O HTTPS na porta 443 do tailnet, apontando para o nginx, e a porta liberada no
firewalld (a `tailscale0` cai na zona padrao):

```bash
sudo tailscale serve --bg --yes --https=443 http://127.0.0.1:20010
sudo firewall-cmd --permanent --add-service=https && sudo firewall-cmd --reload
```

## Secrets do repositorio

- `DEPLOY_SSH_KEY_B64` — chave privada de deploy, em base64 (ou o PEM cru).
  A chave publica correspondente precisa estar em `~/.ssh/authorized_keys` do
  usuario `davi` no servidor.

## Diagnostico

```bash
systemctl --user status homepage.service
```

```bash
podman logs homepage
```
