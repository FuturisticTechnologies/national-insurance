import { Injectable, signal } from '@angular/core';

export type ToastKind = 'success' | 'error' | 'info';

const MAX_VISIBLE = 4;

/** Errors stay longest: they are the ones somebody has to read and act on. */
const DURATION_MS: Record<ToastKind, number> = { success: 4000, info: 5000, error: 8000 };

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
  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();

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

  /** A duration of 0 keeps the toast until it is dismissed. */
  show(kind: ToastKind, message: string, durationMs = DURATION_MS[kind]): number {
    // A failing request that is retried, or several that fail together when
    // the network drops, would otherwise stack the same message four deep.
    // Repeating one just keeps the existing toast on screen a little longer.
    const existing = this.toasts().find((t) => t.kind === kind && t.message === message);
    if (existing) {
      this.schedule(existing.id, durationMs);
      return existing.id;
    }

    const id = this.nextId++;
    this.toasts.update((list) => [...list, { id, kind, message }].slice(-MAX_VISIBLE));
    this.prune();
    this.schedule(id, durationMs);
    return id;
  }

  dismiss(id: number): void {
    this.cancel(id);
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }

  clear(): void {
    this.timers.forEach((timer) => clearTimeout(timer));
    this.timers.clear();
    this.toasts.set([]);
  }

  private schedule(id: number, durationMs: number): void {
    this.cancel(id);
    if (durationMs > 0) {
      this.timers.set(
        id,
        setTimeout(() => this.dismiss(id), durationMs),
      );
    }
  }

  private cancel(id: number): void {
    const timer = this.timers.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.timers.delete(id);
    }
  }

  /** The cap drops the oldest toasts, so their timers have to go with them. */
  private prune(): void {
    const visible = new Set(this.toasts().map((t) => t.id));
    for (const id of [...this.timers.keys()]) {
      if (!visible.has(id)) {
        this.cancel(id);
      }
    }
  }
}
