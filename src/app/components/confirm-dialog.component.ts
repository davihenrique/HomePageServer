import { Component, ElementRef, signal, viewChild } from '@angular/core';

// Confirmacao das acoes destrutivas (apagar, descartar, restaurar). <dialog> nativo: o
// navegador prende o foco dentro dele e fecha com Esc (que conta como "cancelar").
@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  template: `
    <dialog #dialog class="dialog confirm" (close)="finish()" aria-labelledby="confirm-title">
      <h2 id="confirm-title">{{ title() }}</h2>
      <p>{{ message() }}</p>
      <div class="dialog-actions">
        <button type="button" class="btn" (click)="dialog.close('cancel')">Cancelar</button>
        <button type="button" class="btn danger" (click)="dialog.close('ok')">
          {{ confirmLabel() }}
        </button>
      </div>
    </dialog>
  `,
})
export class ConfirmDialogComponent {
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  protected readonly title = signal('');
  protected readonly message = signal('');
  protected readonly confirmLabel = signal('Confirmar');
  private resolve: ((ok: boolean) => void) | null = null;

  ask(title: string, message: string, confirmLabel: string): Promise<boolean> {
    this.title.set(title);
    this.message.set(message);
    this.confirmLabel.set(confirmLabel);
    const dialog = this.dialog().nativeElement;
    dialog.returnValue = '';
    dialog.showModal();
    return new Promise((resolve) => (this.resolve = resolve));
  }

  protected finish(): void {
    this.resolve?.(this.dialog().nativeElement.returnValue === 'ok');
    this.resolve = null;
  }
}
