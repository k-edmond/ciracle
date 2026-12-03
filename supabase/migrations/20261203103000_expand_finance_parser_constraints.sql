-- Finance parser values must be accepted by the finance ledger.
-- Existing rows and role/RLS policies are unchanged.
alter table public.finance_monthly_items
  drop constraint if exists finance_monthly_items_category_check,
  drop constraint if exists finance_monthly_items_amount_basis_check,
  drop constraint if exists finance_monthly_items_source_type_check;

alter table public.finance_monthly_items
  add constraint finance_monthly_items_category_check
  check (category = any (array[
    'revenue',
    'product_cost',
    'logistics',
    'marketing',
    'reimbursement',
    'testing_filing',
    'payroll_insurance',
    'other',
    'tax',
    'adjustment',
    'sales_vat',
    'internal_check_revenue',
    'sales_service',
    'other_sales',
    'finance_cost',
    'tax_surcharge',
    'income_tax',
    'tax_liability',
    'official_check_product_cost',
    'official_check_tax',
    'official_check_sales_expense_total',
    'official_check_admin_expense_total',
    'official_check_finance_cost_total',
    'official_check_operating_profit',
    'official_check_profit_before_tax',
    'official_check_income_tax',
    'official_check_net_profit'
  ]::text[]));

alter table public.finance_monthly_items
  add constraint finance_monthly_items_amount_basis_check
  check (amount_basis = any (array[
    'ex_vat',
    'incl_vat',
    'vat',
    'unknown',
    'official_ex_vat',
    'tax',
    'balance'
  ]::text[]));

alter table public.finance_monthly_items
  add constraint finance_monthly_items_source_type_check
  check (source_type = any (array[
    'raw_data',
    'manual_statement',
    'derived',
    'official_statement'
  ]::text[]));
