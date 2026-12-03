const accountRules = {
  '5401': 'product_cost',
  '5403': 'tax',
  '560101': 'sales_service',
  '560102': 'marketing',
  '560103': 'marketing',
  '560106': 'marketing',
  '560108': 'sales_service',
  '560109': 'logistics',
  '560110': 'other_sales',
  '560112': 'testing_filing',
  '560114': 'logistics',
  '560202': 'other',
  '560204': 'other',
  '560205': 'other',
  '560206': 'other',
  '560207': 'other',
  '560209': 'payroll_insurance',
  '560212': 'other',
  '560213': 'other',
  '560214': 'payroll_insurance',
  '560215': 'payroll_insurance',
  '560216': 'logistics',
  '560217': 'logistics',
  '560218': 'logistics',
  '560219': 'payroll_insurance',
  '56022001': 'other',
  '56022002': 'other',
  '56022003': 'other',
  '56022004': 'other',
  '56022005': 'other',
  '560221': 'other',
  '560222': 'other',
  '560223': 'other',
  '560301': 'finance_cost',
  '560302': 'finance_cost',
  '560303': 'finance_cost',
  '560304': 'finance_cost',
  '560305': 'finance_cost',
  '560306': 'finance_cost'
};

const clean = value => String(value ?? '').replace(/[\s\u00a0]/g, '').trim();
const number = value => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const text = String(value ?? '').replace(/[,，￥¥元]/g, '').trim();
  if (!text || text === '-' || text === '—') return 0;
  const paren = /^\(.*\)$/.test(text);
  const parsed = Number(text.replace(/[()]/g, ''));
  return Number.isFinite(parsed) ? (paren ? -parsed : parsed) : 0;
};
const rowText = row => (row || []).map(clean).join(' ');
const findRow = (rows, predicate) => rows.findIndex((row, index) => index > 0 && predicate(rowText(row)));

function detectStatementPeriod(sheets) {
  const cells = (sheets || []).flatMap(sheet => (sheet.rows || []).slice(0, 12).flat());
  for (const cell of cells) {
    const text = String(cell ?? '').trim();
    let match = text.match(/(20\d{2})\s*年\s*第?\s*(1[0-2]|0?[1-9])\s*期/);
    if (!match) match = text.match(/(20\d{2})\s*년\s*제?\s*(1[0-2]|0?[1-9])\s*기/i);
    if (match) return match[1] + '-' + String(Number(match[2])).padStart(2, '0');
    match = text.match(/(20\d{2})\s*年度/);
    if (match) return match[1] + '-12';
  }
  return null;
}

export function parseOfficialFinanceWorkbook(sheets) {
  const period = detectStatementPeriod(sheets);
  if (!period) return { items: [], checks: {}, accountTotals: {}, comparisons: {}, issues: ['未能从科目余额表表头识别会计期间（例如：2026年第10期），未进行月份归属。'], period: null, months: [] };
  const month = Number(String(period).slice(5, 7));
  const monthLabels = new Set([month + '月', month + '월']);
  const accountSheet = sheets.find(x => /科目余额表|科目余額表|계정별잔액표/i.test(clean(x.name)));
  const profitSheet = sheets.find(x => /利润表|利潤表|이윤표/i.test(clean(x.name)));
  const issues = [];
  const items = [];
  const checks = {};
  let accountDebitCol = 4;
  let accountCreditCol = 5;
  let ytdDebitCol = -1;
  let ytdCreditCol = -1;

  if (!accountSheet) issues.push('未找到科目余额表 / 계정별 잔액표工作表');

  if (profitSheet) {
    const rows = profitSheet.rows || [];
    const headerIndex = rows.findIndex(row =>
      row.some(cell => /^(項目|项目|항목)$/.test(clean(cell))) &&
      row.some(cell => /^(\d{1,2})(月|월)$/.test(clean(cell)))
    );
    if (headerIndex < 0) {
      issues.push('利润表未识别到月份列：' + month + '月');
    } else {
      const monthColumns = rows[headerIndex].map((cell,index) => {
        const match = clean(cell).match(/^(\d{1,2})(月|월)$/);
        if (!match) return null;
        const monthNumber = Number(match[1]);
        if (monthNumber < 1 || monthNumber > 12) return null;
        const monthStart = String(period).slice(0,4) + '-' + String(monthNumber).padStart(2,'0') + '-01';
        const monthEnd = new Date(Date.UTC(Number(String(period).slice(0,4)),monthNumber,0)).toISOString().slice(0,10);
        return {index,monthStart,monthEnd,monthNumber};
      }).filter(Boolean).filter(col => col.monthNumber <= month);
      const labels = [
        [['主营业务收入', '主營業務收入'], 'revenue'],
        [['主营业务成本', '主營業務成本'], 'product_cost'],
        [['主营业务税金及附加', '主營業務稅金及附加'], 'tax'],
        [['营业费用', '營業費用'], 'sales_expense_total'],
        [['管理费用', '管理費用'], 'admin_expense_total'],
        [['财务费用', '財務費用'], 'finance_cost_total'],
        [['营业利润', '營業利潤'], 'operating_profit'],
        [['利润总额', '利潤總額'], 'profit_before_tax'],
        [['所得税', '所得稅'], 'income_tax'],
        [['净利润', '淨利潤'], 'net_profit']
      ];
      const checksByMonth = {};
      for (const col of monthColumns) {
        const checksForMonth = {};
        for (const [labelsForKey, key] of labels) {
          const index = findRow(rows, text => labelsForKey.some(label => text.includes(label)));
          const cell = index >= 0 ? rows[index][col.index] : null;
          if (cell !== null && cell !== undefined && String(cell).trim() !== '') {
            checksForMonth[key] = number(cell);
          }
        }
        if (Object.keys(checksForMonth).length) checksByMonth[col.monthStart] = checksForMonth;
        if (checksForMonth.revenue !== undefined) {
          items.push({
            month_start: col.monthStart,
            source_period_start: col.monthStart,
            source_period_end: col.monthEnd,
            category: 'revenue',
            item_name: '5001 主营业务收入（ERP利润表参考）',
            amount: checksForMonth.revenue,
            amount_basis: 'official_ex_vat',
            source_row_ref: 'official_statement|' + profitSheet.name + '|month=' + col.monthStart.slice(0,7) + '|revenue'
          });
        }
        const checkLabels = {
          product_cost: '利润表核对：主营业务成本',
          tax: '利润表核对：主营业务税金及附加',
          sales_expense_total: '利润表核对：营业费用合计',
          admin_expense_total: '利润表核对：管理费用合计',
          finance_cost_total: '利润表核对：财务费用合计',
          operating_profit: '利润表核对：营业利润',
          profit_before_tax: '利润表核对：利润总额',
          income_tax: '利润表核对：所得税',
          net_profit: '利润表核对：净利润'
        };
        for (const [key, label] of Object.entries(checkLabels)) {
          if (checksForMonth[key] !== undefined) {
            items.push({
              month_start: col.monthStart,
              source_period_start: col.monthStart,
              source_period_end: col.monthEnd,
              category: 'official_check_' + key,
              item_name: label,
              amount: checksForMonth[key],
              amount_basis: key === 'tax' || key === 'income_tax' ? 'tax' : 'official_ex_vat',
              source_row_ref: 'official_statement|' + profitSheet.name + '|month=' + col.monthStart.slice(0,7) + '|check=' + key
            });
          }
        }
      }
      Object.assign(checks, checksByMonth[period + '-01'] || {});
      checks.by_month = checksByMonth;
      if (!Object.keys(checksByMonth).length) issues.push('利润表未提取到任何有效月份的金额');
    }
  }
  if (accountSheet) {
    const rows = accountSheet.rows || [];
    const headerIndex = rows.findIndex(row =>
      row.some(cell => clean(cell) === '科目编码') &&
      row.some(cell => clean(cell) === '科目名称')
    );
    if (headerIndex < 0) {
      issues.push('科目余额表未识别到“科目编码 / 科目名称”表头');
    } else {
      const header = rows[headerIndex] || [];
      const subHeader = rows[headerIndex + 1] || [];
      const combinedHeaders = header.map((cell, index) => clean(cell) + clean(subHeader[index]));
      const debitIndex = combinedHeaders.findIndex(value => value.includes('本期发生额') && value.includes('借方'));
      const creditIndex = combinedHeaders.findIndex(value => value.includes('本期发生额') && value.includes('贷方'));
      if (debitIndex >= 0) accountDebitCol = debitIndex;
      if (creditIndex >= 0) accountCreditCol = creditIndex;
      ytdDebitCol = combinedHeaders.findIndex(value => value.includes('本年累计发生额') && value.includes('借方'));
      ytdCreditCol = combinedHeaders.findIndex(value => value.includes('本年累计发生额') && value.includes('贷方'));
      const dataStart = headerIndex + 2;
      const periodEnd = new Date(Date.UTC(Number(String(period).slice(0,4)),Number(String(period).slice(5,7)),0)).toISOString().slice(0,10);
      // Expense parent accounts are the authoritative monthly totals.
      // Expense accounts are closed to profit at period end; use current-period debit as the expense amount. Child accounts remain detail only.
      const parentExpenseAccounts = {
        '5601': { category: 'sales_expense_total', label: '销售费用合计' },
        '5602': { category: 'admin_expense_total', label: '管理费用合计' },
        '5603': { category: 'finance_cost_total', label: '财务费用合计' }
      };
      for (let i = dataStart; i < rows.length; i++) {
        const row = rows[i] || [];
        const code = clean(row[0]);
        const name = String(row[1] ?? '').trim();
        if (!code || !name) continue;
        if (Object.prototype.hasOwnProperty.call(parentExpenseAccounts, code)) {
          const debit = number(row[accountDebitCol]); // 本期发生额-借方
          const credit = number(row[accountCreditCol]); // 本期发生额-贷方
          const expenseAmount = Number((debit - credit).toFixed(2));
          const parent = parentExpenseAccounts[code];
          items.push({
            month_start: period + '-01',
            source_period_start: period + '-01',
            source_period_end: periodEnd,
            category: parent.category,
            item_name: code + ' ' + (parent.label || name),
            amount: expenseAmount,
            amount_basis: 'official_ex_vat',
            source_row_ref: 'official_statement|' + accountSheet.name + '|row=' + (i + 1) + '|account=' + code + '|period_total'
          });
          if (ytdDebitCol >= 0 && ytdCreditCol >= 0) {
            const ytdAmount = Number((number(row[ytdDebitCol]) - number(row[ytdCreditCol])).toFixed(2));
            items.push({
              month_start: period + '-01',
              source_period_start: period.slice(0,4) + '-01-01',
              source_period_end: periodEnd,
              category: parent.category,
              item_name: code + ' ' + parent.label + '（本年累计发生额）',
              amount: ytdAmount,
              amount_basis: 'balance',
              source_row_ref: 'official_statement|' + accountSheet.name + '|row=' + (i + 1) + '|account=' + code + '|ytd_total'
            });
          }
        }
        if (!Object.prototype.hasOwnProperty.call(accountRules, code)) continue;
        const amount = Number(number(row[accountDebitCol]).toFixed(2));
        if (!amount) continue;
        const category = accountRules[code];
        items.push({
          month_start: period + '-01',
          source_period_start: period + '-01',
          source_period_end: periodEnd,
          category,
          item_name: code + ' ' + name,
          amount,
          amount_basis: category === 'tax' ? 'tax' : 'official_ex_vat',
          source_row_ref: 'official_statement|' + accountSheet.name + '|row=' + (i + 1) + '|account=' + code + '|detail'
        });
      }
      // Tax payable accounts are balance-sheet evidence, not P&L expenses.
      const taxLiabilityCodes = new Set(['222102', '222108', '222112', '222113', '222118', '222119']);
      for (let i = dataStart; i < rows.length; i++) {
        const row = rows[i] || [];
        const code = clean(row[0]);
        const name = String(row[1] ?? '').trim();
        if (!taxLiabilityCodes.has(code) || !name) continue;
        const closingBalance = Number((number(row[9]) - number(row[8])).toFixed(2));
        if (!closingBalance) continue;
        items.push({
          month_start: period + '-01',
          source_period_start: period + '-01',
          source_period_end: new Date(Date.UTC(Number(String(period).slice(0,4)),Number(String(period).slice(5,7)),0)).toISOString().slice(0,10),
          category: 'tax_liability',
          item_name: code + ' ' + name + '（期末应付余额）',
          amount: closingBalance,
          amount_basis: 'balance',
          source_row_ref: 'official_statement|' + accountSheet.name + '|row=' + (i + 1) + '|tax_balance=' + code
        });
      }
    }
  }

  const totals = {};
  for (const item of items) {
    if (item.category === 'revenue') continue;
    totals[item.category] = (totals[item.category] || 0) + item.amount;
  }
  const accountTotals = { product_cost: 0, tax: 0, sales_expense_total: 0, admin_expense_total: 0, finance_cost_total: 0 };
  const accountYtdTotals = { sales_expense_total: 0, admin_expense_total: 0, finance_cost_total: 0 };
  if (accountSheet) {
    const rows = accountSheet.rows || [];
    const headerIndex = rows.findIndex(row => row.some(cell => clean(cell) === '科目编码') && row.some(cell => clean(cell) === '科目名称'));
    for (let i = headerIndex + 2; i < rows.length; i++) {
      const code = clean(rows[i]?.[0]);
      const netAmount = Number((number(rows[i]?.[accountDebitCol]) - number(rows[i]?.[accountCreditCol])).toFixed(2));
      if (code === '5401') accountTotals.product_cost += netAmount;
      if (code === '5403') accountTotals.tax += netAmount;
      if (code === '5601') accountTotals.sales_expense_total += number(rows[i]?.[accountDebitCol]) - number(rows[i]?.[accountCreditCol]);
      if (code === '5602') accountTotals.admin_expense_total += number(rows[i]?.[accountDebitCol]) - number(rows[i]?.[accountCreditCol]);
      if (code === '5603') accountTotals.finance_cost_total += number(rows[i]?.[accountDebitCol]) - number(rows[i]?.[accountCreditCol]);
      if (code === '5601' && ytdDebitCol >= 0 && ytdCreditCol >= 0) accountYtdTotals.sales_expense_total += number(rows[i]?.[ytdDebitCol]) - number(rows[i]?.[ytdCreditCol]);
      if (code === '5602' && ytdDebitCol >= 0 && ytdCreditCol >= 0) accountYtdTotals.admin_expense_total += number(rows[i]?.[ytdDebitCol]) - number(rows[i]?.[ytdCreditCol]);
      if (code === '5603' && ytdDebitCol >= 0 && ytdCreditCol >= 0) accountYtdTotals.finance_cost_total += number(rows[i]?.[ytdDebitCol]) - number(rows[i]?.[ytdCreditCol]);
    }
  }
  const comparisons = {};
  for (const key of Object.keys(accountTotals)) {
    if (checks[key] !== undefined) comparisons[key] = {
      statement: checks[key],
      account_detail: accountTotals[key],
      difference: Number((accountTotals[key] - checks[key]).toFixed(2)),
      matches: Math.abs(accountTotals[key] - checks[key]) < 0.011
    };
  }

  if (!items.length) issues.push('未提取到可用于科目编码分类的财务数据');
  const months = [...new Set(items.map(item => item.month_start).filter(Boolean))].sort();
  return { items, checks, accountTotals, accountYtdTotals, comparisons, issues, period, months };
}

export const financeAccountCategories = accountRules;
