import { Routes } from '@angular/router';

import { authGuard } from './core/guards/auth.guard';

export const appRoutes: Routes = [
  {
    path: 'login',
    loadComponent: () =>
      import('./features/login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: '',
    pathMatch: 'full',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent),
  },
  {
    path: 'organisation',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/organisation/organisation.component').then((m) => m.OrganisationComponent),
  },
  {
    path: 'employees',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/employees/employees.component').then((m) => m.EmployeesComponent),
  },
  // Before 'employees/:id', or "new" is read as an employee id and the detail
  // screen asks the API for an employee called new.
  {
    path: 'employees/new',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/employees/employee-form.component').then((m) => m.EmployeeFormComponent),
  },
  {
    path: 'employees/:id',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/employees/employee-detail.component').then(
        (m) => m.EmployeeDetailComponent,
      ),
  },
  {
    path: 'contracts',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/contracts/contracts.component').then((m) => m.ContractsComponent),
  },
  {
    path: 'tax-codes',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/tax-codes/tax-codes.component').then((m) => m.TaxCodesComponent),
  },
  {
    path: 'framework',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/framework/framework.component').then((m) => m.FrameworkComponent),
  },
  {
    path: 'pay-runs',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/pay-runs/pay-runs.component').then((m) => m.PayRunsComponent),
  },
  {
    path: 'health',
    loadComponent: () =>
      import('./features/health/health.component').then((m) => m.HealthComponent),
  },
  { path: '**', redirectTo: '' },
];
