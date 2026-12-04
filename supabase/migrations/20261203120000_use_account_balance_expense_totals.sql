-- Allow the three authoritative parent-account expense totals parsed from 科目余额表.
-- This expands only the category allowlist; no finance rows or access policies are changed.
alter table public.finance_monthly_items
  drop constraint if exists finance_monthly_items_category_check;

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
    'sales_expense_total',
    'admin_expense_total',
    'finance_cost_total',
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