# Widgets da homepage: saúde dos serviços e recursos do srv01

## Intenção

Responder "está tudo bem?" num relance, sem abrir o Kuma nem o Cockpit. São dois widgets no topo da página (decisão do usuário: o 1 e o 2 da proposta, com um script simples, sem container novo).

## Desenho

### Widget 1: Serviços

- Fonte: o que a página já busca do Kuma.
  - `/api/uptime/heartbeat/home` traz o estado atual e o uptime de 24 h de cada monitor.
  - `/api/uptime/home` traz os nomes dos monitores.
- Mostra:
  - `N/M no ar`, com um ponto colorido;
  - o uptime médio de 24 h;
  - quando houver, os nomes dos monitores fora do ar ou pendentes.
- Não mostra "último incidente". A API pública da status page só traz os últimos ~100 batimentos (menos de 1 h), então a informação seria enganosa.

### Widget 2: srv01

- **`homepage/stats.py`** (Python 3, só stdlib, roda como `davi` no host). Lê:
  - CPU (`/proc/stat`, amostra de 1 s), carga e quantidade de CPUs;
  - RAM (`/proc/meminfo`);
  - uptime;
  - discos reais (`df`, sem tmpfs, overlay e `/boot*`);
  - temperaturas (`/sys/class/hwmon`: `coretemp` vira CPU, `nvme` vira NVMe).

  Grava `/opt/homepage/stats.json` de forma atômica (arquivo temporário e depois `rename`).
- **Agendamento:** `homepage/systemd/homepage-stats.{service,timer}`, unidades de usuário do `davi`, rodando a cada 15 s. O `update.sh` instala as unidades e as ativa (idempotente). O linger do `davi` já está ligado.
- **nginx:** `location = /data/stats.json` aponta para `/srv/homepage/stats.json`, com `no-store`.
- **Página:**
  - busca a cada 15 s e quando a aba volta a ficar visível;
  - barras de CPU, RAM e de cada disco;
  - temperaturas, uptime e carga;
  - as barras ficam âmbar a partir de 70% e vermelhas a partir de 85%;
  - se o `stats.json` tiver mais de 60 s, mostra "dados desatualizados";
  - se não existir, o widget some.

### Layout

- Uma linha com os dois widgets acima das seções; no celular, um embaixo do outro.
- Os widgets só aparecem fora do modo edição.
- Acessibilidade: barras com `role="meter"` e `aria-valuenow`; o texto dos números fica sempre visível.

## Fora do escopo

- Histórico ou gráficos.
- Ligar e desligar widgets pelo `services.json`.
