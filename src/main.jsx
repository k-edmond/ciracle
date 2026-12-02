import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import './style.css';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

const money = (value) => Number(value || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const count = (value) => Number(value || 0).toLocaleString('zh-CN');
const platformNames = { tmall: '天猫', jd: '京东', douyin: '抖音', xhs: '小红书' };

function App() {
  const [session, setSession] = useState(null);
  const [membership, setMembership] = useState(null);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState(null);
  const [reportState, setReportState] = useState('idle');
  const [platformRows, setPlatformRows] = useState([]);

  useEffect(() => {
    if (!supabase) { setLoading(false); return; }
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    let alive = true;
    async function loadMember() {
      if (!supabase || !session?.user) { setMembership(null); setLoading(false); return; }
      setLoading(true); setError('');
      const { data, error: memberError } = await supabase.from('app_users').select('display_name, role, is_active').eq('user_id', session.user.id).maybeSingle();
      if (!alive) return;
      if (memberError) { setError('无法验证成员权限：' + memberError.message); setMembership({ denied: true }); }
      else if (!data || !data.is_active) setMembership({ denied: true });
      else setMembership(data);
      setLoading(false);
    }
    loadMember();
    return () => { alive = false; };
  }, [session]);

  useEffect(() => {
    let alive = true;
    async function loadReport() {
      if (!supabase || !session || !membership || membership.denied) { setReport(null); setPlatformRows([]); return; }
      setReportState('loading');
      const { data, error: queryError } = await supabase.from('weekly_batches')
        .select('id, week_start, week_end, period_type, status, totals_json')
        .eq('period_type', 'monthly').eq('status', 'confirmed')
        .order('week_end', { ascending: false }).limit(1).maybeSingle();
      if (!alive) return;
      if (queryError) { setReportState('error'); setError('报表读取失败：' + queryError.message); return; }
      setReport(data || null);
      if (!data) { setPlatformRows([]); setReportState('empty'); return; }
      const [{ data: lines, error: linesError }, { data: gifts, error: giftsError }] = await Promise.all([
        supabase.from('sales_lines').select('platform, quantity, source_amount, refund_amount, adjusted_amount').eq('batch_id', data.id),
        supabase.from('gift_lines').select('platform, quantity').eq('batch_id', data.id)
      ]);
      if (!alive) return;
      if (linesError || giftsError) {
        setPlatformRows([]);
        setError('平台明细读取失败：' + (linesError?.message || giftsError?.message));
      } else {
        const grouped = {};
        for (const row of (lines || [])) {
          const key = String(row.platform || '').toLowerCase();
          if (!grouped[key]) grouped[key] = { platform: key, rows: 0, qty: 0, amount: 0, refunds: 0, adjusted: 0, gifts: 0 };
          grouped[key].rows += 1;
          grouped[key].qty += Number(row.quantity || 0);
          grouped[key].amount += Number(row.source_amount || 0);
          grouped[key].refunds += Number(row.refund_amount || 0);
          grouped[key].adjusted += Number(row.adjusted_amount || 0);
        }
        for (const row of (gifts || [])) {
          const key = String(row.platform || '').toLowerCase();
          if (!grouped[key]) grouped[key] = { platform: key, rows: 0, qty: 0, amount: 0, refunds: 0, adjusted: 0, gifts: 0 };
          grouped[key].gifts += Number(row.quantity || 0);
        }
        setPlatformRows(Object.values(grouped).sort((a,b) => (b.adjusted || 0) - (a.adjusted || 0)));
        const detailTotal = Object.values(grouped).reduce((sum, row) => sum + row.adjusted, 0);
        if (Math.abs(detailTotal - Number(data.totals_json?.adjusted || 0)) > 0.02) {
          setError('提示：平台明细合计与月报总额存在差异，平台明细暂按原始批次展示，请以确认月报总额为准。');
        }
      }
      setReportState('ready');
    }
    loadReport();
    return () => { alive = false; };
  }, [session, membership]);

  const totals = report?.totals_json || {};
  const signIn = async (event) => {
    event.preventDefault(); if (!supabase) return;
    setBusy(true); setError('');
    const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (authError) setError('登录失败：' + authError.message);
    setBusy(false);
  };
  const signOut = async () => { await supabase?.auth.signOut(); setReport(null); setMembership(null); };

  if (!supabase) return <div className="center-page"><section className="login-card"><Brand/><h1>系统配置尚未完成</h1><p>请在 Netlify 的环境变量中设置 Supabase URL 与 Publishable Key，然后重新部署。</p><code>VITE_SUPABASE_URL</code><code>VITE_SUPABASE_PUBLISHABLE_KEY</code></section></div>;
  if (!session) return <div className="center-page"><form className="login-card" onSubmit={signIn}><Brand/><h1>管理系统登录</h1><p>请输入已获授权的公司账户。</p><label>登录邮箱</label><input type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="username" required/><label>密码</label><input type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" required/><button disabled={busy}>{busy ? '正在登录…' : '登录系统'}</button>{error && <div className="error">{error}</div>}<small className="privacy">仅授权成员可访问公司经营数据</small></form></div>;
  if (loading) return <div className="center-page"><div className="loading">正在验证账户权限…</div></div>;
  if (membership?.denied) return <div className="center-page"><section className="login-card"><Brand/><h1>账户尚未授权</h1><p>该登录账户尚未加入 CIRACLE Sales Compass。请由系统管理员将此账户加入成员名单。</p><button className="secondary" onClick={signOut}>退出登录</button></section></div>;

  return <div className="shell">
    <aside className="sidebar"><Brand/><div className="nav-label">经营分析</div><div className="nav-item active">经营总览</div><div className="nav-item">平台销售分析</div><div className="nav-item">产品与品类分析</div><div className="nav-item">退款与调整</div><div className="nav-label">数据管理</div><div className="nav-item">Excel 数据导入</div><div className="nav-item">产品编码映射</div><div className="nav-item">导入版本记录</div><div className="sidebar-foot">上海稀拉克儿生物科技有限公司<br/>CIRACLE · 管理驾驶舱</div></aside>
    <main className="main"><header className="topbar"><div><div className="eyebrow">CIRACLE · MANAGEMENT REPORT</div><h1>经营总览</h1><p>线上渠道销售数据分析</p></div><div className="user-area"><span>{membership?.display_name || session.user.email} · {membership?.role}</span><button className="logout" onClick={signOut}>退出</button></div></header>
      <section className="status"><span className="dot ok"></span><div><b>数据库已连接 · 已验证成员权限</b><p>仅显示已确认的月度报表；历史原始上传记录保持不变。</p></div></section>
      <section className="section-head"><div><h2>最新确认月报</h2><p>{report ? report.week_start + ' 至 ' + report.week_end : '尚无可显示的月度报表'}</p></div><span className="tag">{report?.id || (reportState === 'loading' ? '读取中' : '等待数据')}</span></section>
      {report ? <><div className="metrics"><Metric label="商品销售额" value={'¥' + money(totals.amount)} hint="原始销售金额"/><Metric label="退款金额" value={'¥' + money(totals.refunds)} hint="退款及退货金额"/><Metric label="销售净额" value={'¥' + money(totals.adjusted)} hint="销售额扣除退款及调整"/><Metric label="商品销量" value={count(totals.qty)} hint="商品销售件数"/></div><div className="metrics secondary-metrics"><Metric label="赠品数量" value={count(totals.gifts)} hint="独立统计，不计入商品销量"/><Metric label="其他调整" value={'¥' + money(totals.adjustments)} hint="按已确认报表记录"/></div></> : <div className="empty-panel">{reportState === 'loading' ? '正在读取已确认的月度报表…' : reportState === 'error' ? '报表读取异常，请检查数据权限。' : '数据库中暂无已确认的月度报表。'}</div>}
      <section className="panel"><div className="panel-head"><div><h2>平台销售表现</h2><p>仅统计当前确认月报对应批次的原始商品明细</p></div><span className="tag">{platformRows.length ? '批次明细' : '暂无明细'}</span></div>{platformRows.length ? <div className="table-wrap"><table className="sales-table"><thead><tr><th>平台</th><th>商品销售额</th><th>退款金额</th><th>销售净额</th><th>销量</th><th>赠品</th></tr></thead><tbody>{platformRows.map(row=><tr key={row.platform}><td>{platformNames[row.platform] || row.platform}</td><td>¥{money(row.amount)}</td><td>¥{money(row.refunds)}</td><td className="strong-cell">¥{money(row.adjusted)}</td><td>{count(row.qty)}</td><td>{count(row.gifts)}</td></tr>)}</tbody></table></div> : <div className="empty-panel compact">当前月报批次没有可读取的平台明细。</div>}</section>
      <section className="panel"><div className="panel-head"><div><h2>统一数据规则</h2><p>经营报表统计原则</p></div></div><div className="rules"><div><b>重复数据</b><span>同一来源、同一期间仅选一个有效版本，原始上传记录保留。</span></div><div><b>非商品收入</b><span>952765037457 归类为会员注册收入，不计入商品销售额、销量及赠品。</span></div><div><b>产品编码</b><span>英文编码不区分大小写，f-31 与 F-31 视为同一产品。</span></div><div><b>期间汇总</b><span>周、月、年报表基于原始订单明细重算，不叠加重叠快照。</span></div></div></section>
      {error && <div className="error inline-error">{error}</div>}<footer>内部经营管理报表 · CIRACLE</footer>
    </main>
  </div>;
}

function Brand(){return <div className="brand"><span className="mark">C</span><div><b>CIRACLE</b><small>SALES COMPASS</small></div></div>}
function Metric({label,value,hint}){return <article className="metric"><span>{label}</span><strong>{value}</strong><small>{hint}</small></article>}

createRoot(document.getElementById('root')).render(<App/>);
