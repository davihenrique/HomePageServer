import { Component, computed, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { Item } from '../model/services-doc';
import { iconUrl } from '../services/icons.service';

export interface EditorResult {
  item: Item;
  sectionId: string;
}

type AddressMode = 'url' | 'port';

// Editor de um card, num <dialog> modal. Trabalha numa copia: nada muda na pagina ate
// "Aplicar", e "Cancelar"/Esc descartam a copia.
@Component({
  selector: 'app-card-editor',
  standalone: true,
  templateUrl: './card-editor.component.html',
  styleUrls: ['./card-editor.component.css'],
})
export class CardEditorComponent {
  readonly sections = input.required<{ id: string; title: string }[]>();
  readonly icons = input.required<string[]>();
  // null: o Kuma nao respondeu, e o monitor vira campo de texto
  readonly monitors = input.required<{ id: string; name: string }[] | null>();

  readonly applied = output<EditorResult>();
  readonly removed = output<void>();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly isNew = signal(false);
  protected readonly title = signal('');
  protected readonly description = signal('');
  protected readonly icon = signal('');
  protected readonly mode = signal<AddressMode>('url');
  protected readonly url = signal('');
  protected readonly port = signal('');
  protected readonly https = signal(false);
  protected readonly monitor = signal('');
  protected readonly sectionId = signal('');
  protected readonly submitted = signal(false);
  private itemId = '';

  protected readonly iconUrl = iconUrl;

  protected readonly titleError = computed(() =>
    this.title().trim() ? '' : 'Informe um título.'
  );
  protected readonly addressError = computed(() => {
    if (this.mode() === 'url') {
      return /^https?:\/\/\S+$/.test(this.url().trim())
        ? ''
        : 'A URL precisa começar com http:// ou https://.';
    }
    const port = this.port().trim();
    return /^\d+$/.test(port) && +port >= 1 && +port <= 65535
      ? ''
      : 'A porta precisa ser um número entre 1 e 65535.';
  });
  // O icone atual continua na grade mesmo que nao esteja em imgs/ (URL, arquivo removido)
  protected readonly iconChoices = computed(() => {
    const list = this.icons();
    const current = this.icon();
    return current && !list.includes(current) ? [current, ...list] : list;
  });
  // Um monitor salvo que nao esta mais na status page continua escolhivel
  protected readonly monitorChoices = computed(() => {
    const list = this.monitors() ?? [];
    const current = this.monitor();
    return current && !list.some((m) => m.id === current)
      ? [{ id: current, name: `Monitor ${current} (fora da status page)` }, ...list]
      : list;
  });

  open(item: Item, sectionId: string, isNew: boolean): void {
    this.itemId = item.id;
    this.isNew.set(isNew);
    this.title.set(item.title);
    this.description.set(item.description ?? '');
    this.icon.set(item.icon ?? '');
    this.mode.set(item.url || !item.port ? 'url' : 'port');
    this.url.set(item.url ?? '');
    this.port.set(item.port ?? '');
    this.https.set(!!item.https);
    this.monitor.set(item.monitor ?? '');
    this.sectionId.set(sectionId);
    this.submitted.set(false);
    this.dialog().nativeElement.showModal();
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected apply(): void {
    this.submitted.set(true);
    if (this.titleError() || this.addressError()) return;

    const item: Item = { id: this.itemId, title: this.title().trim() };
    if (this.description().trim()) item.description = this.description().trim();
    if (this.icon()) item.icon = this.icon();
    if (this.mode() === 'url') {
      item.url = this.url().trim();
    } else {
      item.port = this.port().trim();
      if (this.https()) item.https = true;
    }
    if (this.monitor().trim()) item.monitor = this.monitor().trim();

    this.applied.emit({ item, sectionId: this.sectionId() });
    this.dialog().nativeElement.close();
  }

  protected remove(): void {
    this.dialog().nativeElement.close();
    this.removed.emit();
  }

  protected cancel(): void {
    this.dialog().nativeElement.close();
  }
}
