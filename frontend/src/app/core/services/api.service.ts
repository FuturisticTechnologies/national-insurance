import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';

export interface HealthStatus {
  status: string;
  version: string;
  environment: string;
}

export interface MilestoneInfo {
  milestone: string;
  title: string;
  period: string;
  status: string;
}

export interface Employee {
  id: string;
  tenant_id: string;
  employee_number: string;
  first_name: string;
  last_name: string;
  email: string;
  national_insurance_number: string;
  tax_code: string;
  ni_category: string;
  is_director: boolean;
  director_ni_method: string;
  director_appointment_date: string | null;
  employment_start_date: string;
  employment_status: string;
  job_title: string | null;
  created_at: string;
  updated_at: string;
}

export interface EmployeeCreate {
  employee_number?: string | null;
  first_name: string;
  last_name: string;
  email: string;
  national_insurance_number: string;
  tax_code?: string;
  ni_category?: string;
  is_director?: boolean;
  director_ni_method?: string;
  director_appointment_date?: string | null;
  employment_start_date: string;
  employment_status?: string;
  job_title?: string | null;
}

/**
 * What an edit may change. Identity is excluded on purpose: the NI number and
 * the employee number are how HMRC matches a person across submissions, and
 * the start date anchors every year-to-date figure already calculated.
 */
export type EmployeeUpdate = Partial<
  Omit<EmployeeCreate, 'national_insurance_number' | 'employment_start_date' | 'employee_number'>
>;

export type EmploymentContractUpdate = Partial<Omit<EmploymentContractCreate, 'employee_id'>>;

export interface EmploymentContract {
  id: string;
  tenant_id: string;
  employee_id: string;
  contract_type: string;
  pay_frequency: string;
  annual_salary: string | null;
  weekly_hours: string | null;
  effective_from: string;
  effective_to: string | null;
  currency: string;
  is_primary: boolean;
  created_at: string;
  updated_at: string;
}

export interface EmploymentContractCreate {
  employee_id: string;
  contract_type?: string;
  pay_frequency?: string;
  annual_salary?: string | null;
  weekly_hours?: string | null;
  effective_from: string;
  effective_to?: string | null;
  currency?: string;
  is_primary?: boolean;
}

export interface TenantCreate {
  name: string;
  legal_name: string;
  slug: string;
  company_registration_number?: string | null;
  paye_reference?: string | null;
  accounts_office_reference?: string | null;
  default_pay_frequency?: string;
  status?: string;
}

export interface Tenant {
  id: string;
  name: string;
  legal_name: string;
  slug: string;
  company_registration_number: string | null;
  paye_reference: string | null;
  accounts_office_reference: string | null;
  default_pay_frequency: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface PayFrequency {
  code: string;
  label: string;
  periods_per_tax_year: number;
  hmrc_payment_frequency: string;
}

export interface CatalogItem {
  code: string;
  label: string;
}

export interface TaxCodeTreatment {
  code: string;
  label: string;
  description: string;
}

export interface RoleCatalogItem {
  code: string;
  name: string;
  description: string;
}

export interface PermissionCatalogItem {
  code: string;
  description: string;
}

export interface TaxYearOption {
  tax_year: number;
  label: string;
  starts_on: string;
  ends_on: string;
  /** True when the rates are a carry-forward, because HMRC has not published them. */
  provisional: boolean;
  source: string;
}

export interface PayrollFramework {
  tax_years: TaxYearOption[];
  pay_frequencies: PayFrequency[];
  contract_types: CatalogItem[];
  ni_categories: CatalogItem[];
  tax_code_treatments: TaxCodeTreatment[];
  roles: RoleCatalogItem[];
  permissions: PermissionCatalogItem[];
}

export interface PayrollAdjustment {
  employee_id: string;
  item_type: 'earning' | 'deduction';
  code: string;
  description: string;
  amount: string;
  taxable?: boolean;
  pensionable?: boolean;
  niable?: boolean;
}

export interface TaxCodeHistoryCreate {
  employee_id: string;
  tax_code: string;
  tax_basis?: 'cumulative' | 'non_cumulative';
  source?: 'manual' | 'hmrc_notice' | 'employee_create' | 'p45' | 'p46';
  notice_reference?: string | null;
  effective_from: string;
}

export interface TaxCodeHistory {
  id: string;
  tenant_id: string;
  employee_id: string;
  tax_code: string;
  tax_basis: 'cumulative' | 'non_cumulative';
  status: string;
  source: string;
  notice_reference: string | null;
  effective_from: string;
  effective_to: string | null;
  created_by_user_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface PayRunCreate {
  tax_year: number;
  period_number: number;
  pay_frequency: string;
  period_start: string;
  period_end: string;
  payment_date: string;
  employee_ids?: string[];
  adjustments?: PayrollAdjustment[];
}

export interface PayPeriod {
  id: string;
  tenant_id: string;
  tax_year: number;
  period_number: number;
  pay_frequency: string;
  period_start: string;
  period_end: string;
  payment_date: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface PayrollLineItem {
  id: string;
  item_type: string;
  code: string;
  description: string;
  amount: string;
  taxable: boolean;
  pensionable: boolean;
  niable: boolean;
  source: string;
}

export interface PayRunLine {
  id: string;
  employee_id: string;
  contract_id: string;
  employee_number: string;
  employee_name: string;
  base_salary: string;
  additional_earnings: string;
  gross_pay: string;
  taxable_pay: string;
  paye_tax: string;
  tax_code: string;
  tax_basis: string;
  tax_allowance: string;
  tax_due_to_date: string;
  tax_paid_to_date: string;
  ni_category: string;
  niable_pay: string;
  employee_ni: string;
  employer_ni: string;
  ni_calculation_basis: string;
  ni_primary_threshold: string;
  ni_secondary_threshold: string;
  ni_upper_earnings_limit: string;
  employee_ni_due_to_date: string;
  employee_ni_paid_to_date: string;
  employer_ni_due_to_date: string;
  employer_ni_paid_to_date: string;
  total_deductions: string;
  net_pay: string;
  currency: string;
  items: PayrollLineItem[];
}

export interface PayrollLedgerEntry {
  id: string;
  pay_run_id: string;
  sequence_number: number;
  entry_type: string;
  payload_hash: string;
  previous_hash: string | null;
  entry_hash: string;
  created_at: string;
}

export interface PayRunSummary {
  id: string;
  tenant_id: string;
  pay_period_id: string;
  status: string;
  employee_count: number;
  gross_earnings: string;
  total_paye_tax: string;
  total_employee_ni: string;
  total_employer_ni: string;
  employer_payroll_cost: string;
  total_deductions: string;
  net_pay: string;
  currency: string;
  calculation_version: string;
  calculated_at: string;
  ledger_entry_hash: string | null;
  created_at: string;
  updated_at: string;
}

export interface PayRun extends PayRunSummary {
  pay_period: PayPeriod;
  lines: PayRunLine[];
  ledger_entries: PayrollLedgerEntry[];
}

/**
 * Thin wrapper around HttpClient for the backend API.
 *
 * Feature modules keep state locally for now; the service gives the Angular
 * shell a typed contract over the FastAPI BFF surface.
 */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBaseUrl;

  health(): Observable<HealthStatus> {
    return this.http.get<HealthStatus>(`${this.base}/health`);
  }

  milestone(): Observable<MilestoneInfo> {
    return this.http.get<MilestoneInfo>(`${this.base}/meta/milestone`);
  }

  /**
   * The API pages at 100 by default and the demo workforce is larger than
   * that, so a screen that wants "all employees" has to say how many. Left at
   * the default, the employee list silently stopped at 100 of 103 - the sort
   * of wrong that looks right.
   *
   * The Employees screen pages through the list with limit and offset; other
   * screens only need the whole workforce for a dropdown and keep the default.
   */
  listEmployees(limit = 500, offset = 0): Observable<Employee[]> {
    return this.http.get<Employee[]>(`${this.base}/employees?limit=${limit}&offset=${offset}`);
  }

  listTenants(): Observable<Tenant[]> {
    return this.http.get<Tenant[]>(`${this.base}/tenants`);
  }

  getEmployee(id: string): Observable<Employee> {
    return this.http.get<Employee>(`${this.base}/employees/${id}`);
  }

  createEmployee(payload: EmployeeCreate, idempotencyKey: string): Observable<Employee> {
    return this.http.post<Employee>(`${this.base}/employees`, payload, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  listContracts(employeeId?: string, limit = 500): Observable<EmploymentContract[]> {
    const employee = employeeId ? `&employee_id=${employeeId}` : '';
    return this.http.get<EmploymentContract[]>(
      `${this.base}/employment-contracts?limit=${limit}${employee}`,
    );
  }

  createContract(
    payload: EmploymentContractCreate,
    idempotencyKey: string,
  ): Observable<EmploymentContract> {
    return this.http.post<EmploymentContract>(`${this.base}/employment-contracts`, payload, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  updateEmployee(id: string, changes: EmployeeUpdate): Observable<Employee> {
    return this.http.patch<Employee>(`${this.base}/employees/${id}`, changes);
  }

  updateContract(
    id: string,
    changes: EmploymentContractUpdate,
  ): Observable<EmploymentContract> {
    return this.http.patch<EmploymentContract>(`${this.base}/employment-contracts/${id}`, changes);
  }

  createTenant(payload: TenantCreate, idempotencyKey: string): Observable<Tenant> {
    return this.http.post<Tenant>(`${this.base}/tenants`, payload, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  framework(): Observable<PayrollFramework> {
    return this.http.get<PayrollFramework>(`${this.base}/framework`);
  }

  listPayRuns(): Observable<PayRunSummary[]> {
    return this.http.get<PayRunSummary[]>(`${this.base}/pay-runs`);
  }

  getPayRun(id: string): Observable<PayRun> {
    return this.http.get<PayRun>(`${this.base}/pay-runs/${id}`);
  }

  listTaxCodeHistory(employeeId?: string, limit = 500): Observable<TaxCodeHistory[]> {
    const employee = employeeId ? `&employee_id=${employeeId}` : '';
    return this.http.get<TaxCodeHistory[]>(
      `${this.base}/tax-code-history?limit=${limit}${employee}`,
    );
  }

  createTaxCodeHistory(
    payload: TaxCodeHistoryCreate,
    idempotencyKey: string,
  ): Observable<TaxCodeHistory> {
    return this.http.post<TaxCodeHistory>(`${this.base}/tax-code-history`, payload, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  createPayRun(payload: PayRunCreate, idempotencyKey: string): Observable<PayRun> {
    return this.http.post<PayRun>(`${this.base}/pay-runs`, payload, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }
}
