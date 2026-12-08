import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer, BarChart, Bar, ComposedChart, LineChart, Line, XAxis, YAxis,
  CartesianGrid, Tooltip, Legend, PieChart, Pie, Cell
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

export default function MonthlyMeetingReport({ supabase, session, membership, lang = 'zh' }) {
  const ko = lang === 'ko';
  const tr = (zh, kr) => ko ? kr : zh;
  const canEdit = ['admin', 'editor'].includes(membership?.role);
  const [overview, setOverview] = useState({ sales: [], profit: [], expenses: [] });
  const [contents, setContents] = useState([]);
  const [batches, setBatches] = useState([]);
  const [platformLines, setPlatformLines] = useState([]);
  const [month, setMonth] = useState('2026-10-01');
  const [selectedProduct, setSelectedProduct] = useState('');
  const [productMetric, setProductMetric] = useState('margin');
  const [loading, setLoading] = useState(true);
  const [platformLoading, setPlatformLoading] = useState(false);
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
        supabase.from('weekly_batches').select('id,week_start,week_end,period_type,status').in('period_type', ['monthly', 'auto']).eq('status', 'confirmed').order('week_start')
      ]);
      if (!alive) return;
      const failed = results.find(x => x.error);
      if (failed) {
        setError(failed.error.message || tr('读取月度会议资料失败', '월간회의 자료를 불러오지 못했습니다.'));
        setLoading(false);
        return;
      }
      const data = results[0].data || {};
      setOverview({
        sales: (data.sales || []).map(x => ({ ...x, amount: Number(x.amount || 0), qty: Number(x.qty || 0), month: safeMonth(x.sale_date) })),
        profit: (data.profit || []).map(x => ({ ...x, revenue: Number(x.revenue || 0), cost: Number(x.cost || 0), gross: Number(x.gross || 0), qty: Number(x.qty || 0), month: safeMonth(x.sale_date) })),
        expenses: data.expenses || []
      });
      const nextContents = (results[1].data || []).map(x => ({ month_start: x.month_start, content: x.content || {}, updated_at: x.updated_at }));
      setContents(nextContents);
      setBatches(results[2].data || []);
      setLoading(false);
    }
    load();
    return () => { alive = false; };
  }, [supabase]);

  const months = useMemo(() => {
    const now = new Date();
    const currentMonthKey = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
    const all = new Set([...overview.sales.map(x => x.month), ...overview.profit.map(x => x.month)]);
    return [...all].filter(x => x && x < currentMonthKey).sort().map(x => x + '-01');
  }, [overview, contents, batches]);

  useEffect(() => {
    if (months.length && !months.includes(month)) {
      const complete = contents.filter(x => x.content?.expensesExcel).map(x => x.month_start).sort();
      setMonth(complete[complete.length - 1] || months[months.length - 1]);
    }
  }, [months, month, contents]);

  useEffect(() => {
    let alive = true;
    async function loadPlatformLines() {
      setPlatformLoading(true);
      const prior = previousMonth(month);
      const pick = key => {
        const candidates = batches.filter(b => b.week_start === key && (b.period_type === 'monthly' || (b.period_type === 'auto' && b.week_end === monthEnd(key))));
        return candidates.find(b => b.period_type === 'monthly') || candidates[0] || null;
      };
      const chosenBatches = [pick(month), pick(prior)].filter(Boolean);
      const ids = chosenBatches.map(b => b.id);
      if (!ids.length) {
        setPlatformLines([]);
        setPlatformLoading(false);
        return;
      }
      const { data, error: queryError } = await supabase.from('sales_lines')
        .select('batch_id,platform,product_code,product_name,spec,quantity,source_amount,refund_amount,adjusted_amount')
        .in('batch_id', ids);
      if (!alive) return;
      if (queryError) setError(queryError.message);
      const batchMonth = new Map(chosenBatches.map(b => [b.id, b.week_start]));
      setPlatformLines((data || []).map(x => ({ ...x, month_start: batchMonth.get(x.batch_id), quantity: Number(x.quantity || 0), adjusted_amount: Number(x.adjusted_amount || 0) })));
      setPlatformLoading(false);
    }
    if (month) loadPlatformLines();
    return () => { alive = false; };
  }, [supabase, batches, month]);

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

  const getExpenses = (content, monthStart) => {
    if (monthStart >= '2026-12-01') {
      const rows = overview.expenses.filter(x => x.month_start === monthStart && String(x.source_row_ref || '').endsWith('|period_total'));
      const wanted = ['sales_expense_total', 'admin_expense_total', 'finance_cost_total'];
      const found = rows.filter(x => wanted.includes(x.category));
      return found.length ? {
        total: found.reduce((n, x) => n + Number(x.amount || 0), 0),
        detail: found.map(x => ({ label: x.category === 'sales_expense_total' ? '销售费用合计' : x.category === 'admin_expense_total' ? '管理费用合计' : '财务费用合计', amount: Number(x.amount || 0) })),
        source: '科目余额表',
        ready: found.length === 3
      } : { total: null, detail: [], source: '科目余额表待上传', ready: false };
    }
    const e = content?.expensesExcel;
    if (!e) return { total: null, detail: [], source: tr('Excel 비용자료 없음', '엑셀 비용자료 없음'), ready: false };
    const detail = [
      ['物流费用', e.logistics], ['营销费用（不含税）', e.marketing == null ? null : Number(e.marketing) / 1.06], ['个人报销费用', e.reimbursement],
      ['检测及备案', e.testingFiling], ['工资及保险', e.payrollInsurance], ['其他', e.other]
    ].filter(x => x[1] !== null && x[1] !== undefined).map(x => ({ label: x[0], amount: Number(x[1] || 0) }));
    return { total: detail.reduce((n, x) => n + x.amount, 0), detail, source: 'Excel 原表', ready: true };
  };
  const currentExpenses = getExpenses(currentContent, month);
  const priorExpenses = getExpenses(priorContent, priorMonth);
  const operatingProfit = currentExpenses.ready ? revenue - cogs - currentExpenses.total : null;
  const priorOperatingProfit = priorExpenses.ready ? priorRevenue - priorCogs - priorExpenses.total : null;

  const costRate = revenue && currentProfit.length ? cogs / revenue * 100 : null;
  const priorCostRate = priorRevenue && priorProfit.length ? priorCogs / priorRevenue * 100 : null;
  const grossRate = revenue && grossProfit !== null ? grossProfit / revenue * 100 : null;
  const targetInclVat = currentContent.targetSalesInclVat == null ? null : Number(currentContent.targetSalesInclVat);
  const targetExVat = currentContent.targetSalesExVat != null ? Number(currentContent.targetSalesExVat) : targetInclVat === null ? null : targetInclVat / 1.13;
  const targetAchievement = targetExVat && revenue ? revenue / targetExVat * 100 : null;
  const marketing = currentContent.marketingInclVat || {};
  const marketingNet = currentContent.marketingExVat || {};
  const adTotalInclVat = marketing.total == null ? null : Number(marketing.total);
  const adTotalExVat = marketingNet.total != null ? Number(marketingNet.total) : adTotalInclVat === null ? null : adTotalInclVat / 1.06;
  const adRatio = adTotalExVat !== null && revenue ? adTotalExVat / revenue * 100 : null;
  const priorMarketing = priorContent.marketingInclVat || {};
  const priorMarketingNet = priorContent.marketingExVat || {};
  const priorAd = priorMarketingNet.total != null ? Number(priorMarketingNet.total) : priorMarketing.total == null ? null : Number(priorMarketing.total) / 1.06;
  const priorAdRatio = priorAd !== null && priorRevenue ? priorAd / priorRevenue * 100 : null;

  const currentPlatformLines = platformLines.filter(x => x.month_start === month);
  const priorPlatformLines = platformLines.filter(x => x.month_start === priorMonth);
  const unitCostMap = useMemo(() => {
    const map = new Map();
    for (const row of currentProfit) {
      if (!row.code) continue;
      const key = String(row.code).trim().toUpperCase();
      const p = map.get(key) || { qty: 0, cost: 0 };
      p.qty += Number(row.qty || 0);
      p.cost += Number(row.cost || 0);
      map.set(key, p);
    }
    for (const p of map.values()) p.unitCost = p.qty ? p.cost / p.qty : null;
    return map;
  }, [currentProfit]);
  const priorUnitCostMap = useMemo(() => {
    const map = new Map();
    for (const row of priorProfit) {
      if (!row.code) continue;
      const key = String(row.code).trim().toUpperCase();
      const p = map.get(key) || { qty: 0, cost: 0 };
      p.qty += Number(row.qty || 0);
      p.cost += Number(row.cost || 0);
      map.set(key, p);
    }
    for (const p of map.values()) p.unitCost = p.qty ? p.cost / p.qty : null;
    return map;
  }, [priorProfit]);

  const aggregatePlatforms = (rows, costs, content) => PLATFORMS.map(p => {
    const list = rows.filter(x => x.platform === p.key);
    const raw = sum(list, 'adjusted_amount');
    const salesExVat = raw / 1.13;
    const qty = sum(list, 'quantity');
    const knownCost = list.reduce((n, x) => {
      const unit = costs.get(String(x.product_code || '').trim().toUpperCase())?.unitCost;
      return n + (unit === null || unit === undefined ? 0 : Number(x.quantity || 0) * unit);
    }, 0);
    const covered = list.filter(x => costs.get(String(x.product_code || '').trim().toUpperCase())?.unitCost !== null && costs.get(String(x.product_code || '').trim().toUpperCase())?.unitCost !== undefined).length;
    const adKey = p.key === 'douyin' ? 'douyin' : p.key === 'xhs' ? 'xhs' : p.key;
    const adIncl = content?.marketingInclVat?.[adKey];
    const adNet = content?.marketingExVat?.[adKey];
    const legacyKey = p.key === 'douyin' ? 'qianchuan' : p.key === 'xhs' ? 'offsite' : p.key;
    const legacyIncl = content?.marketingInclVat?.[legacyKey];
    const adEx = adNet != null ? Number(adNet) : (adIncl ?? legacyIncl) == null ? null : Number(adIncl ?? legacyIncl) / 1.06;
    return {
      ...p, sales: salesExVat, qty, cogs: list.length && covered === list.length ? knownCost : null,
      margin: list.length && covered === list.length && salesExVat ? (salesExVat - knownCost) / salesExVat * 100 : null,
      ad: adEx, adRatio: adEx !== null && salesExVat ? adEx / salesExVat * 100 : null,
      coverage: list.length ? covered / list.length * 100 : null
    };
  });
  const platformRows = aggregatePlatforms(currentPlatformLines, unitCostMap, currentContent);
  const priorPlatformRows = aggregatePlatforms(priorPlatformLines, priorUnitCostMap, priorContent);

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
    return { ...p, cogs: profit ? profit.cost : null, gross: profit ? profit.gross : null, margin: profit && profit.revenue ? profit.gross / profit.revenue * 100 : null, costRate: profit && profit.revenue ? profit.cost / profit.revenue * 100 : null };
  });
  const metricValue = p => productMetric === 'margin' ? p.margin : productMetric === 'cost' ? p.costRate : productMetric === 'qty' ? p.qty : p.sales;
  const rankedProducts = [...products].sort((a, b) => Number(metricValue(b) ?? -Infinity) - Number(metricValue(a) ?? -Infinity)).slice(0, 10);
  const selected = products.find(p => p.code === selectedProduct) || rankedProducts[0] || null;
  const customers = new Map();
  for (const row of currentSales) {
    const name = String(row.customer || '').trim() || '未分类';
    const c = customers.get(name) || { name, sales: 0, qty: 0 };
    c.sales += Number(row.amount || 0); c.qty += Number(row.qty || 0); customers.set(name, c);
  }
  const topCustomers = [...customers.values()].sort((a, b) => b.sales - a.sales).slice(0, 10);

  const annualChart = Array.from({ length: 12 }, (_, i) => {
    const m = '2026-' + String(i + 1).padStart(2, '0');
    const row = contents.find(x => safeMonth(x.month_start) === m);
    const target = row?.content?.targetSalesInclVat == null ? null : Number(row.content.targetSalesInclVat) / 1.13;
    const actual = overview.sales.filter(x => x.month === m).reduce((n, x) => n + Number(x.amount || 0), 0);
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
  const [activeNoteSection, setActiveNoteSection] = useState('issues');
  useEffect(() => {
    setIssueDraft(currentContent.issues || '');
    setDiscussionDraft(currentContent.discussion || '');
    setDecisionDraft(currentContent.decisions || '');
    setActionDraft(currentContent.actions || '');
  }, [month, currentContentVersion]);

  const saveMeetingNotes = () => saveContent({ issues: issueDraft, discussion: discussionDraft, decisions: decisionDraft, actions: actionDraft });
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
        <h2>{tr('月度经营会议', '월간 경영회의')}</h2>
        <p>{tr('韩国总部 × 中国法人 · 月度经营复盘与决策', '한국 본사 × 중국 법인 · 월간 경영실적 분석 및 의사결정')}</p>
      </div>
      <div className="mm-title-controls">
        <label>{tr('회의 대상 월', '회의 대상 월')}
          <select value={month} onChange={e => setMonth(e.target.value)}>
            {months.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
        </label>
        <span className="mm-confirmed"><i />{tr('月度数据 · 已结账', '월 실적 · 확정')}</span>
      </div>
    </div>
    {error && <div className="error">{error}</div>}
    {message && <div className="success">{message}</div>}
    <div className="mm-source-note">{tr('公司销售与产品成本：金蝶销售明细及销售利润表；平台数据：已确认月度平台批次；目标及广告：会议 Excel 原表。', '회사 매출·제품원가: 金蝶 판매명세 및 판매이윤표 · 플랫폼: 확정 월간 플랫폼 자료 · 목표·광고비: 회의 엑셀 원본')}</div>

    <Panel title={tr('01 · 整体经营业绩', '01 · 전체 경영실적')} sub={tr('公司口径 · 以所选月份为分析重点，展示月度目标、实际、成本、费用及累计达成', '회사 기준 · 선택한 당월을 중심으로 월별 목표·실제·원가·비용 및 누계 달성률 표시')}>
      <div className="mm-executive-chart">
        <div className="mm-executive-chart-head">
          <div><b>{tr('月度经营指标总览', '월별 경영실적 추이')}</b><small>{tr('金额均为不含税口径；累计达成率按所选月份截止计算', '금액은 부가세 제외 기준이며 누계 달성률은 선택 월까지 계산')}</small></div>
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
              <Bar yAxisId="money" dataKey="cogs" name={tr('产品成本', '제품원가')} fill="#8b96a5" radius={[3,3,0,0]} isAnimationActive={false} />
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
          <thead><tr><th>{tr('月份', '월')}</th><th>{tr('目标', '목표')}</th><th>{tr('实际', '실제')}</th><th>{tr('产品成本', '제품원가')}</th><th>{tr('经营费用 / 支出', '경영비용·지출')}</th><th>{tr('当月达成率', '당월 달성률')}</th><th>{tr('累计达成率', '누계 달성률')}</th></tr></thead>
          <tbody>{monthlyExecutiveWithYtd.map(row => <tr key={row.monthStart} className={row.monthStart === month ? 'selected' : ''}>
            <td><b>{row.month}</b></td><td>{row.target == null ? '—' : MONEY(row.target)}</td><td>{row.actual == null ? '—' : MONEY(row.actual)}</td><td>{row.cogs == null ? '—' : MONEY(row.cogs)}</td><td>{row.expenses == null ? '—' : MONEY(row.expenses)}</td><td>{row.attainment == null ? '—' : row.attainment.toFixed(1) + '%'}</td><td>{row.monthStart <= month && row.cumulativeAchievement != null ? row.cumulativeAchievement.toFixed(1) + '%' : '—'}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="mm-kpi-grid">
        <Kpi label={tr('销售收入 · 不含税', '매출액 · 부가세 제외')} value={MONEY(revenue)} hint={tr('金蝶销售明细', '金蝶 판매명세')} change={changeRate(revenue, priorRevenue)} />
        <Kpi label={tr('产品销售成本', '제품 판매원가')} value={MONEY(cogs)} hint={tr('金蝶销售利润表', '金蝶 판매이윤표')} change={changeRate(cogs, priorCogs)} />
        <Kpi label={tr('销售毛利', '매출총이익')} value={grossProfit === null ? '—' : MONEY(grossProfit)} hint={tr('按销售利润表汇总', '판매이윤표 기준')} change={changeRate(grossProfit, priorGrossProfit)} />
        <Kpi label={tr('经营费用', '경영비용')} value={currentExpenses.total === null ? '—' : MONEY(currentExpenses.total)} hint={currentExpenses.source} change={expenseChange} />
        <Kpi label={tr('经营结余 · 参考', '경상 잔액 · 참고')} value={operatingProfit === null ? '—' : MONEY(operatingProfit)} hint={tr('销售收入－产品成本－经营费用', '매출－제품원가－경영비용')} change={changeRate(operatingProfit, priorOperatingProfit)} />
        <Kpi label={tr('经营费用率', '경영비용률')} value={revenue && currentExpenses.total !== null ? (currentExpenses.total / revenue * 100).toFixed(1) + '%' : '—'} hint={tr('经营费用 ÷ 销售收入', '경영비용 ÷ 매출')} />
        <Kpi label={tr('目标达成率', '목표 달성률')} value={targetAchievement === null ? '—' : targetAchievement.toFixed(1) + '%'} hint={tr('不含税目标口径', '부가세 제외 목표 기준')} />
        <Kpi label={tr('广告投入 · 不含税', '광고투입 · 부가세 제외')} value={adTotalExVat === null ? '—' : MONEY(adTotalExVat)} hint={tr('Excel 原表 ÷1.06', '엑셀 원본 ÷1.06')} change={changeRate(adTotalExVat, priorAd)} />
        <Kpi label={tr('广告费率', '광고비율')} value={adRatio === null ? '—' : adRatio.toFixed(1) + '%'} hint={tr('广告投入 ÷ 公司销售收入', '광고비 ÷ 회사 매출')} />
      </div>
      <div className="mm-footnote">{tr('费用按来源口径显示：2026年1–10月采用会议 Excel 原表，其中营销费用按6%税率折算不含税；2026年12月起采用科目余额表本期发生额。经营结余仅作管理参考。', '비용은 원천 기준으로 표시: 2026년 1~10월 회의 엑셀 원본 중 광고비는 6% 세금 제외 환산, 2026년 12월부터 科目余额表 당기 발생액. 경상 잔액은 관리 참고치.')}</div>
      {currentExpenses.detail.length > 0 && <div className="mm-expense-breakdown">
        <div className="mm-expense-breakdown-title">{tr('经营费用构成', '경영비용 구성')}</div>
        <div className="mm-expense-breakdown-content">
          <div className="mm-expense-list">{currentExpenses.detail.map((item, i) => <div className="mm-expense-item" key={item.label}>
            <span><i style={{ background: ['#b3263a','#7f8794','#c5a06b','#8c9f8a','#8e7c9f','#7c9db1'][i % 6] }} />{item.label}</span>
            <b>{MONEY(item.amount)}</b>
            <small>{currentExpenses.total ? (item.amount / currentExpenses.total * 100).toFixed(1) + '%' : '—'}</small>
          </div>)}</div>
          <div className="mm-expense-pie"><ResponsiveContainer width="100%" height="100%">
            <PieChart><Pie data={currentExpenses.detail} dataKey="amount" nameKey="label" innerRadius="57%" outerRadius="82%" paddingAngle={2} isAnimationActive={false}>
              {currentExpenses.detail.map((item, i) => <Cell key={item.label} fill={['#b3263a','#7f8794','#c5a06b','#8c9f8a','#8e7c9f','#7c9db1'][i % 6]} />)}
            </Pie><Tooltip formatter={v => MONEY(v)} /></PieChart>
          </ResponsiveContainer></div>
        </div>
      </div>}
    </Panel>

    <Panel title={tr('02 · 平台经营分析', '02 · 플랫폼별 경영분석')} sub={tr('平台销售额按13%税率折算不含税；平台产品成本按金蝶同产品单位成本分摊。', '플랫폼 매출은 13% 세율로 부가세 제외 환산, 플랫폼 원가는 金蝶 동일 제품 단위원가로 배분.')}>
      <div className="mm-table-wrap">
        <table className="mm-table">
          <thead><tr>
            <th>{tr('平台', '플랫폼')}</th><th>{tr('销售额', '매출액')}</th><th>{tr('环比', '전월비')}</th><th>{tr('产品成本', '제품원가')}</th><th>{tr('环比', '전월비')}</th><th>{tr('广告投入', '광고투입')}</th><th>{tr('广告环比', '광고비 전월비')}</th><th>{tr('广告占比', '광고비율')}</th><th>{tr('毛利率', '매출총이익률')}</th>
          </tr></thead>
          <tbody>{platformRows.map(row => {
            const prior = priorPlatformRows.find(x => x.key === row.key);
            const adChange = changeRate(row.ad, prior?.ad);
            return <tr key={row.key}>
              <td><b>{ko ? row.ko : row.label}</b></td>
              <td>{row.sales ? MONEY(row.sales) : '—'}</td>
              <td><span className={'mm-change ' + (changeRate(row.sales, prior?.sales) > 0 ? 'up' : 'down')}>{pct(changeRate(row.sales, prior?.sales))}</span></td>
              <td>{row.cogs === null ? '—' : MONEY(row.cogs)}</td>
              <td>{pct(changeRate(row.cogs, prior?.cogs))}</td>
              <td>{row.ad === null ? '—' : MONEY(row.ad)}</td>
              <td><span className={'mm-change ' + (adChange > 0 ? 'up' : adChange < 0 ? 'down' : 'flat')}>{pct(adChange)}</span></td>
              <td>{row.adRatio === null ? '—' : row.adRatio.toFixed(1) + '%'}</td>
              <td>{row.margin === null ? '—' : row.margin.toFixed(1) + '%'}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      <div className="mm-footnote">{tr('广告费来自 Excel：天猫、京东、千川投流（抖音）及站外推广；小红书未填写的月份显示“—”，不视为零。成本覆盖率不足时不显示毛利率。', '광고비는 엑셀 원본의 티몰·징둥·千川投流(더우인)·외부홍보 기준. 샤오홍슈 미입력은 0원이 아닌 미입력으로 표시. 원가 매칭이 부족하면 이익률을 표시하지 않음.')}</div>
      {platformLoading && <div className="mm-inline-loading">平台明细更新中…</div>}
      <div className="mm-chart-box mm-chart-short">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={platformRows}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey={ko ? 'ko' : 'label'} />
            <YAxis tickFormatter={v => '¥' + Math.round(v / 1000) + 'k'} />
            <Tooltip formatter={v => MONEY(v)} />
            <Legend />
            <Bar dataKey="sales" name={tr('销售额', '매출액')} fill="#b3263a" radius={[4,4,0,0]} isAnimationActive={false} />
            <Bar dataKey="cogs" name={tr('产品成本', '제품원가')} fill="#9aa3af" radius={[4,4,0,0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Panel>

    <div className="mm-two-col">
      <Panel title={tr('03 · 年度目标与实际销售', '03 · 연간 목표매출 및 실제매출')} sub={tr('目标销售额按13%税率换算为不含税；实际销售额取金蝶销售明细。', '목표매출은 13% 세금 제외 환산, 실제매출은 金蝶 판매명세 기준.')}>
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
        <div className="mm-footnote">{tr('目标数据取自会议 Excel 的“目标合计”行，原始含税金额保留在资料中。', '목표는 회의 엑셀의 목표 합계 행 기준이며 원본 세금 포함 금액을 보존.')}</div>
      </Panel>
      <Panel title={tr('04 · 产品成本率趋势', '04 · 제품 원가율 추이')} sub={tr('按金蝶销售收入与销售利润表成本计算', '金蝶 매출 및 판매이윤표 원가 기준')}>
        <div className="mm-chart-box">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={costTrend}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="month" />
              <YAxis unit="%" />
              <Tooltip formatter={v => v == null ? '—' : Number(v).toFixed(1) + '%'} />
              <Line type="monotone" dataKey="costRate" name={tr('产品成本率', '제품 원가율')} stroke="#b3263a" strokeWidth={3} connectNulls={false} dot={{ r: 3 }} isAnimationActive={false} />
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
      <Panel title={tr('05 · 产品销售 TOP 10', '05 · 제품별 매출 TOP 10')} sub={tr('按金蝶销售明细排序，可切换销售额、销量、成本率及毛利率。', '金蝶 판매명세 기준. 매출액·판매수량·원가율·이익률로 정렬 전환.')}>
        <div className="mm-filter-row">
          <label>{tr('排名指标', '순위 기준')}
            <select value={productMetric} onChange={e => setProductMetric(e.target.value)}>
              <option value="sales">{tr('销售额', '매출액')}</option>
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
            <thead><tr><th>#</th><th>{tr('商品编码 / 名称', '제품코드 / 제품명')}</th><th>{tr('销量', '판매수량')}</th><th>{tr('销售额', '매출액')}</th><th>{tr('成本率', '원가율')}</th><th>{tr('毛利率', '이익률')}</th></tr></thead>
            <tbody>{rankedProducts.map((p, i) => <tr key={p.code} className={selected?.code === p.code ? 'selected' : ''} onClick={() => setSelectedProduct(p.code)}>
              <td>{i + 1}</td><td><b>{p.code}</b><small>{p.name}</small></td><td>{NUMBER(p.qty)}</td><td>{MONEY(p.sales)}</td><td>{p.costRate == null ? '—' : p.costRate.toFixed(1) + '%'}</td><td>{p.margin == null ? '—' : p.margin.toFixed(1) + '%'}</td>
            </tr>)}</tbody>
          </table>
        </div>
        {selected && <div className="mm-product-detail">
          <div><small>{tr('选中产品', '선택 제품')}</small><b>{selected.code} · {selected.name}</b></div>
          <div className="mm-product-select-metrics">
            <span>{tr('销售额', '매출액')} <b>{MONEY(selected.sales)}</b></span>
            <span>{tr('产品成本', '제품원가')} <b>{selected.cogs == null ? '—' : MONEY(selected.cogs)}</b></span>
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
                <Line yAxisId="left" type="monotone" dataKey="sales" name={tr('销售额', '매출액')} stroke="#b3263a" strokeWidth={2} isAnimationActive={false} />
                <Line yAxisId="right" type="monotone" dataKey="margin" name={tr('毛利率', '이익률')} stroke="#667085" strokeWidth={2} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>}
      </Panel>
      <Panel title={tr('06 · 客户销售 TOP 10', '06 · 거래처 매출 TOP 10')} sub={tr('按金蝶销售收入排序，显示客户销售额与销售数量。', '金蝶 매출 기준 거래처 순위 · 매출액 및 판매수량.')}>
        <div className="mm-table-wrap">
          <table className="mm-table">
            <thead><tr><th>#</th><th>{tr('客户 / 업체', '거래처')}</th><th>{tr('销售额', '매출액')}</th><th>{tr('销量', '판매수량')}</th><th>{tr('销售占比', '매출비중')}</th></tr></thead>
            <tbody>{topCustomers.map((c, i) => <tr key={c.name}><td>{i + 1}</td><td><b>{c.name}</b></td><td>{MONEY(c.sales)}</td><td>{NUMBER(c.qty)}</td><td>{revenue ? (c.sales / revenue * 100).toFixed(1) + '%' : '—'}</td></tr>)}</tbody>
          </table>
        </div>
      </Panel>
    </div>

    <Panel title={tr('07 · 主要问题、讨论与决策', '07 · 주요 문제점·토론 및 의사결정')} sub={tr('会议前整理问题，会议中记录讨论，会议后留下决定与执行事项。', '회의 전 문제를 정리하고, 회의 중 토론, 회의 후 결정 및 실행사항을 기록.')}>
      <div className="mm-agenda-layout">
        <div className="mm-agenda-cards">
          {[
            { key: 'issues', no: '01', title: tr('核心问题', '핵심 문제점'), hint: tr('需要解决的经营问题', '해결이 필요한 경영 이슈'), value: issueDraft, set: setIssueDraft },
            { key: 'discussion', no: '02', title: tr('会议讨论', '회의 토론사항'), hint: tr('韩国总部与中国法人共同讨论', '한국 본사와 중국 법인의 협의'), value: discussionDraft, set: setDiscussionDraft },
            { key: 'decisions', no: '03', title: tr('最终决策', '최종 결정사항'), hint: tr('已确认的决定与待定事项', '확정 결정 및 보류 사항'), value: decisionDraft, set: setDecisionDraft },
            { key: 'actions', no: '04', title: tr('后续执行', '후속 실행사항'), hint: tr('负责人、期限与进度', '담당자 · 기한 · 진행상태'), value: actionDraft, set: setActionDraft }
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
              issues: { title: tr('核心问题', '핵심 문제점'), value: issueDraft, set: setIssueDraft, placeholder: tr('整理本月需要解决的经营问题、风险及原因…', '이번 달 해결해야 할 경영 문제와 리스크, 원인을 정리하세요…') },
              discussion: { title: tr('会议讨论', '회의 토론사항'), value: discussionDraft, set: setDiscussionDraft, placeholder: tr('记录韩国总部与中国法人需要共同讨论、确认的事项…', '한국 본사와 중국 법인이 함께 논의하고 확인할 사항을 기록하세요…') },
              decisions: { title: tr('最终决策', '최종 결정사항'), value: decisionDraft, set: setDecisionDraft, placeholder: tr('记录已确认的决定；未决定事项请明确标记待定。', '확정된 결정사항을 기록하고, 미결정 사항은 보류로 표시하세요.') },
              actions: { title: tr('后续执行', '후속 실행사항'), value: actionDraft, set: setActionDraft, placeholder: tr('事项｜负责人｜完成期限｜进度', '업무｜담당자｜완료기한｜진행상태') }
            };
            const field = fields[activeNoteSection] || fields.issues;
            return <label className="mm-agenda-field"><span><b>{field.title}</b><small>{tr('详细内容', '상세 내용')}</small></span><textarea value={field.value} onChange={e => field.set(e.target.value)} placeholder={field.placeholder} disabled={!canEdit} /></label>;
          })()}
        </div>
      </div>
      <div className="mm-save-row">
        {currentContentRow?.updated_at && <small>{tr('最近更新', '최근 수정')} · {new Date(currentContentRow.updated_at).toLocaleString(ko ? 'ko-KR' : 'zh-CN')}</small>}
        {canEdit && <button className="mm-primary-btn" onClick={saveMeetingNotes} disabled={saving}>{saving ? tr('保存中…', '저장 중…') : tr('保存会议记录', '회의 기록 저장')}</button>}
      </div>
    </Panel>

    {canEdit && <details className="mm-maintenance">
      <summary>{tr('维护本月目标与广告预算（Excel 原始含税金额）', '월간 목표 및 광고비 기준자료 관리 (엑셀 원본 세금 포함 금액)')}</summary>
      <div className="mm-maintenance-grid">
        <label>{tr('月度目标销售额（含税）', '월간 목표매출 (세금 포함)')}
          <input type="number" step="0.01" value={currentContent.targetSalesInclVat ?? ''} onChange={e => setContents(prev => {
            const next = { ...currentContent, targetSalesInclVat: e.target.value === '' ? null : Number(e.target.value) };
            return prev.some(x => x.month_start === month) ? prev.map(x => x.month_start === month ? { ...x, content: next } : x) : [...prev, { month_start: month, content: next }];
          })} />
        </label>
        {['tmall','jd','qianchuan','offsite','total'].map(key => <label key={key}>{({tmall:'天猫',jd:'京东',qianchuan:'千川投流（抖音）',offsite:'站外推广',total:'广告费用合计'})[key]}（含税）
          <input type="number" step="0.01" value={currentContent.marketingInclVat?.[key] ?? ''} onChange={e => {
            const next = { ...currentContent, marketingInclVat: { ...(currentContent.marketingInclVat || {}), [key]: e.target.value === '' ? null : Number(e.target.value) } };
            setContents(prev => prev.some(x => x.month_start === month) ? prev.map(x => x.month_start === month ? { ...x, content: next } : x) : [...prev, { month_start: month, content: next }]);
          }} />
        </label>)}
      </div>
      <div className="mm-save-row"><small>{tr('目标自动 ÷1.13；广告费用自动 ÷1.06。', '목표매출은 자동 ÷1.13, 광고비는 자동 ÷1.06.')}</small><button className="mm-primary-btn" onClick={() => saveContent(currentContent)} disabled={saving}>{saving ? tr('保存中…', '저장 중…') : tr('保存目标与广告数据', '목표·광고비 저장')}</button></div>
    </details>}
  </div>;
}
