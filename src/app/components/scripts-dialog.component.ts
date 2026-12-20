import { Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { ScriptInfo, ScriptsService } from '../services/scripts.service';

type RunState = 'idle' | 'running' | 'ok' | 'failed';

// Botao Rodar Script: lista os scripts do servidor (homepage/scripts/ do ServicesContainers),
// roda o escolhido e mostra a saida ao vivo. Fechar o modal nao para o script: a saida
// continua chegando e aparece de novo ao reabrir.
@Component({
  selector: 'app-scripts-dialog',
  standalone: true,
  templateUrl: './scripts-dialog.component.html',
  styleUrls: ['./scripts-dialog.component.css'],
})
export class ScriptsDialogComponent {
  private readonly scripts = inject(ScriptsService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly outputEl = viewChild<ElementRef<HTMLPreElement>>('outputBox');

  protected readonly list = signal<ScriptInfo[] | null>(null);
  protected readonly listError = signal('');
  protected readonly selected = signal('');
  protected readonly args = signal('');

  protected readonly state = signal<RunState>('idle');
  protected readonly running = computed(() => this.state() === 'running');
  protected readonly ranName = signal('');
  protected readonly output = signal('');
  protected readonly result = signal('');

  open(): void {
    this.dialog().nativeElement.showModal();
    // Lista recarregada a cada abertura: reflete o ultimo deploy
    if (!this.running()) void this.load();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  private async load(): Promise<void> {
    this.listError.set('');
    try {
      const list = await this.scripts.list();
      this.list.set(list);
      if (!list.some((s) => s.name === this.selected())) this.selected.set(list[0]?.name ?? '');
    } catch {
      this.list.set(null);
      this.listError.set('Não foi possível carregar a lista de scripts.');
    }
  }

  protected select(name: string): void {
    if (this.running() || name === this.selected()) return;
    this.selected.set(name);
    this.args.set('');
  }

  protected async run(): Promise<void> {
    const name = this.selected();
    if (!name || this.running()) return;
    this.state.set('running');
    this.ranName.set(name);
    this.output.set('');
    this.result.set('');
    try {
      const code = await this.scripts.run(name, this.args().trim(), (text) => this.append(text));
      this.state.set(code === 0 ? 'ok' : 'failed');
      this.result.set(code === 0 ? 'Concluído.' : `Terminou com erro (código ${code}).`);
    } catch (error) {
      this.state.set('failed');
      this.result.set(error instanceof Error ? error.message : 'Não foi possível rodar o script.');
    }
  }

  private append(text: string): void {
    const el = this.outputEl()?.nativeElement;
    // Segue o fim da saida so se o usuario ja estava no fim (nao puxa quem rolou para cima)
    const atBottom = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 24;
    this.output.update((current) => current + text);
    if (atBottom) {
      setTimeout(() => {
        const pre = this.outputEl()?.nativeElement;
        if (pre) pre.scrollTop = pre.scrollHeight;
      });
    }
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
}
