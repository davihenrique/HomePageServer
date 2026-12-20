import { Component, computed, ElementRef, inject, OnDestroy, signal, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import {
  Album,
  ALBUM_PAGE,
  formatTime,
  MusicService,
  Playlist,
  SearchResult,
  Song,
} from '../services/music.service';

type Tab = 'playlists' | 'albums';
// Lista aberta na biblioteca (playlist ou album), com as faixas
interface Detail {
  kind: 'playlist' | 'album';
  title: string;
  subtitle: string;
  coverArt?: string;
  songs: Song[] | null;
}

const VOLUME_KEY = 'homepage.music.volume';
const SEARCH_DELAY_MS = 300;

// Player de musica do Navidrome: barra fixa no rodape e uma biblioteca (dialogo) com
// playlists, albuns e busca. Some se o Navidrome nao responder (ou sem login no servidor).
@Component({
  selector: 'app-music-player',
  standalone: true,
  imports: [NgTemplateOutlet],
  templateUrl: './music-player.component.html',
  // Dois arquivos: a barra e a biblioteca (cada um dentro do limite de CSS por arquivo)
  styleUrls: ['./music-player.component.css', './music-library.component.css'],
})
export class MusicPlayerComponent implements OnDestroy {
  private readonly music = inject(MusicService);
  private readonly audioRef = viewChild<ElementRef<HTMLAudioElement>>('audio');
  private readonly dialogRef = viewChild<ElementRef<HTMLDialogElement>>('library');
  private readonly searchRef = viewChild<ElementRef<HTMLInputElement>>('search');
  private readonly closeRef = viewChild<ElementRef<HTMLButtonElement>>('closeBtn');
  private readonly fabRef = viewChild<ElementRef<HTMLButtonElement>>('fab');
  private readonly lightboxRef = viewChild<ElementRef<HTMLDialogElement>>('lightbox');

  protected readonly available = signal(false);
  // Capa ampliada aberta (null = fechada)
  protected readonly bigCover = signal<{ src: string; alt: string } | null>(null);
  // Player fechado (so o botao flutuante "Musica"): a pagina sempre abre assim
  protected readonly collapsed = signal(true);

  // Fila e reproducao
  protected readonly queue = signal<Song[]>([]);
  protected readonly index = signal(-1);
  protected readonly current = computed<Song | null>(() => this.queue()[this.index()] ?? null);
  protected readonly playing = signal(false);
  protected readonly loading = signal(false);
  protected readonly time = signal(0);
  protected readonly duration = signal(0);
  protected readonly volume = signal(readVolume());
  protected readonly playError = signal('');
  protected readonly hasPrev = computed(() => this.index() > 0);
  protected readonly hasNext = computed(() => this.index() < this.queue().length - 1);

  // Biblioteca
  protected readonly tab = signal<Tab>('playlists');
  protected readonly query = signal('');
  protected readonly playlists = signal<Playlist[] | null>(null);
  protected readonly albums = signal<Album[] | null>(null);
  protected readonly moreAlbums = signal(false);
  protected readonly results = signal<SearchResult | null>(null);
  protected readonly searching = signal(false);
  protected readonly detail = signal<Detail | null>(null);
  protected readonly libError = signal('');

  protected readonly formatTime = formatTime;
  private searchTimer: ReturnType<typeof setTimeout> | undefined;
  private searchSeq = 0;
  private submitted = false;

  constructor() {
    void this.music.available().then((ok) => this.available.set(ok));
  }

  ngOnDestroy(): void {
    clearTimeout(this.searchTimer);
    this.audio()?.pause();
  }

  protected cover(coverArt: string | undefined, size = 96): string | null {
    return this.music.coverUrl(coverArt, size);
  }

  // ---- Abrir e fechar o player (a musica nao para: o <audio> fica fora da barra) -------

  protected collapse(): void {
    this.collapsed.set(true);
    // O foco vai para o botao que reabre: quem usa teclado nao se perde
    setTimeout(() => this.fabRef()?.nativeElement.focus());
  }

  protected expand(): void {
    this.collapsed.set(false);
    setTimeout(() => this.closeRef()?.nativeElement.focus());
  }

  // ---- Capa ampliada --------------------------------------------------------------------

  protected openCover(coverArt: string | undefined, alt: string): void {
    const src = this.music.coverUrl(coverArt, 800);
    const dialog = this.lightboxRef()?.nativeElement;
    if (!src || !dialog) return;
    this.bigCover.set({ src, alt });
    dialog.showModal();
  }

  // O clique no fundo chega ao proprio <dialog>; na imagem, nao fecha
  protected onLightboxClick(event: MouseEvent): void {
    const dialog = this.lightboxRef()?.nativeElement;
    if (dialog && event.target === dialog) dialog.close();
  }

  // ---- Biblioteca ----------------------------------------------------------------------

  protected openLibrary(): void {
    this.dialogRef()?.nativeElement.showModal();
    if (this.playlists() === null) void this.loadPlaylists();
    setTimeout(() => this.searchRef()?.nativeElement.focus());
  }

  protected closeLibrary(): void {
    this.dialogRef()?.nativeElement.close();
  }

  protected selectTab(tab: Tab): void {
    this.tab.set(tab);
    if (tab === 'albums' && this.albums() === null) void this.loadAlbums();
  }

  private async loadPlaylists(): Promise<void> {
    await this.guard(async () => this.playlists.set(await this.music.playlists()));
  }

  protected async loadAlbums(): Promise<void> {
    await this.guard(async () => {
      const page = await this.music.albums(this.albums()?.length ?? 0);
      this.albums.update((list) => [...(list ?? []), ...page]);
      this.moreAlbums.set(page.length === ALBUM_PAGE);
    });
  }

  protected onSearch(event: Event): void {
    const text = (event.target as HTMLInputElement).value;
    this.query.set(text);
    this.detail.set(null);
    clearTimeout(this.searchTimer);
    const query = text.trim();
    if (!query) {
      this.results.set(null);
      this.searching.set(false);
      return;
    }
    this.searching.set(true);
    // Espera a pessoa parar de digitar; so a resposta da ultima busca vale
    this.searchTimer = setTimeout(async () => {
      const seq = ++this.searchSeq;
      await this.guard(async () => {
        const result = await this.music.search(query);
        if (seq === this.searchSeq) this.results.set(result);
      });
      if (seq === this.searchSeq) this.searching.set(false);
    }, SEARCH_DELAY_MS);
  }

  // Playlists filtradas pelo texto da busca (a API nao busca playlists)
  protected readonly filteredPlaylists = computed(() => {
    const q = this.query().trim().toLocaleLowerCase();
    const list = this.playlists() ?? [];
    return q ? list.filter((p) => p.name.toLocaleLowerCase().includes(q)) : list;
  });

  protected async openPlaylist(p: Playlist): Promise<void> {
    this.detail.set({ kind: 'playlist', title: p.name, subtitle: songCount(p.songCount), coverArt: p.coverArt, songs: null });
    await this.guard(async () => {
      const songs = await this.music.playlist(p.id);
      this.detail.update((d) => (d ? { ...d, songs } : d));
    });
  }

  protected async openAlbum(a: Album): Promise<void> {
    const subtitle = [a.artist, a.year].filter(Boolean).join(' · ');
    this.detail.set({ kind: 'album', title: a.name, subtitle, coverArt: a.coverArt, songs: null });
    await this.guard(async () => {
      const songs = await this.music.album(a.id);
      this.detail.update((d) => (d ? { ...d, songs } : d));
    });
  }

  protected back(): void {
    this.detail.set(null);
  }

  private async guard(work: () => Promise<void>): Promise<void> {
    this.libError.set('');
    try {
      await work();
    } catch {
      this.libError.set('Não foi possível falar com o Navidrome.');
    }
  }

  // ---- Reproducao ----------------------------------------------------------------------

  // Toca a lista a partir de uma faixa (fecha a biblioteca)
  protected playList(songs: Song[] | null | undefined, start = 0, shuffle = false): void {
    if (!songs?.length) return;
    let list = [...songs];
    if (shuffle) {
      list = shuffled(list);
      start = 0;
    }
    this.queue.set(list);
    this.closeLibrary();
    this.playAt(start);
  }

  private playAt(i: number): void {
    const song = this.queue()[i];
    const audio = this.audio();
    if (!song || !audio) return;
    this.index.set(i);
    this.time.set(0);
    this.duration.set(song.duration);
    this.playError.set('');
    this.loading.set(true);
    this.submitted = false;
    audio.src = this.music.streamUrl(song.id);
    audio.volume = this.volume();
    audio.play().catch(() => this.loading.set(false));
    this.music.scrobble(song.id, false);
    this.updateMediaSession(song);
  }

  protected toggle(): void {
    const audio = this.audio();
    if (!audio || !this.current()) return;
    if (audio.paused) audio.play().catch(() => undefined);
    else audio.pause();
  }

  // Anterior: volta ao comeco da faixa se ja passou de 3 s (como os players comuns)
  protected prev(): void {
    const audio = this.audio();
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }
    if (this.hasPrev()) this.playAt(this.index() - 1);
  }

  protected next(): void {
    if (this.hasNext()) this.playAt(this.index() + 1);
  }

  protected seek(event: Event): void {
    const audio = this.audio();
    if (audio) audio.currentTime = Number((event.target as HTMLInputElement).value);
  }

  protected setVolume(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    this.volume.set(value);
    const audio = this.audio();
    if (audio) audio.volume = value;
    localStorage.setItem(VOLUME_KEY, String(value));
  }

  // Eventos do <audio>
  protected onPlay(): void {
    this.playing.set(true);
  }
  protected onPause(): void {
    this.playing.set(false);
  }
  protected onPlaying(): void {
    this.loading.set(false);
  }
  protected onWaiting(): void {
    this.loading.set(true);
  }
  protected onTime(): void {
    const audio = this.audio();
    if (!audio) return;
    this.time.set(audio.currentTime);
    if (Number.isFinite(audio.duration) && audio.duration > 0) this.duration.set(audio.duration);
    // Conta como ouvida depois de metade da faixa (ou 4 min), como no Last.fm
    const song = this.current();
    if (song && !this.submitted && audio.currentTime >= Math.min(this.duration() / 2, 240)) {
      this.submitted = true;
      this.music.scrobble(song.id, true);
    }
  }
  protected onEnded(): void {
    if (this.hasNext()) this.playAt(this.index() + 1);
    else this.playing.set(false);
  }
  protected onError(): void {
    if (!this.current()) return;
    this.loading.set(false);
    this.playError.set('Não foi possível tocar esta faixa.');
  }

  private audio(): HTMLAudioElement | undefined {
    return this.audioRef()?.nativeElement;
  }

  // Teclas de midia do teclado e controles da tela de bloqueio do celular
  private updateMediaSession(song: Song): void {
    if (!('mediaSession' in navigator)) return;
    const art = this.cover(song.coverArt, 512);
    navigator.mediaSession.metadata = new MediaMetadata({
      title: song.title,
      artist: song.artist,
      album: song.album,
      artwork: art ? [{ src: art, sizes: '512x512' }] : [],
    });
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', () => this.toggle()],
      ['pause', () => this.toggle()],
      ['previoustrack', () => this.prev()],
      ['nexttrack', () => this.next()],
      ['seekto', (d) => d.seekTime !== undefined && this.audio() && (this.audio()!.currentTime = d.seekTime)],
    ];
    for (const [action, handler] of handlers) {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Acao nao suportada neste navegador
      }
    }
  }
}

function readVolume(): number {
  const saved = Number(localStorage.getItem(VOLUME_KEY));
  return Number.isFinite(saved) && saved >= 0 && saved <= 1 && localStorage.getItem(VOLUME_KEY) !== null
    ? saved
    : 0.8;
}

function shuffled<T>(list: T[]): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export function songCount(n: number): string {
  return n === 1 ? '1 faixa' : `${n} faixas`;
}
