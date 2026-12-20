import {
  Component,
  computed,
  ElementRef,
  HostListener,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import {
  CdkDrag,
  CdkDragDrop,
  CdkDragHandle,
  CdkDragPlaceholder,
  CdkDropList,
  moveItemInArray,
  transferArrayItem,
} from '@angular/cdk/drag-drop';
import {
  Item,
  itemLink,
  MonitorStatus,
  Section,
  ServicesDoc,
  uniqueId,
  validate,
} from '../model/services-doc';
import { LoadWarning, ServicesStore } from '../services/services-store';
import { StatusService } from '../services/status.service';
import { iconUrl, IconsService } from '../services/icons.service';
import { CardEditorComponent, EditorResult } from './card-editor.component';
import { WidgetsComponent } from './widgets.component';
import { StatsService } from '../services/stats.service';
import { ConfirmDialogComponent } from './confirm-dialog.component';
import { ScriptsDialogComponent } from './scripts-dialog.component';
import { MusicPlayerComponent } from './music-player.component';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    CdkDropList,
    CdkDrag,
    CdkDragHandle,
    CdkDragPlaceholder,
    CardEditorComponent,
    ConfirmDialogComponent,
    ScriptsDialogComponent,
    MusicPlayerComponent,
    WidgetsComponent,
  ],
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.css'],
})
export class HomeComponent {
  private readonly store = inject(ServicesStore);
  private readonly statusService = inject(StatusService);
  private readonly iconsService = inject(IconsService);
  private readonly statsService = inject(StatsService);
  private readonly editor = viewChild.required(CardEditorComponent);
  private readonly confirmDialog = viewChild.required(ConfirmDialogComponent);
  private readonly menuToggle = viewChild<ElementRef<HTMLButtonElement>>('menuToggle');
  private readonly menuClose = viewChild<ElementRef<HTMLButtonElement>>('menuClose');

  // O documento em uso (do usuario ou o padrao) e, no modo edicao, a copia sendo editada
  protected readonly doc = signal<ServicesDoc | null>(null);
  protected readonly draft = signal<ServicesDoc | null>(null);
  protected readonly editing = computed(() => this.draft() !== null);
  protected readonly view = computed(() => this.draft() ?? this.doc());

  protected readonly warning = signal<LoadWarning>(null);
  protected readonly hasUserFile = signal(false);
  protected readonly loadError = signal('');
  protected readonly saveErrors = signal<string[]>([]);
  protected readonly saving = signal(false);
  protected readonly toast = signal('');

  protected readonly status = toSignal(this.statusService.watch(), {
    initialValue: {} as Record<string, MonitorStatus>,
  });
  protected readonly stats = toSignal(this.statsService.watch(), { initialValue: null });
  // Nomes dos monitores da status page, para o widget dizer quem caiu
  protected readonly monitorNames = signal<Record<string, string>>({});
  protected readonly icons = signal<string[]>([]);
  protected readonly monitors = signal<{ id: string; name: string }[] | null>(null);

  protected readonly dirty = computed(() => {
    const draft = this.draft();
    return draft !== null && JSON.stringify(draft) !== JSON.stringify(this.doc());
  });
  // Ids das listas de cards, para arrastar entre secoes
  protected readonly listIds = computed(() =>
    (this.view()?.sections ?? []).map((s) => this.listId(s))
  );
  protected readonly sectionOptions = computed(() =>
    (this.view()?.sections ?? []).map((s) => ({ id: s.id, title: s.title }))
  );

  private readonly host = window.location.hostname;
  // Atalhos do topo: mesmo host da pagina, porta de cada servico (tailscale serve, ver o
  // README do ServicesContainers)
  protected readonly cockpitUrl = `https://${this.host}:20930`;
  protected readonly kumaUrl = `https://${this.host}:20910`;
  protected readonly tailscaleUrl = 'https://console.tailscale.com/admin/machines';
  // Aba lateral com os botoes do topo, so usada em telas pequenas (ver home.component.css)
  protected readonly menuOpen = signal(false);
  // Card aberto no editor: secao de origem e id (null = card novo)
  private editTarget: { sectionId: string; itemId: string | null } | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly iconUrl = iconUrl;

  constructor() {
    void this.load();
    this.statusService.monitors().subscribe((list) =>
      this.monitorNames.set(Object.fromEntries((list ?? []).map((m) => [m.id, m.name])))
    );
  }

  private async load(): Promise<void> {
    try {
      const result = await this.store.load();
      this.doc.set(result.doc);
      this.warning.set(result.warning);
      this.hasUserFile.set(result.hasUserFile);
      this.loadError.set('');
      document.title = result.doc.title || 'HomePage';
    } catch {
      this.loadError.set('Não foi possível carregar a lista de serviços.');
    }
  }

  // ---- Leitura -------------------------------------------------------------------------

  protected link(item: Item): string {
    return itemLink(item, this.host);
  }

  protected monitorOf(item: Item): MonitorStatus | null {
    return item.monitor ? this.status()[item.monitor] ?? null : null;
  }

  protected statusClass(monitor: MonitorStatus): string {
    if (monitor.status === 1) return 'no-ar';
    if (monitor.status === 0) return 'caiu';
    if (monitor.status === 2) return 'pendente';
    return 'manutencao';
  }

  protected statusLabel(monitor: MonitorStatus): string {
    const estado =
      ['Fora do ar', 'No ar', 'Pendente', 'Em manutenção'][monitor.status] ?? 'Desconhecido';
    if (monitor.uptime24 === null) return estado;
    return `${estado} — ${(monitor.uptime24 * 100).toFixed(2)}% nas últimas 24h`;
  }

  protected uptimeCurto(monitor: MonitorStatus): string {
    return monitor.uptime24 === null ? '' : `${(monitor.uptime24 * 100).toFixed(1)}%`;
  }

  // Um nome errado no services.json nao deve deixar um icone quebrado no card.
  protected hideBrokenIcon(event: Event): void {
    (event.target as HTMLImageElement).style.visibility = 'hidden';
  }

  protected listId(section: Section): string {
    return `cards-${section.id}`;
  }

  // ---- Modo edicao ---------------------------------------------------------------------

  protected startEditing(): void {
    const doc = this.doc();
    if (!doc) return;
    this.draft.set(structuredClone(doc));
    this.saveErrors.set([]);
    // Listas do editor: carregadas ao entrar, para refletirem imgs/ e a status page atuais
    this.iconsService.list().subscribe((list) => this.icons.set(list));
    this.statusService.monitors().subscribe((list) => this.monitors.set(list));
  }

  protected async discard(): Promise<void> {
    if (
      this.dirty() &&
      !(await this.confirm(
        'Descartar alterações?',
        'As mudanças feitas desde que você entrou no modo edição serão perdidas.',
        'Descartar'
      ))
    ) {
      return;
    }
    this.draft.set(null);
    this.saveErrors.set([]);
  }

  protected async save(): Promise<void> {
    const draft = this.draft();
    if (!draft || this.saving()) return;
    const errors = validate(draft);
    this.saveErrors.set(errors);
    if (errors.length) return;

    this.saving.set(true);
    try {
      await this.store.save(draft);
      this.doc.set(draft);
      this.draft.set(null);
      this.hasUserFile.set(true);
      this.warning.set(null);
      this.showToast('Alterações salvas.');
    } catch (error) {
      const status = error instanceof HttpErrorResponse ? ` (HTTP ${error.status})` : '';
      this.saveErrors.set([`Não foi possível salvar${status}. Suas alterações continuam aqui.`]);
    } finally {
      this.saving.set(false);
    }
  }

  protected async restoreDefault(): Promise<void> {
    if (
      !(await this.confirm(
        'Restaurar a lista padrão?',
        'Sua lista editada será apagada e a página volta a usar a lista padrão do repositório.',
        'Restaurar padrão'
      ))
    ) {
      return;
    }
    try {
      await this.store.restore();
      this.draft.set(null);
      this.saveErrors.set([]);
      await this.load();
      this.showToast('Lista padrão restaurada.');
    } catch {
      this.saveErrors.set(['Não foi possível restaurar a lista padrão.']);
    }
  }

  // Todas as mudancas passam por aqui: a copia e clonada, alterada e reatribuida.
  private change(mutate: (doc: ServicesDoc) => void): void {
    const draft = this.draft();
    if (!draft) return;
    const next = structuredClone(draft);
    mutate(next);
    this.draft.set(next);
  }

  private takenIds(doc: ServicesDoc, kind: 'section' | 'item'): Set<string> {
    return new Set(
      kind === 'section'
        ? doc.sections.map((s) => s.id)
        : doc.sections.flatMap((s) => s.items.map((i) => i.id))
    );
  }

  // Secoes ------------------------------------------------------------------------------

  protected addSection(): void {
    let newId = '';
    this.change((doc) => {
      newId = uniqueId('nova-secao', this.takenIds(doc, 'section'));
      doc.sections.push({ id: newId, title: 'Nova seção', items: [] });
    });
    // Foco no titulo da secao nova, ja selecionado para digitar por cima
    setTimeout(() => {
      const input = document.getElementById(`section-title-${newId}`) as HTMLInputElement | null;
      input?.focus();
      input?.select();
    });
  }

  protected renameSection(index: number, event: Event): void {
    const title = (event.target as HTMLInputElement).value;
    this.change((doc) => (doc.sections[index].title = title));
  }

  protected moveSection(index: number, delta: number): void {
    this.change((doc) => moveItemInArray(doc.sections, index, index + delta));
  }

  protected removeSection(index: number): void {
    this.change((doc) => doc.sections.splice(index, 1));
  }

  protected dropSection(event: CdkDragDrop<Section[]>): void {
    this.change((doc) => moveItemInArray(doc.sections, event.previousIndex, event.currentIndex));
  }

  // Cards -------------------------------------------------------------------------------

  protected dropItem(event: CdkDragDrop<string>): void {
    this.change((doc) => {
      const from = doc.sections.find((s) => this.listId(s) === event.previousContainer.id);
      const to = doc.sections.find((s) => this.listId(s) === event.container.id);
      if (!from || !to) return;
      if (from === to) {
        moveItemInArray(to.items, event.previousIndex, event.currentIndex);
      } else {
        transferArrayItem(from.items, to.items, event.previousIndex, event.currentIndex);
      }
    });
  }

  protected moveItem(sectionIndex: number, itemIndex: number, delta: number): void {
    this.change((doc) => moveItemInArray(doc.sections[sectionIndex].items, itemIndex, itemIndex + delta));
  }

  protected openEditor(section: Section, item: Item | null): void {
    this.editTarget = { sectionId: section.id, itemId: item?.id ?? null };
    this.editor().open(item ?? { id: '', title: '' }, section.id, item === null);
  }

  protected applyEditor(result: EditorResult): void {
    const target = this.editTarget;
    if (!target) return;
    this.change((doc) => {
      const item = { ...result.item };
      const from = doc.sections.find((s) => s.id === target.sectionId);
      const to = doc.sections.find((s) => s.id === result.sectionId) ?? from;
      if (!from || !to) return;

      if (target.itemId === null) {
        item.id = uniqueId(item.title, this.takenIds(doc, 'item'));
        to.items.push(item);
        return;
      }
      const index = from.items.findIndex((i) => i.id === target.itemId);
      if (index < 0) return;
      if (from === to) {
        from.items[index] = item;
      } else {
        from.items.splice(index, 1);
        to.items.push(item);
      }
    });
    this.editTarget = null;
  }

  protected async removeEditedItem(): Promise<void> {
    const target = this.editTarget;
    if (!target || target.itemId === null) return;
    const section = this.draft()?.sections.find((s) => s.id === target.sectionId);
    const item = section?.items.find((i) => i.id === target.itemId);
    if (
      !item ||
      !(await this.confirm(
        'Apagar card?',
        `O card "${item.title}" sai da lista. A mudança só vale depois de Salvar.`,
        'Apagar'
      ))
    ) {
      return;
    }
    this.change((doc) => {
      const s = doc.sections.find((x) => x.id === target.sectionId);
      if (s) s.items = s.items.filter((i) => i.id !== target.itemId);
    });
    this.editTarget = null;
  }

  // ---- Menu de telas pequenas ----------------------------------------------------------

  protected openMenu(): void {
    this.menuOpen.set(true);
    // Foco no Fechar: quem usa teclado ou leitor de tela entra direto na aba
    setTimeout(() => this.menuClose()?.nativeElement.focus());
  }

  // devolverFoco = false quando o clique abre outra coisa (dialogo, link, modo edicao)
  protected closeMenu(devolverFoco = true): void {
    if (!this.menuOpen()) return;
    this.menuOpen.set(false);
    if (devolverFoco) this.menuToggle()?.nativeElement.focus();
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    this.closeMenu();
  }

  // ---- Utilitarios ---------------------------------------------------------------------

  private confirm(title: string, message: string, label: string): Promise<boolean> {
    return this.confirmDialog().ask(title, message, label);
  }

  private showToast(message: string): void {
    this.toast.set(message);
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(''), 3000);
  }

  // Fechar ou recarregar a aba com alteracoes nao salvas pede confirmacao do navegador
  @HostListener('window:beforeunload', ['$event'])
  protected beforeUnload(event: BeforeUnloadEvent): void {
    if (this.dirty()) event.preventDefault();
  }
}
