import { formatBytes, formatUptime, summarizeHealth, usageLevel } from './summary';

describe('summarizeHealth', () => {
  it('conta os no ar, faz a media do uptime e lista os problemas pelo nome', () => {
    const s = summarizeHealth(
      {
        '20': { status: 1, uptime24: 1 },
        '21': { status: 0, uptime24: 0.9 },
        '22': { status: 2, uptime24: null },
        '23': { status: 1, uptime24: 0.95 },
      },
      { '20': 'gitea', '21': 'Jellyfin', '22': 'Immich' }
    );
    expect(s.up).toBe(2);
    expect(s.total).toBe(4);
    expect(s.uptime24).toBeCloseTo(0.95);
    expect(s.problems).toEqual([
      { name: 'Jellyfin', status: 0 },
      { name: 'Immich', status: 2 },
    ]);
  });

  it('sem monitores: zero de zero e sem uptime', () => {
    expect(summarizeHealth({}, {})).toEqual({ up: 0, total: 0, uptime24: null, problems: [] });
  });

  it('monitor sem nome conhecido usa o id', () => {
    expect(summarizeHealth({ '9': { status: 0, uptime24: null } }, {}).problems[0].name).toBe(
      'Monitor 9'
    );
  });
});

describe('usageLevel', () => {
  it('ok abaixo de 70, warn de 70 a 84, crit a partir de 85', () => {
    expect(usageLevel(69.9)).toBe('ok');
    expect(usageLevel(70)).toBe('warn');
    expect(usageLevel(84.9)).toBe('warn');
    expect(usageLevel(85)).toBe('crit');
  });
});

describe('formatBytes', () => {
  it('usa a maior unidade e virgula decimal', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(16501440512)).toBe('15,4 GB');
    expect(formatBytes(3000570265600)).toBe('2,7 TB');
    expect(formatBytes(497243127808)).toBe('463 GB');
  });
});

describe('formatUptime', () => {
  it('dias e horas, ou horas e minutos, ou so minutos', () => {
    expect(formatUptime(286300)).toBe('3 d 7 h');
    expect(formatUptime(3900)).toBe('1 h 5 min');
    expect(formatUptime(300)).toBe('5 min');
  });
});
