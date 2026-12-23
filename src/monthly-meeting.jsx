import React, { useEffect, useMemo, useState } from 'react';
import { LEGACY_MONTHS, LEGACY_PLATFORM_COSTS } from './data/legacy-november-report.js';
import {
  ResponsiveContainer, BarChart, Bar, ComposedChart, LineChart, Line, XAxis, YAxis,
  CartesianGrid, Tooltip, Legend
} from 'recharts';

const PLATFORMS = [
  { key: 'tmall', label: '天猫', ko: '티몰' },
  { key: 'jd', label: '京东', ko: '징둥' },
  { key: 'douyin', label: '抖音', ko: '더우인' },
  { key: 'xhs', label: '小红书', ko: '샤오홍슈' }
];
const MONEY = v => '¥' + Number(v || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const NUMBER = v => Number(v || 0).toLocaleString('zh-CN', { maximumFractionDigits: 0 });
const pct = v => v === null || !Number.isFinite(v) ? '—' : (v > 0 ? '+' : '') + v.toFixed(1) + '%';
const sum = (rows, key) => (rows || []).reduce((n, r) => n + Number(r[key] || 0), 0);
const monthLabel = m => m ? m.slice(0, 4) + '年' + Number(m.slice(5, 7)) + '月' : '—';
const previousMonth = month => {
  const d = new Date(month + 'T00:00:00');
  d.setMonth(d.getMonth() - 1);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01';
};
const monthEnd = month => {
  const d = new Date(month + 'T00:00:00');
  d.setMonth(d.getMonth() + 1, 0);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};
const changeRate = (current, previous) => current == null || previous == null || Number(previous) === 0 ? null : (Number(current) - Number(previous)) / Math.abs(Number(previous)) * 100;
const safeMonth = value => String(value || '').slice(0, 7);

function Kpi({ label, value, hint, change, tone }) {
  return <div className="mm-kpi">
    <div className="mm-kpi-label">{label}</div>
    <div className="mm-kpi-value">{value}</div>
    <div className="mm-kpi-foot">
      <span>{hint || ''}</span>
      {change !== undefined && <span className={'mm-change ' + (tone || (change > 0 ? 'up' : change < 0 ? 'down' : 'flat'))}>{change === null ? '전월 데이터 없음' : pct(change)}</span>}
    </div>
  </div>;
}

function Panel({ title, sub, right, children, className = '' }) {
  return <section className={'mm-panel ' + className}>
    <div className="mm-panel-head">
      <div><h3>{title}</h3>{sub && <p>{sub}</p>}</div>
      {right && <div className="mm-panel-right">{right}</div>}
    </div>
    {children}
  </section>;
}

export default function MonthlyMeetingReport({ supabase, session, membership, lang = 'zh', displayCompanyName, productNameFor, productSpecFor, legacyReportMode = false }) {
  const ko = lang === 'ko';
  const tr = (zh, kr) => ko ? kr : zh;
  const canEdit = !legacyReportMode && ['admin', 'editor'].includes(membership?.role);
  const [overview, setOverview] = useState({ sales: [], profit: [], expenses: [] });
  const [inventoryRows, setInventoryRows] = useState([]);
  const [inventoryAsOfDate, setInventoryAsOfDate] = useState('');
  const [platformExpenses, setPlatformExpenses] = useState([]);
  const [contents, setContents] = useState([]);
  const [month, setMonth] = useState('2026-11-01');
  const [selectedProduct, setSelectedProduct] = useState('');
  const [productMetric, setProductMetric] = useState('margin');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let alive = true;
    async function load() {
      setLoading(true);
      setError('');
      const results = await Promise.all([
        supabase.rpc('get_management_overview_data'),
        supabase.from('monthly_meeting_content').select('month_start,content,updated_at').order('month_start'),
        supabase.rpc('get_management_platform_expenses')
      ]);
      if (!alive) return;
      const failed = results.find(x => x.error);
      if (failed) {
        setError(failed.error.message || tr('读取月度会议资料失败', '월간회의 자료를 불러오지 못했습니다.'));
        setLoading(false);
        return;
      }
      const data = results[0].data || {};
      const liveSales = (data.sales || []).map(x => ({ ...x, amount: Number(x.amount || 0), qty: Number(x.qty || 0), month: safeMonth(x.sale_date) }));
      const liveProfit = (data.profit || []).map(x => ({ ...x, revenue: Number(x.revenue || 0), cost: Number(x.cost || 0), gross: Number(x.gross || 0), qty: Number(x.qty || 0), month: safeMonth(x.sale_date) }));
      const legacySales = LEGACY_MONTHS.map(x => ({ sale_date: x.month + '-01', month: x.month, customer: '历史手动汇总', amount: x.actual, qty: 0 }));
      const legacyProfit = LEGACY_MONTHS.map(x => ({ sale_date: x.month + '-01', month: x.month, customer: '历史手动汇总', revenue: x.actual, cost: x.cogs, gross: x.actual - x.cogs, qty: 0 }));
      setOverview({
        sales: legacyReportMode ? [...legacySales, ...liveSales.filter(x => x.month === '2026-11')] : liveSales,
        profit: legacyReportMode ? [...legacyProfit, ...liveProfit.filter(x => x.month === '2026-11')] : liveProfit,
        expenses: data.expenses || []
      });
      const livePlatformExpenses = (results[2].data || []).map(x => ({ ...x, amount: Number(x.amount || 0) }));
      const legacyPlatformExpenses = LEGACY_PLATFORM_COSTS.flatMap(x => [
        ...(x.marketing == null ? [] : [{ month_start: x.month + '-01', platform: x.platform, expense_type: '广告投放', amount: x.marketing, amount_basis: 'legacy_raw' }]),
        ...(x.fee == null ? [] : [{ month_start: x.month + '-01', platform: x.platform, expense_type: x.platform === '天猫' ? '其他费用' : '平台佣金/手续费', amount: x.fee, amount_basis: 'legacy_raw' }])
      ]);
      setPlatformExpenses(legacyReportMode
        ? [...legacyPlatformExpenses, ...livePlatformExpenses.filter(x => safeMonth(x.month_start) === '2026-11')]
        : livePlatformExpenses);
      const nextContents = (results[1].data || []).map(x => ({ month_start: x.month_start, content: x.content || {}, updated_at: x.updated_at }));
      setContents(nextContents);
      setLoading(false);
    }
    load();
    return () => { alive = false; };
  }, [supabase]);

  useEffect(() => {
    let alive = true;
    async function loadInventory() {
      const { data, error: inventoryError } = await supabase.from('inventory_balances')
        .select('as_of_date,product_code,product_name,closing_qty,unit_cost,inventory_value,source_file_name')
        .lte('as_of_date', monthEnd(month))
        .order('as_of_date', { ascending: false })
        .limit(1000);
      if (!alive) return;
      if (!inventoryError) {
        const rows = data || [];
        const latestDate = rows[0]?.as_of_date || '';
        setInventoryAsOfDate(latestDate);
        setInventoryRows(latestDate ? rows.filter(row => row.as_of_date === latestDate) : []);
      }
    }
    loadInventory();
    return () => { alive = false; };
  }, [supabase, month]);

  const months = useMemo(() => {
    const now = new Date();
    const currentMonthKey = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
    const all = new Set([...overview.sales.map(x => x.month), ...overview.profit.map(x => x.month)]);
    return [...all].filter(x => x && x < currentMonthKey).sort().map(x => x + '-01');
  }, [overview, contents]);

  useEffect(() => {
    if (months.length && !months.includes(month)) {
      setMonth(months[months.length - 1]);
    }
  }, [months, month, contents]);

  const currentContentRow = contents.find(x => x.month_start === month);
  const currentContent = currentContentRow?.content || {};
  const currentContentVersion = currentContentRow?.updated_at || currentContentRow?.month_start || month;
  const priorMonth = previousMonth(month);
  const priorContent = contents.find(x => x.month_start === priorMonth)?.content || {};
  const currentSales = overview.sales.filter(x => x.month === safeMonth(month));
  const priorSales = overview.sales.filter(x => x.month === safeMonth(priorMonth));
  const currentProfit = overview.profit.filter(x => x.month === safeMonth(month));
  const priorProfit = overview.profit.filter(x => x.month === safeMonth(priorMonth));
  const revenue = sum(currentSales, 'amount');
  const priorRevenue = sum(priorSales, 'amount');
  const cogs = sum(currentProfit, 'cost');
  const priorCogs = sum(priorProfit, 'cost');
  const grossProfit = currentProfit.length ? (sum(currentProfit, 'gross') || sum(currentProfit, 'revenue') - cogs) : null;
  const priorGrossProfit = priorProfit.length ? (sum(priorProfit, 'gross') || sum(priorProfit, 'revenue') - priorCogs) : null;

  const getExpenses = (_content, monthStart) => {
    const normalizedMonth = safeMonth(monthStart);
    if (legacyReportMode && normalizedMonth < '2026-11') {
      const legacy = LEGACY_MONTHS.find(x => x.month === normalizedMonth);
      return legacy ? { total: legacy.expenseExcludingCogs, detail: [{ category: 'legacy_expense_total', label: ko ? '수동자료 비용 합계' : '手动资料费用合计', amount: legacy.expenseExcludingCogs }], source: ko ? '기존 수동 엑셀' : '原手动 Excel', ready: true } : { total: null, detail: [], source: '—', ready: false };
    }
    const rows = overview.expenses.filter(x =>
      safeMonth(x.month_start) === normalizedMonth &&
      String(x.source_row_ref || '').endsWith('|period_total') &&
      x.record_status === 'reconciled' &&
      (legacyReportMode ? ['sales_expense_total', 'admin_expense_total', 'finance_cost_total', 'tax_surcharge'] : ['sales_expense_total', 'admin_expense_total', 'finance_cost_total']).includes(x.category)
    );
    const categories = [
      ['sales_expense_total', '销售费用', '판매비용（5601）'],
      ['admin_expense_total', '管理费用', '관리비용（5602）'],
      ['finance_cost_total', '财务费用', '금융비용'],
      ...(legacyReportMode ? [['tax_surcharge', '税金及附加', '세금과공과']] : [])
    ];
    const detail = categories
      .map(([category, labelZh, labelKo]) => {
        const item = rows.find(x => x.category === category);
        return item ? { category, label: ko ? labelKo : labelZh, amount: Number(item.amount || 0) } : null;
      })
      .filter(Boolean);
    const ready = categories.every(([category]) => rows.filter(x => x.category === category).length === 1);
    return ready
      ? { total: detail.reduce((n, x) => n + x.amount, 0), detail, source: '金蝶销售利润表', ready: true }
      : { total: null, detail: [], source: '金蝶费用数据待核对', ready: false };
  };
  const currentExpenses = getExpenses(currentContent, month);
  const priorExpenses = getExpenses(priorContent, priorMonth);
  const sellingAdminExpense = currentExpenses.ready ? currentExpenses.detail.filter(x => ['sales_expense_total', 'admin_expense_total', 'tax_surcharge'].includes(x.category)).reduce((n, x) => n + x.amount, 0) : null;
  const priorSellingAdminExpense = priorExpenses.ready ? (legacyReportMode && safeMonth(priorMonth) < '2026-11' ? priorExpenses.total : priorExpenses.detail.filter(x => ['sales_expense_total', 'admin_expense_total', 'tax_surcharge'].includes(x.category)).reduce((n, x) => n + x.amount, 0)) : null;
  const financeExpense = currentExpenses.ready ? currentExpenses.detail.find(x => x.category === 'finance_cost_total')?.amount || 0 : null;
  const priorFinanceExpense = priorExpenses.ready && !(legacyReportMode && safeMonth(priorMonth) < '2026-11') ? priorExpenses.detail.find(x => x.category === 'finance_cost_total')?.amount || 0 : null;
  const operatingProfit = currentExpenses.ready ? revenue - cogs - sellingAdminExpense : null;
  const priorOperatingProfit = priorExpenses.ready ? priorRevenue - priorCogs - priorSellingAdminExpense : null;
  const profitBeforeTax = operatingProfit !== null ? operatingProfit - financeExpense : null;
  const priorProfitBeforeTax = priorOperatingProfit !== null ? (legacyReportMode && safeMonth(priorMonth) < '2026-11' ? priorOperatingProfit : priorFinanceExpense !== null ? priorOperatingProfit - priorFinanceExpense : null) : null;
  const operatingProfitRate = operatingProfit !== null && revenue ? operatingProfit / revenue * 100 : null;
  const priorOperatingProfitRate = priorOperatingProfit !== null && priorRevenue ? priorOperatingProfit / priorRevenue * 100 : null;

  const isOnlineChannelCustomer = value => /天猫|京东|抖音|小红书/.test(String(value || '')) || String(value || '').includes('杭州花町');
  const currentOnlineRevenue = sum(currentSales.filter(x => isOnlineChannelCustomer(x.customer)), 'amount');
  const priorOnlineRevenue = sum(priorSales.filter(x => isOnlineChannelCustomer(x.customer)), 'amount');
  const currentOfflineRevenue = revenue - currentOnlineRevenue;
  const priorOfflineRevenue = priorRevenue - priorOnlineRevenue;
  const offlineCostByCustomer = rows => {
    const grouped = new Map();
    for (const row of rows) {
      const customer = String(row.customer || '').trim() || '未分类';
      if (isOnlineChannelCustomer(customer)) continue;
      const item = grouped.get(customer) || { customer, cogs: 0, revenue: 0 };
      item.cogs += Number(row.cost || 0);
      item.revenue += Number(row.revenue || 0);
      grouped.set(customer, item);
    }
    return [...grouped.values()].sort((a, b) => b.cogs - a.cogs);
  };
  const offlineCostRows = offlineCostByCustomer(currentProfit);
  const priorOfflineCostRows = legacyReportMode ? [] : offlineCostByCustomer(priorProfit);
  const onlineShare = revenue ? currentOnlineRevenue / revenue * 100 : null;
  const offlineShare = revenue ? currentOfflineRevenue / revenue * 100 : null;

  const costRate = revenue && currentProfit.length ? cogs / revenue * 100 : null;
  const priorCostRate = priorRevenue && priorProfit.length ? priorCogs / priorRevenue * 100 : null;
  const grossRate = revenue && grossProfit !== null ? grossProfit / revenue * 100 : null;
  const giftQty = currentProfit.filter(x => Number(x.revenue || 0) === 0 && Number(x.cost || 0) > 0).reduce((n, x) => n + Number(x.qty || 0), 0);
  const targetInclVat = currentContent.targetSalesInclVat == null ? null : Number(currentContent.targetSalesInclVat);
  const targetExVat = currentContent.targetSalesExVat != null ? Number(currentContent.targetSalesExVat) : targetInclVat === null ? null : targetInclVat / 1.13;
  const targetAchievement = targetExVat && revenue ? revenue / targetExVat * 100 : null;
  const platformExpenseRows = targetMonth => platformExpenses.filter(x =>
    safeMonth(x.month_start) === safeMonth(targetMonth) && (x.amount_basis === 'ex_vat' || (legacyReportMode && x.amount_basis === 'legacy_raw'))
  );
  const monthlyAdTotal = targetMonth => {
    const rows = platformExpenseRows(targetMonth);
    return rows.length ? sum(rows, 'amount') : null;
  };
  const adTotalExVat = monthlyAdTotal(month);
  const adRatio = adTotalExVat !== null && revenue ? adTotalExVat / revenue * 100 : null;
  const priorAd = monthlyAdTotal(priorMonth);
  const aggregatePlatforms = (rows, targetMonth) => {
    if (legacyReportMode && safeMonth(targetMonth) < '2026-11') {
      const legacy = LEGACY_MONTHS.find(x => x.month === safeMonth(targetMonth));
      return PLATFORMS.map(p => {
        const sales = legacy?.platformSales?.[p.key] ?? null;
        const expenses = platformExpenseRows(targetMonth).filter(x => x.platform === p.label);
        const adRows = expenses.filter(x => x.expense_type === '广告投放');
        const feeRows = expenses.filter(x => x.expense_type === '平台佣金/手续费');
        const otherRows = expenses.filter(x => x.expense_type !== '广告投放' && x.expense_type !== '平台佣金/手续费');
        const ad = adRows.length ? sum(adRows, 'amount') : null;
        const platformFee = feeRows.length ? sum(feeRows, 'amount') : null;
        const otherExpense = otherRows.length ? sum(otherRows, 'amount') : null;
        const platformCost = expenses.length ? sum(expenses, 'amount') : null;
        return { ...p, sales, qty: null, cogs: null, margin: null, ad, platformFee, otherExpense, platformCost, adRatio: platformCost !== null && sales ? platformCost / sales * 100 : null, coverage: sales == null ? null : 100 };
      });
    }
    return PLATFORMS.map(p => {
    const list = rows.filter(x => String(x.customer || '').includes(p.label));
    const sales = sum(list, 'revenue');
    const cost = sum(list, 'cost');
    const gross = sum(list, 'gross') || sales - cost;
    const expenses = platformExpenseRows(targetMonth).filter(x => x.platform === p.label);
    const adRows = expenses.filter(x => x.expense_type === '广告投放');
    const feeRows = expenses.filter(x => ['平台佣金/手续费', '平台服务费'].includes(x.expense_type));
    const otherRows = expenses.filter(x => !['广告投放', '平台佣金/手续费', '平台服务费'].includes(x.expense_type));
    const ad = expenses.length ? sum(adRows, 'amount') : null;
    const platformFee = expenses.length ? sum(feeRows, 'amount') : null;
    const otherExpense = expenses.length ? sum(otherRows, 'amount') : null;
    const platformCost = expenses.length ? sum(expenses, 'amount') : null;
    return {
      ...p, sales, qty: sum(list, 'qty'), cogs: list.length ? cost : null,
      margin: list.length && sales ? gross / sales * 100 : null,
      ad, platformFee, otherExpense, platformCost,
      adRatio: platformCost !== null && sales ? platformCost / sales * 100 : null,
      coverage: list.length ? 100 : null
    };
    });
  };
  const platformRows = aggregatePlatforms(currentProfit, month);
  const priorPlatformRows = aggregatePlatforms(priorProfit, priorMonth);
  const productMap = new Map();
  for (const row of currentSales) {
    const code = String(row.code || '').trim().toUpperCase();
    if (!code) continue;
    const p = productMap.get(code) || { code, name: row.name || code, spec: row.spec || '', qty: 0, sales: 0 };
    p.qty += Number(row.qty || 0);
    p.sales += Number(row.amount || 0);
    productMap.set(code, p);
  }
  const productProfit = new Map();
  for (const row of currentProfit) {
    const code = String(row.code || '').trim().toUpperCase();
    if (!code) continue;
    const p = productProfit.get(code) || { qty: 0, revenue: 0, cost: 0, gross: 0 };
    p.qty += Number(row.qty || 0); p.revenue += Number(row.revenue || 0);
    p.cost += Number(row.cost || 0); p.gross += Number(row.gross || 0);
    productProfit.set(code, p);
  }
  const products = [...productMap.values()].map(p => {
    const profit = productProfit.get(p.code);
    return { ...p, name: ko && typeof productNameFor === 'function' ? productNameFor(p.code, p.name, 'ko') : p.name, spec: typeof productSpecFor === 'function' ? productSpecFor(p.code, p.spec) : p.spec, cogs: profit ? profit.cost : null, gross: profit ? profit.gross : null, margin: profit && profit.revenue ? profit.gross / profit.revenue * 100 : null, costRate: profit && profit.revenue ? profit.cost / profit.revenue * 100 : null };
  });
  const metricValue = p => productMetric === 'margin' ? p.margin : productMetric === 'cost' ? p.costRate : productMetric === 'qty' ? p.qty : p.sales;
  const rankedProducts = [...products].sort((a, b) => Number(metricValue(b) ?? -Infinity) - Number(metricValue(a) ?? -Infinity)).slice(0, 10);
  const selected = products.find(p => p.code === selectedProduct) || rankedProducts[0] || null;
  const customers = new Map();
  for (const row of currentSales) {
    const rawName = String(row.customer || '').trim() || '未分类';
    const name = typeof displayCompanyName === 'function' ? displayCompanyName(rawName) : (/(哆薇|煜磊)/.test(rawName) ? '上海煜磊国际贸易有限公司' : rawName);
    const c = customers.get(name) || { name, sales: 0, qty: 0 };
    c.sales += Number(row.amount || 0); c.qty += Number(row.qty || 0); customers.set(name, c);
  }
  const topCustomers = [...customers.values()].sort((a, b) => b.sales - a.sales).slice(0, 10);

  const annualChart = Array.from({ length: 12 }, (_, i) => {
    const m = '2026-' + String(i + 1).padStart(2, '0');
    const legacy = legacyReportMode ? LEGACY_MONTHS.find(x => x.month === m) : null;
    const row = contents.find(x => safeMonth(x.month_start) === m);
    const target = legacy ? legacy.target : row?.content?.targetSalesExVat != null
      ? Number(row.content.targetSalesExVat)
      : row?.content?.targetSalesInclVat == null ? null : Number(row.content.targetSalesInclVat) / 1.13;
    const actual = legacy ? legacy.actual : overview.sales.filter(x => x.month === m).reduce((n, x) => n + Number(x.amount || 0), 0);
    return { month: (i + 1) + '月', target, actual: actual || null };
  });
  const costTrend = Array.from({ length: 12 }, (_, i) => {
    const m = '2026-' + String(i + 1).padStart(2, '0');
    const s = overview.sales.filter(x => x.month === m).reduce((n, x) => n + Number(x.amount || 0), 0);
    const p = overview.profit.filter(x => x.month === m);
    const cost = p.reduce((n, x) => n + Number(x.cost || 0), 0);
    return { month: (i + 1) + '月', costRate: s && p.length ? cost / s * 100 : null };
  });
  const monthlyExecutiveData = Array.from({ length: 12 }, (_, i) => {
    const m = '2026-' + String(i + 1).padStart(2, '0');
    const legacy = legacyReportMode ? LEGACY_MONTHS.find(x => x.month === m) : null;
    if (legacy) {
      const attainment = legacy.target > 0 ? legacy.actual / legacy.target * 100 : null;
      return { month: (i + 1) + '月', monthStart: m + '-01', target: legacy.target, actual: legacy.actual, cogs: legacy.cogs, expenses: legacy.expenseExcludingCogs, attainment };
    }
    const content = contents.find(x => safeMonth(x.month_start) === m)?.content || {};
    const targetGross = content.targetSalesInclVat == null ? null : Number(content.targetSalesInclVat);
    const target = content.targetSalesExVat != null ? Number(content.targetSalesExVat) : targetGross == null ? null : targetGross / 1.13;
    const salesRows = overview.sales.filter(x => x.month === m);
    const profitRows = overview.profit.filter(x => x.month === m);
    const actual = salesRows.length ? sum(salesRows, 'amount') : null;
    const cost = profitRows.length ? sum(profitRows, 'cost') : null;
    const expense = getExpenses(content, m);
    const attainment = target != null && target > 0 && actual != null ? actual / target * 100 : null;
    return { month: (i + 1) + '月', monthStart: m + '-01', target, actual, cogs: cost, expenses: expense.ready ? expense.total : null, attainment };
  });
  let cumulativeTarget = 0, cumulativeActual = 0;
  const monthlyExecutiveWithYtd = monthlyExecutiveData.map(row => {
    if (row.target != null) cumulativeTarget += row.target;
    if (row.actual != null) cumulativeActual += row.actual;
    return { ...row, cumulativeTarget, cumulativeActual, cumulativeAchievement: row.monthStart <= month && cumulativeTarget > 0 && row.actual != null ? cumulativeActual / cumulativeTarget * 100 : null };
  });
  const selectedYtd = monthlyExecutiveWithYtd.filter(row => row.monthStart <= month);
  const ytdTarget = selectedYtd.reduce((n, row) => n + Number(row.target || 0), 0);
  const ytdActual = selectedYtd.reduce((n, row) => n + Number(row.actual || 0), 0);
  const ytdCogs = selectedYtd.reduce((n, row) => n + Number(row.cogs || 0), 0);
  const ytdExpenses = selectedYtd.reduce((n, row) => n + Number(row.expenses || 0), 0);
  const ytdAchievement = ytdTarget > 0 ? ytdActual / ytdTarget * 100 : null;

  const selectedTrend = Array.from({ length: 12 }, (_, i) => {
    const m = '2026-' + String(i + 1).padStart(2, '0');
    const s = overview.sales.filter(x => x.month === m && String(x.code || '').trim().toUpperCase() === selected?.code);
    const p = overview.profit.filter(x => x.month === m && String(x.code || '').trim().toUpperCase() === selected?.code);
    return { month: (i + 1) + '月', sales: s.reduce((n, x) => n + Number(x.amount || 0), 0), margin: p.length && p.reduce((n, x) => n + Number(x.revenue || 0), 0) ? p.reduce((n, x) => n + Number(x.gross || 0), 0) / p.reduce((n, x) => n + Number(x.revenue || 0), 0) * 100 : null };
  });

  const inventoryPeriodStart = new Date(month + 'T00:00:00');
  inventoryPeriodStart.setMonth(inventoryPeriodStart.getMonth() - 2, 1);
  const inventoryStartMonth = inventoryPeriodStart.getFullYear() + '-' + String(inventoryPeriodStart.getMonth() + 1).padStart(2, '0');
  const inventoryEndMonth = safeMonth(month);
  const inventoryMovement = new Map();
  for (const row of overview.profit) {
    if (row.month < inventoryStartMonth || row.month > inventoryEndMonth) continue;
    const code = String(row.code || '').trim().toUpperCase();
    if (!code) continue;
    inventoryMovement.set(code, (inventoryMovement.get(code) || 0) + Number(row.qty || 0));
  }
  const inventoryProducts = inventoryRows
    .filter(row => String(row.product_code || '').trim().toUpperCase().startsWith('C-'))
    .map(row => {
      const code = String(row.product_code || '').trim().toUpperCase();
      const threeMonthOutflow = inventoryMovement.get(code) || 0;
      const avgMonthlyOutflow = threeMonthOutflow / 3;
      const closingQty = Number(row.closing_qty || 0);
      return {
        ...row, code, threeMonthOutflow, avgMonthlyOutflow,
        safetyStock: threeMonthOutflow,
        safetyGap: Math.max(0, threeMonthOutflow - closingQty),
        coverageMonths: avgMonthlyOutflow > 0 ? closingQty / avgMonthlyOutflow : null,
        status: avgMonthlyOutflow <= 0 ? 'no_movement' : closingQty < threeMonthOutflow ? 'below_safety' : 'safe'
      };
    })
    .sort((a, b) => {
      const rank = x => x.status === 'below_safety' ? 0 : x.status === 'no_movement' ? 1 : 2;
      return rank(a) - rank(b) || (b.coverageMonths || 0) - (a.coverageMonths || 0);
    });
  const inventoryTotalValue = sum(inventoryRows, 'inventory_value');
  const finishedGoodsValue = sum(inventoryRows.filter(row => String(row.product_code || '').trim().toUpperCase().startsWith('C-')), 'inventory_value');
  const materialValue = sum(inventoryRows.filter(row => String(row.product_code || '').trim().toUpperCase().startsWith('F-')), 'inventory_value');
  const belowSafetyCount = inventoryProducts.filter(row => row.status === 'below_safety').length;
  const noMovementCount = inventoryProducts.filter(row => row.status === 'no_movement').length;

  const contentDraft = currentContent;
  const saveContent = async patch => {
    if (!canEdit || saving) return;
    setSaving(true); setError(''); setMessage('');
    const next = { ...contentDraft, ...patch };
    const { error: saveError } = await supabase.from('monthly_meeting_content').upsert({
      month_start: month, content: next, updated_by: session?.user?.id, updated_at: new Date().toISOString()
    }, { onConflict: 'month_start' });
    if (saveError) setError(saveError.message);
    else {
      setContents(prev => {
        const exists = prev.some(x => x.month_start === month);
        return exists ? prev.map(x => x.month_start === month ? { ...x, content: next, updated_at: new Date().toISOString() } : x)
          : [...prev, { month_start: month, content: next, updated_at: new Date().toISOString() }].sort((a, b) => a.month_start.localeCompare(b.month_start));
      });
      setMessage(tr('会议资料已保存', '회의 자료를 저장했습니다.'));
    }
    setSaving(false);
  };
  const updateSourceNumber = (path, value) => {
    const [group, key] = path.split('.');
    const nextGroup = { ...(contentDraft[group] || {}), [key]: value === '' ? null : Number(value) };
    saveContent({ [group]: nextGroup });
  };
  const [issueDraft, setIssueDraft] = useState('');
  const [discussionDraft, setDiscussionDraft] = useState('');
  const [decisionDraft, setDecisionDraft] = useState('');
  const [actionDraft, setActionDraft] = useState('');
  const [summaryDraft, setSummaryDraft] = useState('');
  const [directionDraft, setDirectionDraft] = useState('');
  const [keyIssuesDraft, setKeyIssuesDraft] = useState('');
  const [summaryKoDraft, setSummaryKoDraft] = useState('');
  const [directionKoDraft, setDirectionKoDraft] = useState('');
  const [keyIssuesKoDraft, setKeyIssuesKoDraft] = useState('');
  const [activeNoteSection, setActiveNoteSection] = useState('summary');
  useEffect(() => {
    setIssueDraft(currentContent.issues || '');
    setDiscussionDraft(currentContent.discussion || '');
    setDecisionDraft(currentContent.decisions || '');
    setActionDraft(currentContent.actions || '');
    setSummaryDraft(currentContent.summary || '');
    setDirectionDraft(currentContent.direction || '');
    setKeyIssuesDraft(currentContent.keyIssues || '');
    setSummaryKoDraft(currentContent.summaryKo || '');
    setDirectionKoDraft(currentContent.directionKo || '');
    setKeyIssuesKoDraft(currentContent.keyIssuesKo || '');
  }, [month, currentContentVersion]);

  const saveMeetingNotes = () => saveContent({
    summary: summaryDraft,
    direction: directionDraft,
    keyIssues: keyIssuesDraft,
    summaryKo: summaryKoDraft,
    directionKo: directionKoDraft,
    keyIssuesKo: keyIssuesKoDraft,
    // Preserve the legacy note fields for historical compatibility.
    issues: issueDraft,
    discussion: discussionDraft,
    decisions: decisionDraft,
    actions: actionDraft
  });
  const expenseChange = changeRate(currentExpenses.total, priorExpenses.total);
  const selectedMonthLabel = monthLabel(month);
  const platformSalesTotal = platformRows.reduce((n, x) => n + x.sales, 0);
  const platformAdTotal = adTotalExVat;
  const topProductOptions = products.slice().sort((a, b) => b.sales - a.sales);

  if (loading) return <div className="mm-loading">月度经营会议数据读取中…</div>;

  return <div className="monthly-meeting-page">
    <div className="mm-title-row">
      <div>
        <div className="mm-eyebrow">CIRACLE · MONTHLY EXECUTIVE REVIEW</div>
        <h2>{legacyReportMode ? tr('2026年11月经营业绩报告', '2026년 11월 경영실적 보고') : tr('月度经营会议', '월간 경영회의')}</h2>
        <p>{legacyReportMode ? tr('临时报告 · 1–10月采用历史手动 Excel，11月沿用当前月度韩国会议数据', '임시보고 · 1~10월은 기존 수동 엑셀, 11월은 현재 월간 한국회의 데이터 사용') : tr('韩国总部 × 中国法人 · 月度经营复盘与决策', '한국 본사 × 중국 법인 · 월간 경영실적 분석 및 의사결정')}</p>
      </div>
      <div className="mm-title-controls">
        <label>{tr('회의 대상 월', '회의 대상 월')}
          <select value={month} disabled={legacyReportMode} onChange={e => setMonth(e.target.value)}>
            {months.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
        </label>
        <span className="mm-confirmed"><i />{legacyReportMode ? tr('临时报告 · 历史数据独立', '임시보고 · 과거자료 별도 적용') : tr('月度数据 · 已结账', '월 실적 · 확정')}</span>
      </div>
    </div>
    {legacyReportMode ? <section className="mm-panel mm-company-summary">
      <div className="mm-panel-head">
        <div><h3>{tr('公司经营总览', '회사 경영 종합')}</h3><p>{tr('2026年1–11月累计 · 1–10月历史手动数据 + 11月当前月度会议数据', '2026년 1~11월 누계 · 1~10월 기존 수동자료 + 11월 현재 월간회의 자료')}</p></div>
        <span className="mm-summary-status">{tr('临时报告', '임시보고')}</span>
      </div>
      <div className="mm-company-summary-grid">
        <div className="mm-company-summary-card mm-summary-primary"><small>{tr('累计营业收入', '누적 매출액')}</small><strong>{MONEY(ytdActual)}</strong><span>{tr('1–10月手动 Excel + 11月当前月报', '1~10월 수동 엑셀 + 11월 현재 월간회의')}</span></div>
        <div className="mm-company-summary-card mm-summary-primary"><small>{tr('累计营业成本', '누적 매출원가')}</small><strong>{MONEY(ytdCogs)}</strong><span>{tr('历史 Excel 原值 + 11月当前月报', '과거 엑셀 원값 + 11월 현재 월간회의')}</span></div>
        <div className="mm-company-summary-card mm-summary-primary"><small>{tr('累计毛利润', '누적 매출총이익')}</small><strong>{MONEY(ytdActual-ytdCogs)}</strong><span>{tr('营业收入 − 营业成本', '매출액 − 매출원가')}</span></div>
        <div className="mm-company-summary-card"><small>{tr('毛利率', '매출총이익률')}</small><strong>{ytdActual ? ((ytdActual-ytdCogs)/ytdActual*100).toFixed(1)+'%' : '—'}</strong><span>{tr('毛利润 ÷ 营业收入', '매출총이익 ÷ 매출액')}</span></div>
        <div className="mm-company-summary-card"><small>{tr('营业成本率', '매출원가율')}</small><strong>{ytdActual ? (ytdCogs/ytdActual*100).toFixed(1)+'%' : '—'}</strong><span>{tr('营业成本 ÷ 营业收入', '매출원가 ÷ 매출액')}</span></div>
        <div className="mm-company-summary-card"><small>{tr('累计经营费用', '누적 경영비용')}</small><strong>{MONEY(ytdExpenses)}</strong><span>{tr('历史 Excel 费用合计（不含产品成本）+ 11月当前月报', '과거 엑셀 비용 합계(제품원가 제외) + 11월 현재 월간회의')}</span></div>
        <div className="mm-company-summary-card mm-summary-result"><small>{tr('累计经营结余 · 参考', '누적 영업손익 · 참고')}</small><strong>{MONEY(ytdActual-ytdCogs-ytdExpenses)}</strong><span>{tr('营业收入 − 营业成本 − 经营费用', '매출액 − 매출원가 − 경영비용')}</span></div>
      </div>
      <p className="mm-company-summary-note">{tr('本页面为临时报告。1–10月按历史手动 Excel 原值录入；11月沿用当前月度韩国会议数据。历史资料未拆分销售费用、管理费用及财务费用，因此不虚构其分类。', '본 화면은 임시보고용입니다. 1~10월은 과거 수동 엑셀 원본 금액을 적용하고, 11월은 현재 월간 한국회의 데이터를 사용합니다. 과거 자료에서 판매비·관리비·금융비용을 구분하지 않아 임의 분류하지 않았습니다.')}</p>
    </section> : <>
    <section className="mm-panel mm-company-summary">
      <div className="mm-panel-head">
        <div>
          <h3>{tr('公司经营总览', '회사 경영 종합')}</h3>
          <p>{tr('2026年1–11月累计 · 公司整体口径 · 人民币 · 不含增值税', '2026년 1~11월 누계 · 회사 전체 기준 · 위안화 · 부가세 제외')}</p>
        </div>
        <span className="mm-summary-status">{tr('销售及产品成本原始凭证待最终复核', '매출·제품원가 원본 최종 대조 필요')}</span>
      </div>
      <div className="mm-company-summary-grid">
        <div className="mm-company-summary-card mm-summary-primary"><small>{tr('累计销售额', '누적 매출')}</small><strong>¥2,115,876.50</strong><span>{tr('金蝶销售利润表 · 公司口径', 'Kingdee 판매손익표 · 회사 기준')}</span></div>
        <div className="mm-company-summary-card mm-summary-primary"><small>{tr('期间费用合计', '기간비용 합계')}</small><strong>¥1,760,825.45</strong><span>{tr('管理费用 + 销售费用 + 财务费用', '관리비용 + 판매비용 + 재무비용')}</span></div>
        <div className="mm-company-summary-card mm-summary-primary"><small>{tr('累计毛利润', '누적 매출총이익')}</small><strong>¥1,346,657.05</strong><span>{tr('销售收入 − 产品成本', '매출 − 제품원가')}</span></div>
        <div className="mm-company-summary-card"><small>{tr('毛利率', '매출총이익률')}</small><strong>63.6%</strong><span>{tr('毛利润 ÷ 销售收入', '매출총이익 ÷ 매출')}</span></div>
        <div className="mm-company-summary-card"><small>{tr('营业成本率', '매출원가율')}</small><strong>36.4%</strong><span>{tr('产品成本 ÷ 销售收入', '제품원가 ÷ 매출')}</span></div>
        <div className="mm-company-summary-card"><small>{tr('销售费用（5601）', '판매비용(5601)')}</small><strong>¥805,374.54</strong><span>{tr('已核对的月度费用累计', '확인된 월별 비용 누계')}</span></div>
        <div className="mm-company-summary-card"><small>{tr('管理费用（5602）', '관리비용(5602)')}</small><strong>¥937,318.64</strong><span>{tr('已核对的月度费用累计', '확인된 월별 비용 누계')}</span></div>
        <div className="mm-company-summary-card"><small>{tr('财务费用', '재무비용')}</small><strong>¥18,132.27</strong><span>{tr('已核对的财务费用合计', '확인된 재무비용 합계')}</span></div>
        <div className="mm-company-summary-card mm-summary-result"><small>{tr('营业利润', '영업이익')}</small><strong>¥-414,168.40</strong><span>{tr('销售收入 − 产品成本 − 销售费用 − 管理费用 − 财务费用', '매출 − 제품원가 − 판매비용 − 관리비용 − 재무비용')}</span></div>
      </div>
      <p className="mm-company-summary-note">{tr('费用为已核对的11个月数据；销售收入及产品成本的原始记录仍需完成最终复核。本区为管理层累计摘要，不改变下方月度分析及原有计算逻辑。', '비용은 확인된 11개월 누계이며, 매출과 제품원가의 원본 기록은 최종 대조가 필요합니다. 이 영역은 경영진용 누계 요약으로, 아래 월별 분석과 기존 계산 로직은 변경하지 않습니다.')}</p>
    </section>
    </> }
    {error && <div className="error">{error}</div>}
    {message && <div className="success">{message}</div>}
    

    <Panel title={tr('01 · 整体经营业绩', '01 · 전체 경영실적')} sub={tr('公司口径 · 以所选月份为分析重点，展示月度目标、实际、成本、费用及累计达成', '회사 기준 · 선택한 당월을 중심으로 월별 목표·실제·원가·비용 및 누계 달성률 표시')}>
      <div className="mm-executive-chart">
        <div className="mm-executive-chart-head">
          <div><b>{tr('月度经营指标总览', '월별 경영실적 추이')}</b><small>{legacyReportMode ? tr('1–10月采用历史 Excel 原始金额；11月采用当前月度会议数据', '1~10월은 과거 엑셀 원본 금액, 11월은 현재 월간회의 데이터') : tr('金额均为不含税口径；累计达成率按所选月份截止计算', '금액은 부가세 제외 기준이며 누계 달성률은 선택 월까지 계산')}</small></div>
          <strong>{selectedMonthLabel}</strong>
        </div>
        <div className="mm-chart-box mm-chart-executive">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={monthlyExecutiveWithYtd}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="month" />
              <YAxis yAxisId="money" tickFormatter={v => '¥' + Math.round(v / 1000) + 'k'} />
              <YAxis yAxisId="rate" orientation="right" unit="%" domain={[0, 'auto']} />
              <Tooltip formatter={(v, name) => name.includes('率') || name.includes('달성') ? Number(v).toFixed(1) + '%' : MONEY(v)} />
              <Legend />
              <Bar yAxisId="money" dataKey="target" name={tr('目标销售额', '월 매출목표')} fill="#d8dce2" radius={[3,3,0,0]} isAnimationActive={false} />
              <Bar yAxisId="money" dataKey="actual" name={tr('实际销售额', '실제매출')} fill="#b3263a" radius={[3,3,0,0]} isAnimationActive={false} />
              <Bar yAxisId="money" dataKey="cogs" name={tr('营业成本', '매출원가')} fill="#8b96a5" radius={[3,3,0,0]} isAnimationActive={false} />
              <Bar yAxisId="money" dataKey="expenses" name={tr('经营费用', '경영비용·지출')} fill="#c5a06b" radius={[3,3,0,0]} isAnimationActive={false} />
              <Line yAxisId="rate" type="monotone" dataKey="cumulativeAchievement" name={tr('累计达成率', '누계 달성률')} stroke="#26364a" strokeWidth={3} connectNulls={false} dot={{ r: 3 }} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className="mm-ytd-summary">
        <div><small>{tr('累计目标', '누계 목표')}</small><b>{MONEY(ytdTarget)}</b></div>
        <div><small>{tr('累计实际', '누계 실제')}</small><b>{MONEY(ytdActual)}</b></div>
        <div><small>{tr('累计产品成本', '누계 제품원가')}</small><b>{MONEY(ytdCogs)}</b></div>
        <div><small>{tr('累计经营费用', '누계 경영비용·지출')}</small><b>{MONEY(ytdExpenses)}</b></div>
        <div><small>{tr('累计目标达成率', '누계 목표 달성률')}</small><b>{ytdAchievement == null ? '—' : ytdAchievement.toFixed(1) + '%'}</b></div>
      </div>
      <div className="mm-table-wrap mm-executive-table">
        <table className="mm-table">
          <thead><tr><th>{tr('月份', '월')}</th><th>{tr('目标', '목표')}</th><th>{tr('实际', '실제')}</th><th>{tr('营业成本', '매출원가')}</th><th>{tr('经营费用 / 支出', '경영비용·지출')}</th><th>{tr('当月达成率', '당월 달성률')}</th><th>{tr('累计达成率', '누계 달성률')}</th></tr></thead>
          <tbody>{monthlyExecutiveWithYtd.map(row => <tr key={row.monthStart} className={row.monthStart === month ? 'selected' : ''}>
            <td><b>{row.month}</b></td><td>{row.target == null ? '—' : MONEY(row.target)}</td><td>{row.actual == null ? '—' : MONEY(row.actual)}</td><td>{row.cogs == null ? '—' : MONEY(row.cogs)}</td><td>{row.expenses == null ? '—' : MONEY(row.expenses)}</td><td>{row.attainment == null ? '—' : row.attainment.toFixed(1) + '%'}</td><td>{row.monthStart <= month && row.cumulativeAchievement != null ? row.cumulativeAchievement.toFixed(1) + '%' : '—'}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="mm-kpi-grid">
        <Kpi label={tr('销售收入 · 不含税', '매출액 · 부가세 제외')} value={MONEY(revenue)} hint={tr('金蝶销售利润表', '金蝶 판매명세')} change={changeRate(revenue, priorRevenue)} />
        <Kpi label={tr('产品销售成本', '제품 판매원가')} value={MONEY(cogs)} hint="" change={changeRate(cogs, priorCogs)} />
        <Kpi label={tr('赠品数量', '증정수량')} value={NUMBER(giftQty)} hint="" />
        <Kpi label={tr('销售毛利', '매출총이익')} value={grossProfit === null ? '—' : MONEY(grossProfit)} hint="" change={changeRate(grossProfit, priorGrossProfit)} />
        <Kpi label={tr('经营费用', '경영비용')} value={currentExpenses.total === null ? '—' : MONEY(currentExpenses.total)} hint={currentExpenses.source} change={expenseChange} />
        <Kpi label={tr('经营结余 · 参考', '경상 잔액 · 참고')} value={operatingProfit === null ? '—' : MONEY(operatingProfit)} hint={tr('销售收入－产品成本－经营费用', '매출－제품원가－경영비용')} change={changeRate(operatingProfit, priorOperatingProfit)} />
        <Kpi label={tr('经营费用率', '경영비용률')} value={revenue && currentExpenses.total !== null ? (currentExpenses.total / revenue * 100).toFixed(1) + '%' : '—'} hint={tr('经营费用 ÷ 销售收入', '경영비용 ÷ 매출')} />
        <Kpi label={tr('目标达成率', '목표 달성률')} value={targetAchievement === null ? '—' : targetAchievement.toFixed(1) + '%'} hint={tr('不含税目标口径', '부가세 제외 목표 기준')} />
        <Kpi label={tr('平台营销及服务费用 · 不含税', '플랫폼 마케팅·서비스 비용 · 부가세 제외')} value={adTotalExVat === null ? '—' : MONEY(adTotalExVat)} hint={tr('平台费用明细合计', '플랫폼 비용 상세 합계')} change={changeRate(adTotalExVat, priorAd)} />
        <Kpi label={tr('平台费用率', '플랫폼 비용률')} value={adRatio === null ? '—' : adRatio.toFixed(1) + '%'} hint={tr('平台费用 ÷ 公司销售收入', '플랫폼 비용 ÷ 회사 매출')} />
      </div>
      <div className="mm-footnote">{legacyReportMode ? tr('临时报告口径：1–10月金额直接采用历史 Excel 原值，不进行税额换算；11月数据沿用当前月度韩国会议画面。', '임시보고 기준: 1~10월은 과거 엑셀 원본 금액을 그대로 적용하고 세금 환산하지 않습니다. 11월은 현재 월간 한국회의 화면 데이터를 사용합니다.') : tr('统计期间：2026年1–11月累计｜销售额、产品成本：不含税｜平台费用：不含税（广告按6%税率折算）。', '집계 기간: 2026년 1–11월 누계｜매출·제품원가: 부가세 제외｜플랫폼 비용: 부가세 제외(광고비 6% 환산).')}</div>
    </Panel>

    <Panel title={tr('库存与供应链｜月末盘点', '재고 및 공급망｜월말 재고')} sub={tr('按商品库存余额表期末数量，对照最近三个月销售及赠品出库；成品安全库存按三个月平均出库量计算。', '상품재고 잔액표의 기말 수량을 최근 3개월 판매·증정 출고량과 비교합니다. 완제품 안전재고는 3개월 평균 출고량 기준입니다.')}>
      {!inventoryRows.length ? <div className="empty-panel compact">{tr('所选月份尚无对应库存盘点资料。', '선택한 월말 기준 재고 자료가 없습니다.')}</div> : <>
        <div className="mm-kpi-grid">
          <Kpi label={tr('库存总额', '재고 총액')} value={MONEY(inventoryTotalValue)} hint={inventoryAsOfDate} />
          <Kpi label={tr('成品库存金额', '완제품 재고금액')} value={MONEY(finishedGoodsValue)} hint={tr('C- 商品', 'C- 제품')} />
          <Kpi label={tr('辅料库存金额', '부자재 재고금액')} value={MONEY(materialValue)} hint={tr('F- 物料', 'F- 부자재')} />
          <Kpi label={tr('低于3个月安全库存', '3개월 안전재고 미달')} value={NUMBER(belowSafetyCount)} hint={tr('仅统计有出库记录的成品', '출고 기록이 있는 완제품 기준')} />
        </div>
        <div className="mm-table-wrap">
          <table className="mm-table">
            <thead><tr>
              <th>{tr('商品编码', '제품코드')}</th><th>{tr('商品名称', '제품명')}</th><th>{tr('期末库存', '기말재고')}</th><th>{tr('近3个月出库', '최근 3개월 출고')}</th><th>{tr('月均出库', '월평균 출고')}</th><th>{tr('安全库存（3个月）', '안전재고(3개월)')}</th><th>{tr('安全库存缺口', '안전재고 부족수량')}</th><th>{tr('可支撑月数', '재고 보유개월')}</th><th>{tr('库存状态', '재고 상태')}</th>
            </tr></thead>
            <tbody>{inventoryProducts.map(row => <tr key={row.code}>
              <td><b>{row.code}</b></td><td>{row.product_name || '—'}</td><td>{NUMBER(row.closing_qty)}</td>
              <td>{row.threeMonthOutflow > 0 ? NUMBER(row.threeMonthOutflow) : '—'}</td>
              <td>{row.avgMonthlyOutflow > 0 ? row.avgMonthlyOutflow.toFixed(1) : '—'}</td>
              <td>{row.safetyStock > 0 ? NUMBER(row.safetyStock) : '—'}</td><td>{row.safetyGap > 0 ? NUMBER(row.safetyGap) : '—'}</td>
              <td>{row.coverageMonths == null ? '—' : row.coverageMonths.toFixed(1) + tr('个月', '개월')}</td>
              <td><span className={'mm-change ' + (row.status === 'below_safety' ? 'down' : row.status === 'no_movement' ? 'flat' : 'up')}>{row.status === 'below_safety' ? tr('低于安全库存', '안전재고 미달') : row.status === 'no_movement' ? tr('近3个月无动销', '최근 3개월 출고 없음') : tr('安全库存充足', '3개월 기준 충족')}</span></td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className="mm-footnote">{tr('出库量按金蝶销售利润表最近3个月商品数量汇总（包含零收入但有成本的赠品行）；无出库记录的商品单独标记，不把库存覆盖月数视为无限。辅料暂按库存金额展示，待建立产品BOM/领料关系后再计算安全库存。', '출고량은 金蝶 판매이윤표의 최근 3개월 상품 수량으로 계산하며, 매출 0원·원가 발생 증정 행도 포함합니다. 출고 기록이 없는 제품은 별도 표시하고 재고 보유기간을 무한대로 계산하지 않습니다. 부자재는 제품 BOM·불출 연결 전까지 재고금액만 표시합니다.')}</div>
        {noMovementCount > 0 && <div className="mm-footnote">{tr('需确认近3个月无销售/赠品出库的成品数量：', '최근 3개월 판매·증정 출고가 없어 확인이 필요한 완제품: ')}{NUMBER(noMovementCount)}{tr('项。', '개.')}</div>}
      </>}
    </Panel>

    <Panel title={tr('02 · 平台经营分析', '02 · 플랫폼별 경영분석')} sub={tr('平台销售收入、数量、产品成本均按金蝶销售利润表中的客户及产品明细直接汇总，不再二次折税或按其他平台数据分摊。', '플랫폼 매출·수량·제품원가는 金蝶 판매이윤표의 거래처·제품 상세를 직접 합산하며, 세금을 다시 차감하거나 다른 플랫폼 자료로 배분하지 않습니다.')}>
      <div className="mm-table-wrap">
        <table className="mm-table">
          <thead><tr>
            <th>{tr('平台', '플랫폼')}</th><th>{tr('营业收入', '매출액')}</th><th>{tr('环比', '전월비')}</th><th>{tr('营业成本', '매출원가')}</th><th>{tr('环比', '전월비')}</th><th>{tr('广告投放', '광고비')}</th><th>{tr('平台佣金/手续费及服务费', '플랫폼 수수료·서비스비')}</th><th>{tr('其他平台费用', '기타 플랫폼 비용')}</th><th>{tr('平台费用合计', '플랫폼 비용 합계')}</th><th>{tr('费用环比', '비용 전월비')}</th><th>{tr('费用率', '비용률')}</th><th>{tr('毛利率', '매출총이익률')}</th>
          </tr></thead>
          <tbody>{platformRows.map(row => {
            const prior = priorPlatformRows.find(x => x.key === row.key);
            const adChange = changeRate(row.platformCost, prior?.platformCost);
            return <tr key={row.key}>
              <td><b>{ko ? row.ko : row.label}</b></td>
              <td>{row.sales ? MONEY(row.sales) : '—'}</td>
              <td><span className={'mm-change ' + (changeRate(row.sales, prior?.sales) > 0 ? 'up' : 'down')}>{pct(changeRate(row.sales, prior?.sales))}</span></td>
              <td>{row.cogs === null ? '—' : MONEY(row.cogs)}</td>
              <td>{pct(changeRate(row.cogs, prior?.cogs))}</td>
              <td>{row.ad === null ? '—' : MONEY(row.ad)}</td>
              <td>{row.platformFee === null ? '—' : MONEY(row.platformFee)}</td>
              <td>{row.otherExpense === null ? '—' : MONEY(row.otherExpense)}</td>
              <td>{row.platformCost === null ? '—' : MONEY(row.platformCost)}</td>
              <td><span className={'mm-change ' + (adChange > 0 ? 'up' : adChange < 0 ? 'down' : 'flat')}>{pct(adChange)}</span></td>
              <td>{row.adRatio === null ? '—' : row.adRatio.toFixed(1) + '%'}</td>
              <td>{row.margin === null ? '—' : row.margin.toFixed(1) + '%'}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>

    </Panel>

    <div className="mm-two-col">
      <Panel title={tr('03 · 年度目标与实际销售', '03 · 연간 목표매출 및 실제매출')} sub="">
        <div className="mm-chart-box">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={annualChart}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="month" />
              <YAxis tickFormatter={v => '¥' + Math.round(v / 1000) + 'k'} />
              <Tooltip formatter={v => MONEY(v)} />
              <Legend />
              <Bar dataKey="target" name={tr('目标销售额', '목표매출')} fill="#cbd0d8" radius={[4,4,0,0]} isAnimationActive={false} />
              <Bar dataKey="actual" name={tr('实际销售额', '실제매출')} fill="#b3263a" radius={[4,4,0,0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="mm-footnote">{legacyReportMode ? tr('目标与实际数据按历史手动 Excel 原值录入，不进行税额换算。', '목표와 실적은 과거 수동 엑셀의 원본 숫자를 그대로 적용하며 세금 환산하지 않습니다.') : tr('目标数据取自会议 Excel 的“目标合计”行，原始含税金额保留在资料中。', '목표는 회의 엑셀의 목표 합계 행 기준이며 원본 세금 포함 금액을 보존.')}</div>
      </Panel>
      <Panel title={tr('04 · 产品成本率趋势', '04 · 제품 원가율 추이')} sub="">
        <div className="mm-chart-box">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={costTrend}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="month" />
              <YAxis unit="%" />
              <Tooltip formatter={v => v == null ? '—' : Number(v).toFixed(1) + '%'} />
              <Line type="monotone" dataKey="costRate" name={tr('营业成本率', '매출원가율')} stroke="#b3263a" strokeWidth={3} connectNulls={false} dot={{ r: 3 }} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="mm-cost-compare">
          <div><small>{tr('本月成本率', '당월 원가율')}</small><b>{costRate === null ? '—' : costRate.toFixed(1) + '%'}</b></div>
          <div><small>{tr('上月成本率', '전월 원가율')}</small><b>{priorCostRate === null ? '—' : priorCostRate.toFixed(1) + '%'}</b></div>
          <div><small>{tr('变化', '변동')}</small><b className={costRate !== null && priorCostRate !== null && costRate > priorCostRate ? 'mm-negative' : 'mm-positive'}>{costRate === null || priorCostRate === null ? '—' : (costRate - priorCostRate > 0 ? '+' : '') + (costRate - priorCostRate).toFixed(1) + '%p'}</b></div>
        </div>
      </Panel>
    </div>

    <div className="mm-two-col">
      <Panel title={tr('05 · 产品销售 TOP 10', '05 · 제품별 매출 TOP 10')} sub="">
        <div className="mm-filter-row">
          <label>{tr('排名指标', '순위 기준')}
            <select value={productMetric} onChange={e => setProductMetric(e.target.value)}>
              <option value="sales">{tr('营业收入', '매출액')}</option>
              <option value="qty">{tr('销售数量', '판매수량')}</option>
              <option value="margin">{tr('毛利率', '이익률')}</option>
              <option value="cost">{tr('成本率', '원가율')}</option>
            </select>
          </label>
          <label>{tr('产品明细', '제품 상세')}
            <select value={selected?.code || selectedProduct} onChange={e => setSelectedProduct(e.target.value)}>
              {topProductOptions.map(p => <option key={p.code} value={p.code}>{p.code} · {p.name}</option>)}
            </select>
          </label>
        </div>
        <div className="mm-table-wrap">
          <table className="mm-table">
            <thead><tr><th>#</th><th>{tr('商品编码 / 名称', '제품코드 / 제품명')}</th><th>{tr('规格', '규격')}</th><th>{tr('销量', '판매수량')}</th><th>{tr('营业收入', '매출액')}</th><th>{tr('成本率', '원가율')}</th><th>{tr('毛利率', '이익률')}</th></tr></thead>
            <tbody>{rankedProducts.map((p, i) => <tr key={p.code} className={selected?.code === p.code ? 'selected' : ''} onClick={() => setSelectedProduct(p.code)}>
              <td>{i + 1}</td><td><b>{p.code}</b><small>{p.name}</small></td><td>{p.spec || '—'}</td><td>{NUMBER(p.qty)}</td><td>{MONEY(p.sales)}</td><td>{p.costRate == null ? '—' : p.costRate.toFixed(1) + '%'}</td><td>{p.margin == null ? '—' : p.margin.toFixed(1) + '%'}</td>
            </tr>)}</tbody>
          </table>
        </div>
        {selected && <div className="mm-product-detail">
          <div><small>{tr('选中产品', '선택 제품')}</small><b>{selected.code} · {selected.name}</b></div>
          <div className="mm-product-select-metrics">
            <span>{tr('营业收入', '매출액')} <b>{MONEY(selected.sales)}</b></span>
            <span>{tr('营业成本', '매출원가')} <b>{selected.cogs == null ? '—' : MONEY(selected.cogs)}</b></span>
            <span>{tr('毛利率', '이익률')} <b>{selected.margin == null ? '—' : selected.margin.toFixed(1) + '%'}</b></span>
          </div>
          <div className="mm-chart-box mm-chart-small">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={selectedTrend}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="month" />
                <YAxis yAxisId="left" tickFormatter={v => '¥' + Math.round(v / 1000) + 'k'} />
                <YAxis yAxisId="right" orientation="right" unit="%" />
                <Tooltip />
                <Legend />
                <Line yAxisId="left" type="monotone" dataKey="sales" name={tr('营业收入', '매출액')} stroke="#b3263a" strokeWidth={2} isAnimationActive={false} />
                <Line yAxisId="right" type="monotone" dataKey="margin" name={tr('毛利率', '이익률')} stroke="#667085" strokeWidth={2} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>}
      </Panel>
      <Panel title={tr('06 · 客户销售 TOP 10', '06 · 거래처 매출 TOP 10')} sub="">
        <div className="mm-table-wrap">
          <table className="mm-table">
            <thead><tr><th>#</th><th>{tr('客户 / 업체', '거래처')}</th><th>{tr('营业收入', '매출액')}</th><th>{tr('销量', '판매수량')}</th><th>{tr('销售占比', '매출비중')}</th></tr></thead>
            <tbody>{topCustomers.map((c, i) => <tr key={c.name}><td>{i + 1}</td><td><b>{c.name}</b></td><td>{MONEY(c.sales)}</td><td>{NUMBER(c.qty)}</td><td>{revenue ? (c.sales / revenue * 100).toFixed(1) + '%' : '—'}</td></tr>)}</tbody>
          </table>
        </div>
      </Panel>
    </div>

    {!legacyReportMode && <Panel title={tr('06A · 线下重点渠道成本分析', '06A · 오프라인 주요 채널 매출원가 분석')} sub={tr('按金蝶销售利润表客户维度汇总，列示本月成本及环比变化；线上平台及杭州花町不纳入本表。', '金蝶 판매이윤표의 거래처별 매출원가를 집계합니다. 당월 원가와 전월 대비 증감을 표시하며, 온라인 플랫폼과 杭州花町은 제외합니다.')}>
      <div className="mm-table-wrap">
        <table className="mm-table">
          <thead><tr>
            <th>{tr('客户名称', '거래처명')}</th><th>{tr('本月营业成本', '당월 매출원가')}</th><th>{tr('上月营业成本', '전월 매출원가')}</th><th>{tr('环比金额', '전월 대비 증감액')}</th><th>{tr('环比幅度', '전월 대비 증감률')}</th>
          </tr></thead>
          <tbody>{offlineCostRows.slice(0, 12).map(row => {
            const prior = priorOfflineCostRows.find(x => x.customer === row.customer);
            const delta = row.cogs - Number(prior?.cogs || 0);
            return <tr key={row.customer}>
              <td><b>{row.customer}</b></td><td>{MONEY(row.cogs)}</td><td>{prior ? MONEY(prior.cogs) : '—'}</td>
              <td>{prior ? MONEY(delta) : '—'}</td><td>{prior ? pct(changeRate(row.cogs, prior.cogs)) : '—'}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
    </Panel>}

    <Panel title={tr('06B · 经营成果与渠道结构分析', '06B · 경영실적 및 채널 구성 분석')} sub={tr('按标准财务口径分析营业收入、营业成本、期间费用、营业利润及利润率。杭州花町仅在本区渠道结构分析中归入拼多多线上渠道。', '재무제표 표준 용어로 매출액·매출원가·판매비와관리비·영업이익 및 영업이익률을 분석합니다. 杭州花町은 이 영역의 채널 비중 계산에서만 핀둬둬 온라인으로 분류합니다.')}>
      <div className="mm-kpi-grid">
        <Kpi label={tr('营业收入', '매출액')} value={MONEY(revenue)} hint={tr('不含增值税', '부가세 제외')} />
        <Kpi label={tr('营业成本', '매출원가')} value={MONEY(cogs)} hint={tr('金蝶销售利润表', '金蝶 판매이윤표')} />
        <Kpi label={tr('销售及管理费用', '판매비와관리비')} value={sellingAdminExpense === null ? '—' : MONEY(sellingAdminExpense)} hint={tr('销售费用 + 管理费用', '판매비 + 관리비')} />
        <Kpi label={tr('财务费用', '금융비용')} value={financeExpense === null ? '—' : MONEY(financeExpense)} hint={tr('单独列示，不计入营业利润', '영업이익과 구분 표시')} />
        <Kpi label={tr('营业利润', '영업이익')} value={operatingProfit === null ? '—' : MONEY(operatingProfit)} hint={tr('营业收入 − 营业成本 − 销售及管理费用', '매출액 − 매출원가 − 판매비와관리비')} />
        <Kpi label={tr('营业利润率', '영업이익률')} value={operatingProfitRate === null ? '—' : operatingProfitRate.toFixed(1) + '%'} hint={tr('营业利润 ÷ 营业收入', '영업이익 ÷ 매출액')} />
        <Kpi label={tr('利润总额（管理参考）', '법인세차감전순이익(관리참고)')} value={profitBeforeTax === null ? '—' : MONEY(profitBeforeTax)} hint={tr('营业利润 − 财务费用', '영업이익 − 금융비용')} />
      </div>
      <div className="mm-table-wrap">
        <table className="mm-table">
          <thead><tr><th>{tr('渠道类别', '채널 구분')}</th><th>{tr('营业收入', '매출액')}</th><th>{tr('收入占比', '매출비중')}</th><th>{tr('上月收入', '전월 매출액')}</th><th>{tr('环比', '전월비')}</th></tr></thead>
          <tbody>
            <tr><td><b>{tr('线上（含拼多多）', '온라인(핀둬둬 포함)')}</b></td><td>{MONEY(currentOnlineRevenue)}</td><td>{onlineShare === null ? '—' : onlineShare.toFixed(1) + '%'}</td><td>{priorRevenue ? MONEY(priorOnlineRevenue) : '—'}</td><td>{pct(changeRate(currentOnlineRevenue, priorOnlineRevenue))}</td></tr>
            <tr><td><b>{tr('线下重点渠道', '오프라인 주요 채널')}</b></td><td>{MONEY(currentOfflineRevenue)}</td><td>{offlineShare === null ? '—' : offlineShare.toFixed(1) + '%'}</td><td>{priorRevenue ? MONEY(priorOfflineRevenue) : '—'}</td><td>{pct(changeRate(currentOfflineRevenue, priorOfflineRevenue))}</td></tr>
          </tbody>
        </table>
      </div>
      <div className="mm-footnote">{tr('线上收入按天猫、京东、抖音、小红书客户名称识别，并仅在本区将杭州花町并入拼多多；其他客户计入线下。营业利润率以营业利润为分子，财务费用另行列示。', '온라인 매출은 티몰·징둥·더우인·샤오홍슈 거래처명으로 분류하고, 이 영역에서만 杭州花町을 핀둬둬에 포함합니다. 그 외 거래처는 오프라인으로 집계합니다. 영업이익률은 영업이익 기준이며 금융비용은 별도 표시합니다.')}</div>
    </Panel>

    <Panel title={tr('07 · 经营总结、发展方向与重点问题', '07 · 경영 총결·향후 방향·주요 현안')} sub={tr('围绕经营结果、年度重点和需协调事项形成闭环管理。', '경영실적, 연간 중점과 협의 필요 사안을 중심으로 관리.')} >
      <div className="mm-agenda-layout">
        <div className="mm-agenda-cards">
          {[
            { key: 'summary', no: '01', title: tr('11月经营总结', '11월 경영실적'), hint: tr('经营结果与客观分析', '월간 실적 및 주요 분석'), value: ko ? summaryKoDraft : summaryDraft, set: ko ? setSummaryKoDraft : setSummaryDraft },
            { key: 'direction', no: '02', title: tr('2027年经营方向', '2027년 경영 방향'), hint: tr('目标、渠道、产品与市场计划', '목표·채널·제품·시장 계획'), value: ko ? directionKoDraft : directionDraft, set: ko ? setDirectionKoDraft : setDirectionDraft },
            { key: 'keyIssues', no: '03', title: tr('主要问题及协调事项', '주요 현안 및 협의·결정 사항'), hint: tr('需总部确认或跨部门解决', '본사 확인 및 부서 간 해결 필요'), value: ko ? keyIssuesKoDraft : keyIssuesDraft, set: ko ? setKeyIssuesKoDraft : setKeyIssuesDraft }
          ].map(item => (
            <button type="button" key={item.key} className={'mm-agenda-card' + (activeNoteSection === item.key ? ' active' : '')} onClick={() => setActiveNoteSection(item.key)}>
              <span className="mm-agenda-card-no">{item.no}</span>
              <span className="mm-agenda-card-copy"><b>{item.title}</b><small>{item.hint}</small><em>{item.value?.trim() ? item.value.trim().replace(/\\s+/g, ' ').slice(0, 76) : tr('尚未填写', '아직 작성되지 않았습니다')}</em></span>
              <span className="mm-agenda-card-arrow">›</span>
            </button>
          ))}
        </div>
        <div className="mm-agenda-editor">
          {(() => {
            const fields = {
              summary: { title: tr('11月经营总结', '11월 경영실적'), value: ko ? summaryKoDraft : summaryDraft, set: ko ? setSummaryKoDraft : setSummaryDraft, placeholder: tr('经营收入、毛利、渠道结构及平台费用分析…', '매출·매출총이익·채널 구성·플랫폼 비용 분석…') },
              direction: { title: tr('2027年经营方向', '2027년 경영 방향'), value: ko ? directionKoDraft : directionDraft, set: ko ? setDirectionKoDraft : setDirectionDraft, placeholder: tr('年度目标、渠道策略、产品线、韩国设计协同及展会计划…', '연간 목표·채널 전략·제품군·한국 디자인 협업·전시회 계획…') },
              keyIssues: { title: tr('主要问题及协调事项', '주요 현안 및 협의·결정 사항'), value: ko ? keyIssuesKoDraft : keyIssuesDraft, set: ko ? setKeyIssuesKoDraft : setKeyIssuesDraft, placeholder: tr('质量问题、包装方案、出口价格及需要总部决策的事项…', '품질·포장 방안·수출가격·본사 결정 필요사항…') }
            };
            const field = fields[activeNoteSection] || fields.summary;
            return <label className="mm-agenda-field"><span><b>{field.title}</b><small>{tr('报告内容', '보고 내용')}</small></span><textarea value={field.value} onChange={e => field.set(e.target.value)} placeholder={field.placeholder} disabled={!canEdit} /></label>;
          })()}
        </div>
      </div>
      <div className="mm-save-row">
        {currentContentRow?.updated_at && <small>{tr('最近更新', '최근 수정')} · {new Date(currentContentRow.updated_at).toLocaleString(ko ? 'ko-KR' : 'zh-CN')}</small>}
        {canEdit && <button className="mm-primary-btn" onClick={saveMeetingNotes} disabled={saving}>{saving ? tr('保存中…', '저장 중…') : tr('保存会议内容', '회의 내용 저장')}</button>}
      </div>
    </Panel>


  </div>;
}
