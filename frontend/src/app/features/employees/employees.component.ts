import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';

import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, of, switchMap, tap } from 'rxjs';

import { ApiService, Employee } from '../../core/services/api.service';
import { describeError } from '../../shared/api-error';
import { PF_PAGE_STYLES } from '../../shared/page-styles';
import { PaginationComponent } from '../../shared/pagination.component';
import { PF_STATE_BLOCKS } from '../../shared/state-blocks.component';
import { SortState, matchesQuery, nextSort, sortRows } from '../../shared/table-sort';
import { enumLabel, formatDate } from '../../shared/uk-formats';

interface Column {
  key: string;
  label: string;
}

const COLUMNS: Column[] = [
  { key: 'name', label: 'Employee' },
  { key: 'email', label: 'Email' },
  { key: 'number', label: 'Employee no.' },
  { key: 'ni', label: 'NI' },
  { key: 'tax', label: 'Tax' },
  { key: 'director', label: 'Director NI' },
  { key: 'status', label: 'Status' },
  { key: 'start', label: 'Start date' },
  { key: 'role', label: 'Role' },
];

const PAGE_SIZES = [25, 50, 100];
const DEFAULT_PAGE_SIZE = 25;

// The URL is user-editable, so ?page=abc or ?size=7 must not reach the API.
function parsePage(value: string | null): number {
  const page = Math.floor(Number(value));
  return Number.isFinite(page) && page >= 1 ? page : 1;
}

function parsePageSize(value: string | null): number {
  const size = Number(value);
  return PAGE_SIZES.includes(size) ? size : DEFAULT_PAGE_SIZE;
}

function sortValue(e: Employee, key: string): unknown {
  switch (key) {
    case 'name':
      return `${e.last_name} ${e.first_name}`;
    case 'email':
      return e.email;
    case 'number':
      return e.employee_number;
    case 'ni':
      return e.national_insurance_number;
    case 'tax':
      return e.tax_code;
    case 'director':
      return e.is_director ? 1 : 0;
    case 'status':
      return e.employment_status;
    case 'start':
      return e.employment_start_date;
    case 'role':
      return e.job_title;
    default:
      return null;
  }
}

@Component({
  selector: 'pf-employees',
  standalone: true,
  imports: [CommonModule, RouterLink, PaginationComponent, ...PF_STATE_BLOCKS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="pf-page">
      <header class="pf-page__header">
        <div>
          <h1>Employees</h1>
          <p class="pf-muted">
            Employee records with tenant scope, NI category, director NI and PAYE state.
          </p>
        </div>
        <a routerLink="/employees/new" class="pf-button">New employee</a>
      </header>

      @if (loading()) {
        <pf-loading label="Loading employees..." />
      } @else if (error()) {
        <pf-error-banner
          title="Could not load employees"
          [message]="error()!"
          (retry)="retry()"
        />
      } @else if (employees().length === 0 && offset() === 0) {
        <div class="pf-empty">
          <p>No employees yet.</p>
          <p class="pf-muted">
            Contracts, tax codes and pay runs all hang off an employee, so this is the place to
            start.
          </p>
          <p><a routerLink="/employees/new" class="pf-button">Create the first employee</a></p>
        </div>
      } @else {
        <div class="pf-toolbar">
          <div class="pf-field pf-toolbar__search">
            <label for="emp-search">Search</label>
            <input
              id="emp-search"
              type="search"
              placeholder="Name, email, employee no. or NI number"
              [value]="query()"
              (input)="onSearch($event)"
            />
          </div>

          <div class="pf-field">
            <label for="emp-status">Status</label>
            <select id="emp-status" (change)="onStatus($event)">
              <option value="" [selected]="status() === ''">All</option>
              @for (s of statuses(); track s) {
                <option [value]="s" [selected]="s === status()">{{ enumLabel(s) }}</option>
              }
            </select>
          </div>

          <div class="pf-field">
            <label for="emp-director">Directors</label>
            <select id="emp-director" (change)="onDirector($event)">
              <option value="" [selected]="director() === ''">Everyone</option>
              <option value="yes" [selected]="director() === 'yes'">Directors only</option>
              <option value="no" [selected]="director() === 'no'">Not directors</option>
            </select>
          </div>

          @if (filtering()) {
            <button type="button" class="pf-button pf-button--ghost" (click)="clearFilters()">
              Clear filters
            </button>
          }

          <p class="pf-muted pf-toolbar__count" aria-live="polite">
            {{ visible().length }} of {{ employees().length }} employees on this page
          </p>
        </div>

        <div class="pf-table-wrap" [class.pf-table-wrap--busy]="busy()">
          <table class="pf-table">
            <thead>
              <tr>
                @for (c of columns; track c.key) {
                  <th [attr.aria-sort]="ariaSort(c.key)">
                    <button type="button" class="pf-sort" (click)="toggleSort(c.key)">
                      {{ c.label }}
                      <span class="pf-sort__icon" aria-hidden="true">{{ sortIcon(c.key) }}</span>
                    </button>
                  </th>
                }
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (e of visible(); track e.id) {
                <tr>
                  <td>
                    <a [routerLink]="['/employees', e.id]" class="pf-link">
                      {{ e.first_name }} {{ e.last_name }}
                    </a>
                  </td>
                  <td>{{ e.email }}</td>
                  <td><code>{{ e.employee_number }}</code></td>
                  <td><code>{{ e.national_insurance_number }} / {{ e.ni_category }}</code></td>
                  <td><code>{{ e.tax_code }}</code></td>
                  <td>
                    @if (e.is_director) {
                      {{ enumLabel(e.director_ni_method) }} from
                      {{ formatDate(e.director_appointment_date) }}
                    } @else {
                      -
                    }
                  </td>
                  <td>{{ enumLabel(e.employment_status) }}</td>
                  <td>{{ formatDate(e.employment_start_date) }}</td>
                  <td>{{ e.job_title ?? '-' }}</td>
                  <td>
                    <a [routerLink]="['/employees', e.id, 'edit']" class="pf-link">Edit</a>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        @if (visible().length === 0) {
          <div class="pf-empty">
            @if (offset() > 0 && employees().length === 0) {
              <p>There are no employees on this page.</p>
            } @else {
              <p>No employees match the current search and filters.</p>
            }
          </div>
        }

        <pf-pagination
          [offset]="offset()"
          [pageSize]="pageSize()"
          [count]="employees().length"
          [hasMore]="hasMore()"
          [pageSizes]="pageSizes"
          (pageChange)="goToOffset($event)"
          (pageSizeChange)="setPageSize($event)"
        />
      }
    </section>
  `,
  styles: [
    PF_PAGE_STYLES,
    `
      .pf-page {
        max-width: 1180px;
      }

      h1 {
        margin: 0 0 4px;
      }

      .pf-muted {
        color: var(--pf-color-ink-muted);
        margin: 0;
      }

      .pf-error {
        color: var(--pf-color-danger);
      }

      .pf-empty {
        margin-top: 24px;
        padding: 24px;
        background: var(--pf-color-surface);
        border: 1px dashed var(--pf-color-border);
        border-radius: var(--pf-radius);
      }

      .pf-table-wrap {
        margin-top: 24px;
        overflow-x: auto;
        background: var(--pf-color-surface);
        box-shadow: var(--pf-shadow);
        border-radius: var(--pf-radius);
      }

      .pf-table-wrap--busy {
        opacity: 0.6;
        transition: opacity 0.15s;
      }

      .pf-table {
        min-width: 1060px;
        width: 100%;
        border-collapse: collapse;

        th,
        td {
          padding: 12px 14px;
          text-align: left;
          border-bottom: 1px solid var(--pf-color-border);
          font-size: 14px;
          white-space: nowrap;
        }

        th {
          background: #f1f5f9;
          font-weight: 600;
          font-size: 12px;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: var(--pf-color-ink-muted);
        }

        tbody tr:last-child td {
          border-bottom: none;
        }
      }
    `,
  ],
})
export class EmployeesComponent {
  private readonly api = inject(ApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly columns = COLUMNS;
  readonly pageSizes = PAGE_SIZES;
  readonly formatDate = formatDate;
  readonly enumLabel = enumLabel;
  readonly employees = signal<Employee[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  // The query string is the single source of truth for the view, so a shared
  // link or a refresh lands on the same filtered, sorted list.
  private readonly params = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  readonly query = computed(() => this.params().get('q') ?? '');
  readonly status = computed(() => this.params().get('status') ?? '');
  readonly director = computed(() => this.params().get('director') ?? '');
  readonly sort = computed<SortState | null>(() => {
    const key = this.params().get('sort');
    if (!key || !COLUMNS.some((c) => c.key === key)) {
      return null;
    }
    return { key, direction: this.params().get('dir') === 'desc' ? 'desc' : 'asc' };
  });

  readonly pageSize = computed(() => parsePageSize(this.params().get('size')));
  readonly page = computed(() => parsePage(this.params().get('page')));
  readonly offset = computed(() => (this.page() - 1) * this.pageSize());
  readonly hasMore = signal(false);
  readonly busy = signal(false);
  private readonly reloadTick = signal(0);

  readonly statuses = computed(() =>
    [...new Set(this.employees().map((e) => e.employment_status))].sort(),
  );

  readonly filtering = computed(
    () => this.query().trim() !== '' || this.status() !== '' || this.director() !== '',
  );

  readonly visible = computed(() => {
    const query = this.query();
    const status = this.status();
    const director = this.director();
    const filtered = this.employees().filter(
      (e) =>
        (!status || e.employment_status === status) &&
        (director === '' || (director === 'yes') === e.is_director) &&
        matchesQuery(query, [
          `${e.first_name} ${e.last_name}`,
          e.email,
          e.employee_number,
          e.national_insurance_number,
        ]),
    );
    return sortRows(filtered, this.sort(), sortValue);
  });

  constructor() {
    // Reload whenever the page or the page size in the URL changes. One row
    // more than a page is requested: the API returns a bare array with no
    // total, so the extra row is how the screen learns there is a next page.
    toObservable(
      computed(() => ({ offset: this.offset(), size: this.pageSize(), tick: this.reloadTick() })),
    )
      .pipe(
        tap(() => this.busy.set(true)),
        switchMap(({ offset, size }) =>
          this.api.listEmployees(size + 1, offset).pipe(
            tap((list) => {
              this.employees.set(list.slice(0, size));
              this.hasMore.set(list.length > size);
              this.error.set(null);
            }),
            catchError((err) => {
              this.error.set(describeError(err));
              return of([]);
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.loading.set(false);
        this.busy.set(false);
      });
  }

  /** Retry after a failed load: the tick makes the load pipeline run again. */
  retry(): void {
    this.error.set(null);
    this.loading.set(true);
    this.reloadTick.update((n) => n + 1);
  }

  onSearch(event: Event): void {
    this.update({ q: (event.target as HTMLInputElement).value || null });
  }

  onStatus(event: Event): void {
    this.update({ status: (event.target as HTMLSelectElement).value || null });
  }

  onDirector(event: Event): void {
    this.update({ director: (event.target as HTMLSelectElement).value || null });
  }

  goToOffset(offset: number): void {
    const page = Math.floor(offset / this.pageSize()) + 1;
    this.update({ page: page > 1 ? String(page) : null });
  }

  setPageSize(size: number): void {
    // A new size changes what "page 3" means, so go back to the first page.
    this.update({ size: size === DEFAULT_PAGE_SIZE ? null : String(size), page: null });
  }

  clearFilters(): void {
    this.update({ q: null, status: null, director: null });
  }

  toggleSort(key: string): void {
    const next = nextSort(this.sort(), key);
    this.update({ sort: next?.key ?? null, dir: next?.direction ?? null });
  }

  ariaSort(key: string): 'ascending' | 'descending' | 'none' {
    const sort = this.sort();
    if (sort?.key !== key) {
      return 'none';
    }
    return sort.direction === 'asc' ? 'ascending' : 'descending';
  }

  sortIcon(key: string): string {
    const sort = this.sort();
    if (sort?.key !== key) {
      return '↕';
    }
    return sort.direction === 'asc' ? '▲' : '▼';
  }

  private update(changes: Record<string, string | null>): void {
    // replaceUrl keeps every keystroke out of the back-button history.
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: changes,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}
