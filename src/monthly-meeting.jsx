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

export default function MonthlyMeetingReport({ supabase, session, membership, lang = 'zh', displayCompanyName }) {
  const ko = lang === 'ko';
  const tr = (zh, kr) => ko ? kr : zh;
  const canEdit = ['admin', 'editor'].includes(membership?.role);
  const [overview, setOverview] = useState({ sales: [], profit: [], expenses: [] });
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
        supabase.from('monthly_meeting_content').select('month_start,content,updated_at').order('month_start')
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
  }, [overview, contents]);

  useEffect(() => {
    if (months.length && !months.includes(month)) {
      const complete = contents.filter(x => x.content?.expensesExcel).map(x => x.month_start).sort();
      setMonth(complete[complete.length - 1] || months[months.length - 1]);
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

  const getExpenses = (content, monthStart) => {
    // Callers may pass either YYYY-MM or YYYY-MM-DD. Normalize before comparing.
    const normalizedMonth = safeMonth(monthStart);
    if (normalizedMonth >= '2026-11') {
      const rows = overview.expenses.filter(x => safeMonth(x.month_start) === normalizedMonth && String(x.source_row_ref || '').endsWith('|period_total'));
      const wanted = ['sales_expense_total', 'admin_expense_total', 'finance_cost_total'];
      if (normalizedMonth === '2026-11') wanted.push('tax_surcharge');
      const found = rows.filter(x => wanted.includes(x.category));
      const coreFound = found.filter(x => ['sales_expense_total', 'admin_expense_total', 'finance_cost_total'].includes(x.category));
      const labels = {
        sales_expense_total: '销售费用',
        admin_expense_total: '管理费用',
        finance_cost_total: '财务费用',
        tax_surcharge: '税金及附加'
      };
      return found.length ? {
        total: found.reduce((n, x) => n + Number(x.amount || 0), 0),
        detail: Array.isArray(content?.expenseBreakdown)
          ? content.expenseBreakdown.map(x => ({
              label: ko ? ({
                '工资及社保': '급여 및 사회보험',
                '物流仓储': '물류/창고',
                '推广费': '마케팅비',
                '服务费': '대행수수료',
                '业务报销': '사무비용',
                '其他': '기타',
                '税金及附加（单列）': '세금 및 부가세',
                '税金及附加': '세금 및 부가세'
              }[x.label] || x.label) : x.label,
              amount: Number(x.amount || 0)
            }))
          : found.map(x => ({ label: ko ? ({
              '销售费用': '판매비',
              '管理费用': '관리비',
              '财务费用': '재무비용',
              '税金及附加': '세금 및 부가세'
            }[labels[x.category]] || labels[x.category] || x.item_name) : (labels[x.category] || x.item_name), amount: Number(x.amount || 0) })),
        source: normalizedMonth === '2026-11' ? '金蝶损益表费用确认·六项管理分类' : '金蝶损益表费用确认',
        ready: coreFound.length === 3
      } : { total: null, detail: [], source: '费用数据待补充', ready: false };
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
  const giftQty = currentProfit.filter(x => Number(x.revenue || 0) === 0 && Number(x.cost || 0) > 0).reduce((n, x) => n + Number(x.qty || 0), 0);
  const targetInclVat = currentContent.targetSalesInclVat == null ? null : Number(currentContent.targetSalesInclVat);
  const targetExVat = currentContent.targetSalesExVat != null ? Number(currentContent.targetSalesExVat) : targetInclVat === null ? null : targetInclVat / 1.13;
  const targetAchievement = targetExVat && revenue ? revenue / targetExVat * 100 : null;
  const marketingItems = overview.expenses.filter(x =>
    x.category === 'marketing' &&
    String(x.source_row_ref || '').startsWith('manual_input|') &&
    String(x.source_row_ref || '').endsWith('|detail') &&
    !['excluded', 'superseded'].includes(x.record_status)
  );
  const monthlyAdTotal = targetMonth => {
    const rows = marketingItems.filter(x => safeMonth(x.month_start) === safeMonth(targetMonth));
    return rows.length ? sum(rows, 'amount') : null;
  };
  const adTotalExVat = monthlyAdTotal(month);
  const adRatio = adTotalExVat !== null && revenue ? adTotalExVat / revenue * 100 : null;
  const priorAd = monthlyAdTotal(priorMonth);
  const aggregatePlatforms = (rows, targetMonth) => PLATFORMS.map(p => {
    const list = rows.filter(x => String(x.customer || '').includes(p.label));
    const sales = sum(list, 'revenue');
    const cost = sum(list, 'cost');
    const gross = sum(list, 'gross') || sales - cost;
    const adRows = marketingItems.filter(x =>
      safeMonth(x.month_start) === safeMonth(targetMonth) &&
      String(x.item_name || '').startsWith(p.label + '-')
    );
    const ad = adRows.length ? sum(adRows, 'amount') : null;
    return {
      ...p, sales, qty: sum(list, 'qty'), cogs: list.length ? cost : null,
      margin: list.length && sales ? gross / sales * 100 : null,
      ad, adRatio: ad !== null && sales ? ad / sales * 100 : null,
      coverage: list.length ? 100 : null
    };
  });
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
    return { ...p, cogs: profit ? profit.cost : null, gross: profit ? profit.gross : null, margin: profit && profit.revenue ? profit.gross / profit.revenue * 100 : null, costRate: profit && profit.revenue ? profit.cost / profit.revenue * 100 : null };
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
    const row = contents.find(x => safeMonth(x.month_start) === m);
    const target = row?.content?.targetSalesExVat != null
      ? Number(row.content.targetSalesExVat)
      : row?.content?.targetSalesInclVat == null ? null : Number(row.content.targetSalesInclVat) / 1.13;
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
    <div className="mm-source-note">{tr('公司及平台销售收入、数量与产品成本统一取金蝶销售利润表；平台营销及服务费用取财务明细中的1.06税率折算后金额。', '회사 및 플랫폼 매출·수량·제품원가는 金蝶 판매이윤표 기준으로 통일하고, 플랫폼 광고비는 재무 상세자료의 6% 세금 제외 금액을 사용합니다.')}</div>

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
        <Kpi label={tr('销售收入 · 不含税', '매출액 · 부가세 제외')} value={MONEY(revenue)} hint={tr('金蝶销售利润表', '金蝶 판매명세')} change={changeRate(revenue, priorRevenue)} />
        <Kpi label={tr('产品销售成本', '제품 판매원가')} value={MONEY(cogs)} hint={tr('金蝶销售利润表', '金蝶 판매이윤표')} change={changeRate(cogs, priorCogs)} />
        <Kpi label={tr('赠品数量', '증정수량')} value={NUMBER(giftQty)} hint={tr('销售收入为0且发生产品成本的记录', '매출 0원·제품원가 발생 내역')} />
        <Kpi label={tr('销售毛利', '매출총이익')} value={grossProfit === null ? '—' : MONEY(grossProfit)} hint={tr('按销售利润表汇总', '판매이윤표 기준')} change={changeRate(grossProfit, priorGrossProfit)} />
        <Kpi label={tr('经营费用', '경영비용')} value={currentExpenses.total === null ? '—' : MONEY(currentExpenses.total)} hint={currentExpenses.source} change={expenseChange} />
        <Kpi label={tr('经营结余 · 参考', '경상 잔액 · 참고')} value={operatingProfit === null ? '—' : MONEY(operatingProfit)} hint={tr('销售收入－产品成本－经营费用', '매출－제품원가－경영비용')} change={changeRate(operatingProfit, priorOperatingProfit)} />
        <Kpi label={tr('经营费用率', '경영비용률')} value={revenue && currentExpenses.total !== null ? (currentExpenses.total / revenue * 100).toFixed(1) + '%' : '—'} hint={tr('经营费用 ÷ 销售收入', '경영비용 ÷ 매출')} />
        <Kpi label={tr('目标达成率', '목표 달성률')} value={targetAchievement === null ? '—' : targetAchievement.toFixed(1) + '%'} hint={tr('不含税目标口径', '부가세 제외 목표 기준')} />
        <Kpi label={tr('平台营销及服务费用 · 不含税', '플랫폼 마케팅·서비스 비용 · 부가세 제외')} value={adTotalExVat === null ? '—' : MONEY(adTotalExVat)} hint={tr('Excel 原表 ÷1.06', '엑셀 원본 ÷1.06')} change={changeRate(adTotalExVat, priorAd)} />
        <Kpi label={tr('平台费用率', '플랫폼 비용률')} value={adRatio === null ? '—' : adRatio.toFixed(1) + '%'} hint={tr('平台费用 ÷ 公司销售收入', '플랫폼 비용 ÷ 회사 매출')} />
      </div>
      <div className="mm-footnote">{tr('费用按来源口径显示：2026年1–10月采用会议 Excel 原表，其中营销费用按6%税率折算不含税；2026年11月费用采用本月损益表确认的销售费用、管理费用、财务费用及税金及附加；平台广告明细独立展示，不重复计入。销售收入与产品成本统一来自金蝶销售利润表。经营结余仅作管理参考。', '비용은 원천 기준으로 표시: 2026년 1~10월 회의 Excel 원본을 사용하고 광고비는 6% 세금 제외 환산합니다. 2026년 11월 비용은 당월 손익표에서 확인한 판매비·관리비·재무비용·세금 및 부가금을 반영하고, 플랫폼 광고 상세는 중복 합산하지 않습니다. 매출과 제품원가는 金蝶销售利润表 기준입니다. 영업 잔액은 관리 참고치입니다.')}</div>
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

    <Panel title={tr('02 · 平台经营分析', '02 · 플랫폼별 경영분석')} sub={tr('平台销售收入、数量、产品成本均按金蝶销售利润表中的客户及产品明细直接汇总，不再二次折税或按其他平台数据分摊。', '플랫폼 매출·수량·제품원가는 金蝶 판매이윤표의 거래처·제품 상세를 직접 합산하며, 세금을 다시 차감하거나 다른 플랫폼 자료로 배분하지 않습니다.')}>
      <div className="mm-table-wrap">
        <table className="mm-table">
          <thead><tr>
            <th>{tr('平台', '플랫폼')}</th><th>{tr('销售额', '매출액')}</th><th>{tr('环比', '전월비')}</th><th>{tr('产品成本', '제품원가')}</th><th>{tr('环比', '전월비')}</th><th>{tr('平台费用', '플랫폼 비용')}</th><th>{tr('费用环比', '비용 전월비')}</th><th>{tr('费用率', '비용률')}</th><th>{tr('毛利率', '매출총이익률')}</th>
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
      <div className="mm-footnote">{tr('平台营销及服务费用取 finance_monthly_items 中各平台明细（已按6%税率折算不含税）；站外推广、第三方费用不分摊至四个平台。', '광고비는 finance_monthly_items의 플랫폼별 상세자료(6% 세금 제외)를 사용하며, 외부홍보·제3자 비용은 4개 플랫폼에 임의 배분하지 않습니다.')}</div>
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
      <Panel title={tr('03 · 年度目标与实际销售', '03 · 연간 목표매출 및 실제매출')} sub={tr('目标销售额按13%税率换算为不含税；实际销售额取金蝶销售利润表。', '목표매출은 13% 세금 제외 환산, 실제매출은 金蝶 판매명세 기준.')}>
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
      <Panel title={tr('05 · 产品销售 TOP 10', '05 · 제품별 매출 TOP 10')} sub={tr('按金蝶销售利润表排序，可切换销售额、销量、成本率及毛利率。', '金蝶 판매명세 기준. 매출액·판매수량·원가율·이익률로 정렬 전환.')}>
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
