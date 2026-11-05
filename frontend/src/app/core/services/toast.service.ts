import { Injectable, signal } from '@angular/core';

export type ToastKind = 'success' | 'error' | 'info';

export interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

/**
 * Transient feedback that outlives the screen that raised it.
 *
 * Create and update screens used to confirm with an inline "saved" line that
 * vanished as soon as the user navigated away, and a failure with no screen of
 * its own - a 403 from a background call, the network dropping - showed
 * nothing at all. The service only holds the list; ToastHostComponent in the
 * app shell is what draws it.
 */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private nextId = 1;

  readonly toasts = signal<Toast[]>([]);

  success(message: string): number {
    return this.show('success', message);
  }

  error(message: string): number {
    return this.show('error', message);
  }

  info(message: string): number {
    return this.show('info', message);
  }

  show(kind: ToastKind, message: string): number {
    const id = this.nextId++;
    this.toasts.update((list) => [...list, { id, kind, message }]);
    return id;
  }

  dismiss(id: number): void {
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }

  clear(): void {
    this.toasts.set([]);
  }
}
