import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import * as XLSX from 'xlsx';
import { parseOfficialFinanceWorkbook } from './lib/finance-account-parser.js';
import { parseManagementFinanceWorkbook } from './lib/finance-management-parser.js';
import { suggestFields } from './lib/import-engine.ts';
import { buildMappingOverrides, dateKey, parsePlatformFile, previewPlatformImport } from './lib/import-preview.js';
import './style.css';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

const money = (value) => Number(value || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const count = (value) => Number(value || 0).toLocaleString('zh-CN');
const platformNames = { tmall: '天猫', jd: '京东', douyin: '抖音', xhs: '小红书' };
const productNames = {
 'C-05': { zh: '稀拉克儿粉色祛痘修护液', ko: '씨라클 레드 스팟 핑크 파우더' },
 'C-06': { zh: '稀拉克儿摇摇祛痘精华液', ko: '씨라클 안티 블레미시 씨씨 파우더' },
 'C-13': { zh: '稀拉克儿毛孔清洁祛黑头鼻贴', ko: '씨라클 블랙헤드 오프 코튼 마스크' },
 'C-64': { zh: '稀拉克儿毛孔清洁祛黑头鼻贴', ko: '씨라클 블랙헤드 오프 코튼 마스크' },
 'C-65': { zh: '稀拉克儿毛孔清洁祛黑头鼻贴', ko: '씨라클 블랙헤드 오프 코튼 마스크' },
 'C-77': { zh: '稀拉克儿摇摇祛痘精华液', ko: '씨라클 안티 블레미시 씨씨 파우더' },
 'C-59': { zh: '稀拉克儿摇摇祛痘精华液', ko: '씨라클 안티 블레미시 씨씨 파우더' },
 'C-69': { zh: '稀拉克儿粉色祛痘修护液', ko: '씨라클 레드 스팟 핑크 파우더' },
 'C-30': { zh: '稀拉克儿粉色祛痘修护液（焕新配方）', ko: '씨라클 뉴 레드 스팟 핑크 파우더' },
 'C-101': { zh: '稀拉克儿粉色祛痘修护液（焕新配方）', ko: '씨라클 뉴 레드 스팟 핑크 파우더' },
 'C-102': { zh: '稀拉克儿痘后修护霜', ko: '씨라클 레드 스팟 수딩 리페어 크림' },
 'C-901': { zh: '稀拉克儿粉色祛痘修护液组合', ko: '씨라클 레드 스팟 핑크 파우더 세트' },
 'C-902': { zh: '稀拉克儿粉色祛痘修护液+摇摇精华液组合', ko: '씨라클 데이-나이트 안티 블레미시 세트' },
 'C-904': { zh: '稀拉克儿日夜多效祛痘组', ko: '씨라클 데이-나이트 안티 블레미시 세트' },
 'C-103': { zh: '稀拉克儿三效祛痘贴', ko: '씨라클 데이-나이트 수딩 애크니 패치' },
 'C-': { zh: '稀拉克儿青萃融肌洁颜油', ko: '씨라클 앱솔루트 딥 클렌징 오일' }
};
const productNameFor = (code, fallback, lang) => {
 const item = productNames[String(code || '').trim().toUpperCase()];
 return item ? item[lang === 'ko' ? 'ko' : 'zh'] : (fallback || '—');
};
function LanguageToggle({lang,onChange}) {
 return <div className="language-toggle" aria-label="Language">
  <button type="button" className={lang==='zh'?'active':''} onClick={()=>onChange('zh')}>中文</button>
  <button type="button" className={lang==='ko'?'active':''} onClick={()=>onChange('ko')}>한국어</button>
 </div>;
}

const onlineViewerMode = new URLSearchParams(window.location.search).get('view') === 'online';
const managementViewerMode = new URLSearchParams(window.location.search).get('view') === 'management';

const dateHeaderByPlatform = { tmall: '账期', jd: '结算时间', douyin: '结算时间', xhs: '结算时间' };
function parsePlatformDate(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y=value.getFullYear(),m=String(value.getMonth()+1).padStart(2,'0'),d=String(value.getDate()).padStart(2,'0');
    return y>=2000&&y<=2100?y+'-'+m+'-'+d:null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (Number.isInteger(value) && value>=20000101 && value<=21001231) {
      const s=String(value),y=Number(s.slice(0,4)),mo=Number(s.slice(4,6)),d=Number(s.slice(6,8));
      const dt=new Date(Date.UTC(y,mo-1,d));
      return y>=2000&&y<=2100&&dt.getUTCFullYear()===y&&dt.getUTCMonth()===mo-1&&dt.getUTCDate()===d ? s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6,8) : null;
    }
    if (value < 1 || value > 100000) return null;
    const p=XLSX.SSF.parse_date_code(value);
    if (!p || !p.y || !p.m || !p.d) return null;
    return String(p.y).padStart(4,'0')+'-'+String(p.m).padStart(2,'0')+'-'+String(p.d).padStart(2,'0');
  }
  const s=String(value).trim();
  if (!s) return null;
  if (/^\d{8}$/.test(s)) {
    const y=Number(s.slice(0,4)),mo=Number(s.slice(4,6)),d=Number(s.slice(6,8));
    const dt=new Date(Date.UTC(y,mo-1,d));
    return y>=2000&&y<=2100&&dt.getUTCFullYear()===y&&dt.getUTCMonth()===mo-1&&dt.getUTCDate()===d ? s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6,8) : null;
  }
  const serial=Number(s);
  if (/^\d{4,6}(\.\d+)?$/.test(s) && serial>=1 && serial<=100000) return parsePlatformDate(serial);
  let m=s.match(/^(\d{4})\s*[年\/-]\s*(\d{1,2})\s*[月\/-]\s*(\d{1,2})\s*日?(?:[T\s].*)?$/);
  if (!m) m=s.match(/^(\d{4})\.(\d{1,2})\.(\d{1,2})(?:[T\s].*)?$/);
  if (!m) return null;
  const y=Number(m[1]),mo=Number(m[2]),d=Number(m[3]);
  const dt=new Date(Date.UTC(y,mo-1,d));
  if (y<2000||y>2100||dt.getUTCFullYear()!==y||dt.getUTCMonth()!==mo-1||dt.getUTCDate()!==d) return null;
  return String(y).padStart(4,'0')+'-'+String(mo).padStart(2,'0')+'-'+String(d).padStart(2,'0');
}
function extractPlatformDates(rows,platform) {
  const header=dateHeaderByPlatform[platform];
  const dates=[],exceptions=[];
  const headerKey=rows.length?Object.keys(rows[0]).find(k=>String(k).replace(/^\uFEFF/,'').trim()===header):null;
  for(let i=0;i<rows.length;i++){
    const row=rows[i];
    const key=headerKey||Object.keys(row).find(k=>String(k).replace(/^\uFEFF/,'').trim()===header);
    const date=key?parsePlatformDate(row[key]):null;
    dates.push(date);
    if(!date)exceptions.push({source_row_number:i+2,reason:key?'date_parse_failed':'date_column_missing',value:key?String(row[key]??'').slice(0,80):null});
  }
  const valid=dates.filter(Boolean).sort();
  return {dates,header,header_found:Boolean(headerKey),period_start:valid[0]||null,period_end:valid[valid.length-1]||null,valid_count:valid.length,exception_count:exceptions.length,exceptions:exceptions.slice(0,200)};
}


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
  const [activePage, setActivePage] = useState('overview');
  const [lang, setLang] = useState('zh');
  const visitLoggedFor = useRef(null);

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
      const { data, error: memberError } = await supabase.from('app_users').select('display_name, role, is_active, can_view_management').eq('user_id', session.user.id).maybeSingle();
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
      const {data,error:queryError}=await supabase.from('v_sales_period_total')
        .select('period_start,period_end,sales_qty,gross_amount,refund_amount,net_amount,gift_qty,platform_count')
        .eq('period_type','monthly').order('period_start',{ascending:false}).limit(1).maybeSingle();
      if(!alive)return;
      if(queryError){setReportState('error');setError('报表读取失败：'+queryError.message);return;}
      setReport(data||null);
      if(!data){setPlatformRows([]);setReportState('empty');return;}
      const {data:lines,error:lineError}=await supabase.from('v_sales_monthly_platform')
        .select('platform,sales_qty,gross_amount,refund_amount,net_amount,gift_qty')
        .eq('period_start',data.period_start);
      if(!alive)return;
      if(lineError){setPlatformRows([]);setError('平台明细读取失败：'+lineError.message);}
      else setPlatformRows((lines||[]).map(row=>({platform:row.platform,qty:Number(row.sales_qty||0),amount:Number(row.gross_amount||0),refunds:Number(row.refund_amount||0),adjusted:Number(row.net_amount||0),gifts:Number(row.gift_qty||0)})));
      setReportState('ready');
    }
    loadReport();
    return () => { alive = false; };
  }, [session, membership]);

  const totals = {adjusted:report?.net_amount||0,amount:report?.gross_amount||0,refunds:report?.refund_amount||0,qty:report?.sales_qty||0,gifts:report?.gift_qty||0};
  const signIn = async (event) => {
    event.preventDefault(); if (!supabase) return;
    setBusy(true); setError('');
    const loginId = email.trim();
    const loginEmail = loginId.includes('@') ? loginId : `${loginId}@ciracle.com.cn`;
    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({ email: loginEmail, password });
    if (authError) setError('登录失败：' + authError.message);
    else if (authData?.user) {
      const { data: member } = await supabase.from('app_users').select('display_name').eq('user_id', authData.user.id).maybeSingle();
      await supabase.from('app_access_logs').insert({ user_id: authData.user.id, display_name: member?.display_name || loginId, event_type: 'login', route: onlineViewerMode ? '/?view=online' : '/', user_agent: navigator.userAgent });
    }
    setBusy(false);
  };
  const signOut = async () => {
    if (session?.user) await supabase?.from('app_access_logs').insert({ user_id: session.user.id, display_name: membership?.display_name || session.user.email, event_type: 'logout', route: onlineViewerMode ? '/?view=online' : '/', user_agent: navigator.userAgent });
    visitLoggedFor.current = null;
    await supabase?.auth.signOut(); setReport(null); setMembership(null);
  };

  useEffect(() => {
    if (!session?.user || !membership || membership.denied || !supabase) return;
    const key = session.user.id + ':' + (onlineViewerMode ? 'online' : activePage);
    if (visitLoggedFor.current === key) return;
    visitLoggedFor.current = key;
    supabase.from('app_access_logs').insert({ user_id: session.user.id, display_name: membership.display_name || session.user.email, event_type: 'visit', route: onlineViewerMode ? '/?view=online' : '/' + activePage, user_agent: navigator.userAgent });
  }, [session, membership, activePage]);

  if (!supabase) return <div className="center-page"><section className="login-card"><Brand/><h1>系统配置尚未完成</h1><p>请在 Netlify 的环境变量中设置 Supabase URL 与 Publishable Key，然后重新部署。</p><code>VITE_SUPABASE_URL</code><code>VITE_SUPABASE_PUBLISHABLE_KEY</code></section></div>;
  if (!session) return <div className="center-page"><form className="login-card" onSubmit={signIn}><Brand/><h1>管理系统登录</h1><p>请输入已获授权的公司账户。</p><label>登录ID / 邮箱</label><input type="text" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="username" placeholder="请输入登录账号" required/><label>密码</label><input type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" required/><button disabled={busy}>{busy ? '正在登录…' : '登录系统'}</button>{error && <div className="error">{error}</div>}<small className="privacy">仅授权成员可访问公司经营数据</small></form></div>;
  if (loading) return <div className="center-page"><div className="loading">正在验证账户权限…</div></div>;
  if (membership?.denied) return <div className="center-page"><section className="login-card"><Brand/><h1>账户尚未授权</h1><p>该登录账户尚未加入 CIRACLE Sales Compass。请由系统管理员将此账户加入成员名单。</p><button className="secondary" onClick={signOut}>退出登录</button></section></div>;

  if ((managementViewerMode || (membership?.role === 'viewer' && membership?.can_view_management && !onlineViewerMode)) && membership?.can_view_management) return <div className="online-view-shell"><header className="online-view-header"><Brand/><div><div className="eyebrow">CIRACLE · MANAGEMENT REPORT</div><h1>{lang==='ko'?'경영 종합':'经营总览'}</h1><p>{lang==='ko'?'회사 매출·제품·거래처·이익 지표':'公司收入、产品、客户及利润指标'}</p></div><div className="online-view-user"><LanguageToggle lang={lang} onChange={setLang}/><span>{session.user.email?.toLowerCase()==='linka@ciracle.com.cn'?(lang==='ko'?'linka 님':'linka 先生'):(membership?.display_name || session.user.email)}</span><a className="view-link" href="/?view=online">{lang==='ko'?'온라인 플랫폼 실적':'线上平台业绩'}</a><button className="logout" onClick={signOut}>{lang==='ko'?'로그아웃':'退出'}</button></div></header><ExecutiveDashboard supabase={supabase} lang={lang}/><footer>{lang==='ko'?'CIRACLE 회사 경영 종합':'CIRACLE 公司经营总览'}</footer></div>;
  if (onlineViewerMode) return <div className="online-view-shell"><header className="online-view-header"><Brand/><div><div className="eyebrow">CIRACLE · ONLINE SALES</div><h1>{lang==='ko'?'온라인 플랫폼 매출 실적':'线上平台销售实绩'}</h1><p>{lang==='ko'?'4개 플랫폼 월간 데이터 · 금액은 부가세 제외':'四个平台月度数据 · 金额均为不含税口径'}</p></div><div className="online-view-user"><LanguageToggle lang={lang} onChange={setLang}/><span>{session.user.email?.toLowerCase()==='linka@ciracle.com.cn'?(lang==='ko'?'linka 님':'linka 先生'):(membership?.display_name || session.user.email)}</span><a className="view-link" href="/?view=management">{lang==='ko'?'경영 종합으로 돌아가기':'返回经营总览'}</a><button className="logout" onClick={signOut}>{lang==='ko'?'로그아웃':'退出'}</button></div></header><OnlineViewer supabase={supabase} lang={lang} setLang={setLang}/><footer>{lang==='ko'?'온라인 채널 별도 집계 · Kingdee 경영보고서 매출 합계에 미포함':'线上渠道独立统计 · 不并入金蝶经营报表销售合计'}</footer></div>;

  return <div className="shell">
    <aside className="sidebar"><Brand/><div className="nav-label">{lang==='ko'?'경영 분석':'经营分析'}</div><div className={"nav-item "+(activePage==='overview'?'active':'')} onClick={()=>setActivePage('overview')}>{lang==='ko'?'경영 종합':'经营总览'}</div><div className={"nav-item "+(activePage==='finance'?'active':'')} onClick={()=>setActivePage('finance')}>{lang==='ko'?'월간 재무·손익 관리':'月度财务与利润管理'}</div><div className={"nav-item "+(activePage==='people'?'active':'')} onClick={()=>setActivePage('people')}>{lang==='ko'?'조직 및 주요 과제':'组织与重点事项'}</div><div className="nav-label">{lang==='ko'?'데이터 관리':'数据管理'}</div><div className={"nav-item "+(activePage==='upload'?'active':'')} onClick={()=>setActivePage('upload')}>{lang==='ko'?'Excel 데이터 업로드':'Excel 数据导入'}</div><div className="nav-item" onClick={()=>setActivePage('mapping')}>{lang==='ko'?'제품 코드 매핑':'产品编码映射'}</div><div className={"nav-item "+(activePage==='history'?'active':'')} onClick={()=>setActivePage('history')}>{lang==='ko'?'업로드 버전 기록':'导入版本记录'}</div>{membership?.role==='admin'&&<><div className="nav-label">{lang==='ko'?'시스템 관리':'系统管理'}</div><div className={"nav-item "+(activePage==='access'?'active':'')} onClick={()=>setActivePage('access')}>{lang==='ko'?'로그인·방문 기록':'登录与访问记录'}</div></>}<div className="sidebar-foot">CIRACLE · {lang==='ko'?'경영 대시보드':'管理驾驶舱'}</div></aside>
    <main className="main"><header className="topbar"><div><div className="eyebrow">CIRACLE · MANAGEMENT REPORT</div><h1>{lang==='ko'?'경영 종합':'经营总览'}</h1><p>{lang==='ko'?'회사 매출은 Kingdee 판매명세 기준 · 온라인 플랫폼은 별도 조회':'公司经营收入以金蝶销售明细为准 · 线上平台独立查看'}</p></div><div className="user-area"><LanguageToggle lang={lang} onChange={setLang}/>{membership?.role==='admin'&&<a className="view-link" href="/?view=online" target="_blank" rel="noreferrer">{lang==='ko'?'온라인 플랫폼 보고서':'线上平台报表'}</a>}<span>{session.user.email?.toLowerCase()==='linka@ciracle.com.cn'?(lang==='ko'?'linka 님':'linka 先生'):(membership?.display_name || session.user.email)} · {membership?.role}</span><button className="logout" onClick={signOut}>退出</button></div></header>
      <section className="status"><span className="dot ok"></span><div><b>{lang==='ko'?'데이터베이스 연결됨 · 회원 권한 확인 완료':'数据库已连接 · 已验证成员权限'}</b><p>{lang==='ko'?'온라인 4개 플랫폼 매출은 본 경영보고서에 합산하지 않으며, 회사 월간·연간 매출은 Kingdee 판매명세를 기준으로 합니다.':'线上四个平台数据不并入本经营报表；公司月度及年度销售收入以金蝶销售明细为准。'}</p></div></section>
      {activePage==='annual' ? <AnnualReport supabase={supabase}/> : activePage==='weekly' ? <WeeklyReport supabase={supabase}/> : activePage==='finance' ? <FinanceDashboard supabase={supabase} session={session} membership={membership}/> : activePage==='access' && membership?.role==='admin' ? <AccessLogDashboard supabase={supabase}/> : activePage==='people' ? <><ManagementExtra page={activePage}/><ManagementDashboard supabase={supabase} session={session} membership={membership} page={activePage}/></> : activePage==='upload' ? <UploadPanel supabase={supabase} session={session} membership={membership}/> : activePage==='overview' || activePage==='platform' ? <ExecutiveDashboard supabase={supabase} lang={lang}/> : activePage==='mapping' ? <MappingManager supabase={supabase} membership={membership}/> : <UploadHistory supabase={supabase}/>} <footer>{lang==='ko'?'내부 경영관리 보고서 · CIRACLE':'内部经营管理报表 · CIRACLE'}</footer>
    </main>
  </div>;
}


function OnlineViewer({supabase,lang,setLang}) {
 const tr=(zh,ko)=>lang==='ko'?ko:zh;
 const [months,setMonths]=useState([]),[platformProducts,setPlatformProducts]=useState([]),[kingdeeProducts,setKingdeeProducts]=useState([]),[kingdeeMonths,setKingdeeMonths]=useState([]);
 const [year,setYear]=useState(''),[selectedMonth,setSelectedMonth]=useState(''),[selectedPlatform,setSelectedPlatform]=useState('all'),[error,setError]=useState(''),[loading,setLoading]=useState(true),[queryView,setQueryView]=useState('sales');
 useEffect(()=>{
  let alive=true;
  async function load(){
   setLoading(true);setError('');
   const [m,p,k,s]=await Promise.all([
    supabase.from('v_sales_period_total').select('period_start,period_end,sales_qty,gross_amount,refund_amount,net_amount,gift_qty,platform_count').eq('period_type','monthly').order('period_start',{ascending:true}).limit(240),
    supabase.from('v_sales_monthly_product').select('month_start,platform,product_code,product_name,spec,quantity,gross_amount,refund_amount,gift_qty').order('month_start',{ascending:true}).limit(20000),
    supabase.from('v_online_monthly_product_final').select('month_start,platform,product_code,product_name,spec,sales_qty,sales_revenue,sales_cost,gift_qty,gift_cost,total_cost,cost_rate,gross_profit,gross_margin_rate,gross_sales_revenue,refund_amount').order('month_start',{ascending:true}).limit(20000),
    supabase.from('v_online_monthly_kingdee_status').select('month_start').order('month_start',{ascending:true}).limit(240)
   ]);
   if(!alive)return;
   const failed=m.error||p.error||k.error||s.error;
   if(failed){setError(failed.message||'读取销售数据失败');setLoading(false);return;}
   const nextMonths=m.data||[],nextStatus=s.data||[];
   setMonths(nextMonths);setPlatformProducts(p.data||[]);setKingdeeProducts(k.data||[]);setKingdeeMonths(nextStatus);
   const allMonthKeys=[...new Set([...nextMonths.map(x=>x.period_start),...nextStatus.map(x=>x.month_start)])].sort();
   if(allMonthKeys.length){const latest=allMonthKeys[allMonthKeys.length-1];setYear(latest.slice(0,4));setSelectedMonth(latest);}
   setLoading(false);
  }
  load();
  return ()=>{alive=false;};
 },[supabase]);
 const allMonthKeys=[...new Set([...months.map(x=>x.period_start),...kingdeeMonths.map(x=>x.month_start)])].sort();
 const years=[...new Set(allMonthKeys.map(x=>x.slice(0,4)))].sort();
 const yearMonths=allMonthKeys.filter(x=>x.slice(0,4)===year);
 const cutoff=selectedMonth||yearMonths[yearMonths.length-1]||'';
 const selectedMonths=selectedMonth?[selectedMonth]:yearMonths.filter(x=>!cutoff||x<=cutoff);
 const officialSet=new Set(kingdeeMonths.map(x=>x.month_start));
 const officialMonths=selectedMonths.filter(x=>officialSet.has(x));
 const provisionalMonths=selectedMonths.filter(x=>!officialSet.has(x));
 const officialCount=officialMonths.length,provisionalCount=provisionalMonths.length;
 const periodStatus=selectedMonths.length===1?(officialSet.has(selectedMonths[0])?'official':'provisional'):(provisionalCount===0?'official':officialCount===0?'provisional':'mixed');
 const productMap=new Map();
 const addRow=(key,base)=>{if(!productMap.has(key))productMap.set(key,{...base,salesQty:0,grossSales:0,refundAmount:0,netSales:0,salesCost:0,giftQty:0,giftCost:0,totalCost:0,officialNetSales:0,officialSalesCost:0,officialGiftCost:0,officialTotalCost:0,officialSalesQty:0,officialGiftQty:0,officialGrossSales:0,officialRefundAmount:0,provisionalMonths:0,officialMonths:0});return productMap.get(key);};
 for(const month of selectedMonths){
  if(officialSet.has(month)){
   for(const r of kingdeeProducts.filter(x=>x.month_start===month)){
    const code=String(r.product_code||'').trim().toUpperCase();if(!code)continue;
    const key=r.platform+'|'+code,base={platform:r.platform,code,name:r.product_name||'',spec:r.spec||''};
    const x=addRow(key,base),gross=Number(r.gross_sales_revenue??r.sales_revenue??0),refund=Number(r.refund_amount||0),net=gross-refund;
    const salesQty=Number(r.sales_qty||0),salesCost=Number(r.sales_cost||0),giftQty=Number(r.gift_qty||0),giftCost=Number(r.gift_cost||0),totalCost=Number(r.total_cost||0);
    x.salesQty+=salesQty;x.grossSales+=gross;x.refundAmount+=refund;x.netSales+=net;
    x.salesCost+=salesCost;x.giftQty+=giftQty;x.giftCost+=giftCost;x.totalCost+=totalCost;
    x.officialSalesQty+=salesQty;x.officialGrossSales+=gross;x.officialRefundAmount+=refund;x.officialNetSales+=net;
    x.officialSalesCost+=salesCost;x.officialGiftQty+=giftQty;x.officialGiftCost+=giftCost;x.officialTotalCost+=totalCost;
    x.officialMonths++;
   }
  }else{
   for(const r of platformProducts.filter(x=>x.month_start===month)){
    const code=String(r.product_code||'').trim().toUpperCase();if(!code)continue;
    const key=r.platform+'|'+code,base={platform:r.platform,code,name:r.product_name||'',spec:r.spec||''};
    const x=addRow(key,base);const gross=Number(r.gross_amount||0),refund=Number(r.refund_amount||0);
    x.salesQty+=Number(r.quantity||0);x.grossSales+=gross;x.refundAmount+=refund;x.netSales+=gross-refund;x.giftQty+=Number(r.gift_qty||0);
    x.provisionalMonths++;
   }
  }
 }
 const rows=[...productMap.values()].map(r=>{
  const hasOfficialCost=r.officialMonths>0;
  let referenceRate=null,referenceMonth='';
  if(selectedMonth&&!officialSet.has(selectedMonth)){
   const refs=kingdeeProducts.filter(x=>x.platform===r.platform&&String(x.product_code||'').trim().toUpperCase()===r.code&&x.month_start<selectedMonth).sort((a,b)=>b.month_start.localeCompare(a.month_start));
   if(refs.length){
    const refMonth=refs[0].month_start,monthRows=refs.filter(x=>x.month_start===refMonth);
    const refCost=monthRows.reduce((a,x)=>a+Number(x.total_cost||0),0);
    const refNet=monthRows.reduce((a,x)=>a+Number(x.gross_sales_revenue??x.sales_revenue??0)-Number(x.refund_amount||0),0);
    if(refNet!==0){referenceRate=refCost/refNet*100;referenceMonth=refMonth;}
   }
  }
  return {...r,name:productNameFor(r.code,r.name,lang),costRate:hasOfficialCost&&r.officialNetSales!==0?r.officialTotalCost/r.officialNetSales*100:null,referenceRate,referenceMonth,referenceCostEstimate:referenceRate!==null?r.netSales*referenceRate/100:null};
 }).sort((a,b)=>a.platform.localeCompare(b.platform)||a.code.localeCompare(b.code));
 const displayRows=selectedPlatform==='all'?rows:rows.filter(r=>r.platform===selectedPlatform);
 const totals=displayRows.reduce((a,r)=>({salesQty:a.salesQty+r.salesQty,grossSales:a.grossSales+r.grossSales,refundAmount:a.refundAmount+r.refundAmount,netSales:a.netSales+r.netSales,salesCost:a.salesCost+r.officialSalesCost,giftQty:a.giftQty+r.giftQty,giftCost:a.giftCost+r.officialGiftCost,totalCost:a.totalCost+r.officialTotalCost,officialNetSales:a.officialNetSales+r.officialNetSales}),{salesQty:0,grossSales:0,refundAmount:0,netSales:0,salesCost:0,giftQty:0,giftCost:0,totalCost:0,officialNetSales:0});
 const hasCostBasis=displayRows.some(r=>r.officialMonths>0);
 const totalCostRate=hasCostBasis&&totals.officialNetSales!==0?totals.totalCost/totals.officialNetSales*100:null;
 const costBasisLabel=selectedMonth? (officialSet.has(selectedMonth)?tr('当月金蝶正式成本','당월 Kingdee 확정 원가'):tr('参考上一个已结账月','직전 확정월 참고')) : tr('仅统计已结账月份','확정 완료 월만 반영');
 const platformGroups=[...new Set(displayRows.map(r=>r.platform))];
 const refundReferenceTotal={amount:platformProducts.filter(r=>selectedMonths.includes(r.month_start)&&(selectedPlatform==='all'||r.platform===selectedPlatform)).reduce((sum,r)=>sum+Number(r.refund_amount||0),0)};
 const platformTotals=platformGroups.map(platform=>{
  const items=displayRows.filter(r=>r.platform===platform);
  const sum=items.reduce((a,r)=>({salesQty:a.salesQty+r.salesQty,grossSales:a.grossSales+r.grossSales,refundAmount:a.refundAmount+r.refundAmount,officialSalesCost:a.officialSalesCost+r.officialSalesCost,officialGiftQty:a.officialGiftQty+r.officialGiftQty,officialGiftCost:a.officialGiftCost+r.officialGiftCost,officialTotalCost:a.officialTotalCost+r.officialTotalCost,officialNetSales:a.officialNetSales+r.officialNetSales,referenceCost:a.referenceCost,referenceNet:a.referenceNet,referenceCostEstimate:a.referenceCostEstimate+(r.referenceCostEstimate||0)}),{salesQty:0,grossSales:0,refundAmount:0,officialSalesCost:0,officialGiftQty:0,officialGiftCost:0,officialTotalCost:0,officialNetSales:0,referenceCost:0,referenceNet:0,referenceCostEstimate:0});
  const refs=items.filter(r=>r.referenceRate!==null);
  if(refs.length){
   const refMonth=refs.map(r=>r.referenceMonth).sort().pop();
   const refRows=kingdeeProducts.filter(x=>x.platform===platform&&x.month_start===refMonth);
   sum.referenceCost=refRows.reduce((a,x)=>a+Number(x.total_cost||0),0);
   sum.referenceNet=refRows.reduce((a,x)=>a+Number(x.gross_sales_revenue??x.sales_revenue??0)-Number(x.refund_amount||0),0);
  }
  return {platform,...sum,hasOfficialCost:items.some(r=>r.officialMonths>0),costRate:sum.officialNetSales!==0?sum.officialTotalCost/sum.officialNetSales*100:null,referenceRate:sum.referenceNet!==0?sum.referenceCost/sum.referenceNet*100:null};
 });
 const platformColor={tmall:'platform-tmall',jd:'platform-jd',douyin:'platform-douyin',xhs:'platform-xhs'};
 const statusLabel=periodStatus==='official'?tr('金蝶已结账 · 正式数据','Kingdee 확정 · 공식 데이터'):periodStatus==='mixed'?tr('部分月份未结账 · 成本仅统计已结账月份','일부 월 미확정 · 원가는 확정 월만 반영'):tr('平台实时上传 · 暂定数据','플랫폼 실시간 업로드 · 잠정 데이터');
 const exportExcel=()=>{
  const data=[];
  for(const platform of platformGroups){
   const items=displayRows.filter(r=>r.platform===platform);
   for(const r of items)data.push({
    [tr('平台','플랫폼')]:platformNames[r.platform]||r.platform,[tr('产品编码','제품 코드')]:r.code,[tr('产品名称','제품명')]:r.name,[tr('规格','규격')]:r.spec,
    [tr('销售数量','판매 수량')]:Number(r.salesQty.toFixed(2)),[tr('销售收入','매출액')]:Number(r.grossSales.toFixed(2)),
    [tr('销售成本','판매원가')]:r.officialMonths?Number(r.officialSalesCost.toFixed(2)):'—',[tr('赠送数量','증정 수량')]:Number(r.giftQty.toFixed(2)),
    [tr('赠送成本','증정 원가')]:r.officialMonths?Number(r.officialGiftCost.toFixed(2)):'—',[tr('总成本','총원가')]:r.officialMonths?Number(r.officialTotalCost.toFixed(2)):r.referenceCostEstimate!==null?Number(r.referenceCostEstimate.toFixed(2))+' ('+tr('上月参考','전월 참고')+')':'—',
    [tr('成本率','원가율')]:r.costRate!==null?Number(r.costRate.toFixed(2))+'%':r.referenceRate!==null?Number(r.referenceRate.toFixed(2))+'% ('+tr('上月参考','전월 참고')+')':'—'
   });
   const subtotal=platformTotals.find(x=>x.platform===platform);
   if(subtotal)data.push({[tr('平台','플랫폼')]:platformNames[platform]||platform,[tr('产品编码','제품 코드')]:tr('平台合计','플랫폼 합계'),[tr('销售数量','판매 수량')]:Number(subtotal.salesQty.toFixed(2)),[tr('销售收入','매출액')]:Number(subtotal.grossSales.toFixed(2)),[tr('销售成本','판매원가')]:subtotal.hasOfficialCost?Number(subtotal.officialSalesCost.toFixed(2)):'—',[tr('赠送数量','증정 수량')]:Number(subtotal.officialGiftQty.toFixed(2)),[tr('赠送成本','증정 원가')]:subtotal.hasOfficialCost?Number(subtotal.officialGiftCost.toFixed(2)):'—',[tr('总成本','총원가')]:subtotal.hasOfficialCost?Number(subtotal.officialTotalCost.toFixed(2)):subtotal.referenceCostEstimate>0?Number(subtotal.referenceCostEstimate.toFixed(2))+' ('+tr('上月参考','전월 참고')+')':'—',[tr('成本率','원가율')]:subtotal.costRate!==null?subtotal.costRate.toFixed(2)+'%':subtotal.referenceRate!==null?subtotal.referenceRate.toFixed(2)+'% ('+tr('上月参考','전월 참고')+')':'—'});
  }
  const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(data),tr('产品月度明细','제품 월간 명세'));
  XLSX.writeFile(wb,'CIRACLE_'+(selectedMonth||year+'-YTD')+'_销售明细.xlsx');
 };
 const displayRate=(actual,reference)=>actual!==null?actual.toFixed(2)+'%':reference!==null?reference.toFixed(2)+'% · '+tr('上月参考','전월 참고'):'—';
 return <main className="online-view-content">
  {error&&<div className="error">{error}</div>}
  <section className="panel query-mode-panel">
   <label>{tr('查询内容','조회 항목')}
    <select value={queryView} onChange={e=>{const v=e.target.value;if(v==='management'){window.location.href='/?view=management';return;}setQueryView(v);}}>
     <option value="sales">{tr('销售明细','매출 명세')}</option>
     <option value="roi">{tr('广告投放测算','광고 집행 시뮬레이션')}</option>
     <option value="management">{tr('经营总览','경영 종합')}</option>
    </select>
   </label>
  </section>
  {queryView==='roi'?<AdRoiCalculator lang={lang} kingdeeProducts={kingdeeProducts} kingdeeMonths={kingdeeMonths}/>:<> 
  <section className="panel online-filter-panel">
   <div className="panel-head"><div><h2>{tr('查询期间','조회 기간')}</h2><p>{tr('月中显示平台上传的暂定数据；上传当月金蝶销售利润表后，整月切换为金蝶正式数据。年累计成本仅统计已结账月份。','월중에는 플랫폼 업로드 잠정 실적을 표시하고, 해당 월 Kingdee 판매이윤표 업로드 후 그 달 전체를 공식 데이터로 전환합니다. 연간 누계 원가는 확정 완료 월만 반영합니다.')}</p></div><span className="tag">{tr('按月自动识别','월 자동 인식')}</span></div>
   <div className="finance-month-tools">
    <label>{tr('年度','연도')}<select value={year} onChange={e=>{setYear(e.target.value);const next=allMonthKeys.filter(x=>x.slice(0,4)===e.target.value);setSelectedMonth(next[next.length-1]||'');}}>{years.map(y=><option key={y} value={y}>{y}{lang==='ko'?'년':'年'}</option>)}</select></label>
    <label>{tr('截止月份','기준 월')}<select value={selectedMonth} onChange={e=>setSelectedMonth(e.target.value)}><option value="">{tr('全年累计','연간 누계')}</option>{yearMonths.map(x=><option key={x} value={x}>{x.slice(0,7)}</option>)}</select></label>
    <button className="secondary" type="button" onClick={()=>window.location.reload()}>{tr('刷新数据','데이터 새로고침')}</button>
    <label>{tr('平台','플랫폼')}<select value={selectedPlatform} onChange={e=>setSelectedPlatform(e.target.value)}><option value="all">{tr('全部平台','전체 플랫폼')}</option>{['tmall','jd','douyin','xhs'].map(p=><option key={p} value={p}>{platformNames[p]}</option>)}</select></label>
    <button type="button" onClick={exportExcel} disabled={loading||!displayRows.length}>{tr('下载产品明细','제품 명세 다운로드')}</button>
   </div>
  </section>
  {loading?<div className="empty-panel compact">{tr('正在读取销售数据…','매출 데이터를 불러오는 중…')}</div>:!selectedMonths.length?<div className="empty-panel">{tr('所选期间暂无销售数据。','선택한 기간에 매출 데이터가 없습니다.')}</div>:<>
   <section className="panel">
    <div className="panel-head"><div><h2>{selectedMonth?selectedMonth.slice(0,7):year+tr('年累计','년 누계')} · {tr('销售明细','판매 명세')}</h2><p>{tr('同一产品按平台和产品编码汇总。年累计成本及成本率只计算已结账月份；当月未结账时，参考上一个已结账月的同平台成本率。平台合计行按平台汇总。','동일 제품은 플랫폼 및 제품 코드별로 집계합니다. 연도 누계 원가와 원가율은 확정 완료 월만 계산하며, 당월 미확정 시 직전 확정월의 동일 플랫폼 원가율을 참고로 표시합니다. 플랫폼 합계 행을 별도 표시합니다.')}</p></div><span className="tag">{statusLabel}</span></div>
    <div className="metrics">
     <Metric label={tr('销售数量','판매 수량')} value={count(totals.salesQty)} hint={tr('按当前期间汇总','선택 기간 합계')}/>
     <Metric label={tr('退款金额','환불 금액')} value={'¥'+money(refundReferenceTotal.amount)} hint={tr('平台原始数据汇总，仅供参考','플랫폼 원본 데이터 기준 참고값')}/>
     <Metric label={tr('退款后销售收入','환불 후 순매출')} value={'¥'+money(totals.netSales)} hint={tr('销售收入减退款金额','매출액에서 환불 차감')}/>
     <Metric label={tr('赠送数量','증정 수량')} value={count(totals.giftQty)} hint={tr('正式月份取自金蝶','확정 월은 Kingdee 기준')}/>
     <Metric label={tr('总成本','총원가')} value={hasCostBasis?'¥'+money(totals.totalCost):'—'} hint={hasCostBasis?costBasisLabel:tr('暂无已结账月份成本','확정 완료 월 원가 없음')}/>
     <Metric label={tr('综合成本率','종합 원가율')} value={totalCostRate===null?'—':totalCostRate.toFixed(2)+'%'} hint={hasCostBasis?tr('总成本 ÷ 已结账月份退款后销售收入','총원가 ÷ 확정월 환불 후 순매출'):tr('未结账月份不纳入成本率','미확정 월은 원가율 계산 제외')}/>
    </div>
    {displayRows.length?<div className="table-wrap"><table className="sales-table online-product-table"><thead><tr>
     <th>{tr('平台','플랫폼')}</th><th>{tr('产品编码','제품 코드')}</th><th>{tr('产品名称','제품명')}</th><th>{tr('规格','규격')}</th>
     <th>{tr('销售数量','판매 수량')}</th><th>{tr('销售收入','매출액')}</th>
     <th>{tr('销售成本','판매원가')}</th><th>{tr('赠送数量','증정 수량')}</th><th>{tr('赠送成本','증정 원가')}</th><th>{tr('总成本','총원가')}</th><th>{tr('成本率','원가율')}</th>
    </tr></thead><tbody>{platformGroups.map(platform=><React.Fragment key={platform}>
     {displayRows.filter(r=>r.platform===platform).map(r=><tr key={r.platform+'|'+r.code}>
      <td>{platformNames[r.platform]||r.platform}</td><td>{r.code}</td><td>{r.name}</td><td>{r.spec||'—'}</td>
      <td>{count(r.salesQty)}</td><td>¥{money(r.grossSales)}</td>
      <td>{r.officialMonths?'¥'+money(r.officialSalesCost):'—'}</td><td>{count(r.giftQty)}</td><td>{r.officialMonths?'¥'+money(r.officialGiftCost):'—'}</td><td>{r.officialMonths?'¥'+money(r.officialTotalCost):r.referenceCostEstimate!==null?'¥'+money(r.referenceCostEstimate)+' · '+tr('上月参考','전월 참고'):'—'}</td>
      <td className="strong-cell">{displayRate(r.costRate,r.referenceRate)}</td>
     </tr>)}
     {(()=>{const s=platformTotals.find(x=>x.platform===platform);return s?<tr className={'platform-subtotal '+(platformColor[platform]||'')}><td>{platformNames[platform]||platform}</td><td colSpan="3">{tr('平台合计','플랫폼 합계')}</td><td>{count(s.salesQty)}</td><td>¥{money(s.grossSales)}</td><td>{s.hasOfficialCost?'¥'+money(s.officialSalesCost):'—'}</td><td>{count(s.officialGiftQty)}</td><td>{s.hasOfficialCost?'¥'+money(s.officialGiftCost):'—'}</td><td>{s.hasOfficialCost?'¥'+money(s.officialTotalCost):s.referenceCostEstimate>0?'¥'+money(s.referenceCostEstimate)+' · '+tr('上月参考','전월 참고'):'—'}</td><td className="strong-cell">{displayRate(s.costRate,s.referenceRate)}</td></tr>:null})()}
    </React.Fragment>)}</tbody><tfoot><tr><th colSpan="4">{tr('合计','합계')}</th><th>{count(totals.salesQty)}</th><th>¥{money(totals.grossSales)}</th><th>{hasCostBasis?'¥'+money(totals.salesCost):'—'}</th><th>{count(totals.giftQty)}</th><th>{hasCostBasis?'¥'+money(totals.giftCost):'—'}</th><th>{hasCostBasis?'¥'+money(totals.totalCost):'—'}</th><th>{totalCostRate===null?'—':totalCostRate.toFixed(2)+'%'}</th></tr></tfoot></table></div>:<div className="empty-panel compact">{tr('所选期间暂无产品明细。','선택한 기간에 제품 명세가 없습니다.')}</div>}
   </section>
   {provisionalCount>0&&<div className="upload-note"><b>{tr('成本口径说明','원가 기준 안내')}</b><span>{selectedMonth?tr('当前月份尚未结账，表内成本率为上一个已结账月同平台/产品的参考值，不代表当月实际成本。','현재 월은 아직 마감 전입니다. 표의 원가율은 직전 확정월의 동일 플랫폼·제품 참고값이며 당월 실제 원가율이 아닙니다.'):tr('年累计销售数据包含未结账月份，但总成本和综合成本率仅按已结账月份计算；产品行及平台合计的成本率也只反映已结账月份。','연간 누계 매출에는 미확정 월이 포함되지만 총원가와 종합 원가율은 확정 완료 월만 계산합니다. 제품 및 플랫폼 합계 원가율도 확정 월 기준입니다.')}</span></div>}
   <p className="online-view-note">{tr('原始平台文件、金蝶文件及每次上传记录均保留；正式数据按月切换，不会因后续平台文件重复上传而被覆盖。','플랫폼 및 Kingdee 원본 파일과 업로드 이력은 모두 보존합니다. 월별 공식 데이터는 이후 플랫폼 파일을 다시 업로드해도 덮어쓰이지 않습니다.')}</p>
  </>}
  </>}
 </main>;
}

function UploadPanel({supabase,session,membership}) {
  const [platform,setPlatform]=useState('tmall');
  const [file,setFile]=useState(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [err,setErr]=useState('');
  const [recent,setRecent]=useState([]);
  const [pending,setPending]=useState([]);
  const [preview,setPreview]=useState(null);
  const [previewBusy,setPreviewBusy]=useState('');
  const [previewErr,setPreviewErr]=useState('');
  const [commitBusy,setCommitBusy]=useState(false);
  const [commitMessage,setCommitMessage]=useState('');
  const [deletingId,setDeletingId]=useState('');
  const canUpload=['admin','editor'].includes(membership?.role);
  const canDelete=membership?.role==='admin';
  const blockingPreviewIssues=preview?(preview.result.exceptions||[]).filter(x=>['error','critical'].includes(String(x.severity||'').toLowerCase())):[];
  async function loadPending(){
    const {data:batches,error}=await supabase.from('import_batches').select('id,batch_name,source_file_id,source_platform,period_start,period_end,row_count,status,created_at').eq('status','pending').in('source_platform',['tmall','jd','douyin','xhs']).order('created_at',{ascending:false}).limit(30);
    if(error){setPreviewErr('无法读取待处理批次：'+error.message);return;}
    const ids=(batches||[]).map(x=>x.source_file_id).filter(Boolean);
    if(!ids.length){setPending([]);return;}
    const {data:files,error:fileError}=await supabase.from('source_files').select('id,file_name,storage_path').in('id',ids);
    if(fileError){setPreviewErr('无法读取原始文件信息：'+fileError.message);return;}
    const byId=new Map((files||[]).map(x=>[x.id,x]));
    setPending((batches||[]).filter(x=>['tmall','jd','douyin','xhs'].includes(x.source_platform)).map(x=>({...x,...(byId.get(x.source_file_id)||{})})).filter(x=>x.storage_path));
  }
  async function loadRecent(){
    const {data,error}=await supabase.from('source_files').select('id,file_name,storage_path,source_platform,reporting_period_start,reporting_period_end,status,uploaded_at,metadata').not('source_platform','is',null).order('uploaded_at',{ascending:false}).limit(8);
    if(!error){
      const ids=(data||[]).map(x=>x.id);
      const {data:batches}=ids.length?await supabase.from('import_batches').select('id,source_file_id,status').in('source_file_id',ids):{data:[]};
      const byFile=new Map((batches||[]).map(x=>[x.source_file_id,x]));
      setRecent((data||[]).map(x=>({...x,batch_id:byFile.get(x.id)?.id||null,batch_status:byFile.get(x.id)?.status||null})));
    }
    await loadPending();
  }
  async function deleteUpload(row){
    if(!canDelete||deletingId)return;
    const batchId=row.batch_id||row.id;
    const ok=window.confirm('确定删除这条错误/测试上传记录吗？\\n\\n文件：'+row.file_name+'\\n平台：'+(platformNames[row.source_platform]||row.source_platform)+'\\n期间：'+(row.reporting_period_start||'-')+' 至 '+(row.reporting_period_end||'-')+'\\n\\n仅允许删除尚未正式反映的上传批次。原始文件、原始行及批次记录都会删除；已进入正式报表的数据不会被删除。此操作不可恢复。');
    if(!ok)return;
    setDeletingId(batchId);setErr('');setPreviewErr('');
    try{
      const {data,error}=await supabase.rpc('delete_uncommitted_sales_import',{p_batch_id:batchId});
      if(error)throw error;
      const deleted=data?.[0];
      let storageWarning='';
      if(deleted?.storage_path){
        const {error:storageError}=await supabase.storage.from('ciracle-private-files').remove([deleted.storage_path]);
        if(storageError)storageWarning=' 数据库记录已删除，但云端文件清理失败：'+storageError.message;
      }
      setMessage('已删除测试/错误上传记录，原始行 '+Number(deleted?.deleted_rows||0).toLocaleString('zh-CN')+' 行。'+storageWarning);
      if(preview?.batch?.id===batchId)setPreview(null);
      await loadRecent();
    }catch(ex){setErr('删除失败：'+(ex.message||String(ex)));}
    finally{setDeletingId('');}
  }
  useEffect(()=>{loadRecent()},[]);
  async function previewBatch(batch){
    setPreviewBusy(batch.id);setPreview(null);setPreviewErr('');
    try{
      if(!['tmall','jd','douyin','xhs'].includes(batch.source_platform))throw new Error('该批次不是线上平台销售资料，不能使用平台规则预览。');
      const {data:blob,error:downloadError}=await supabase.storage.from('ciracle-private-files').download(batch.storage_path);
      if(downloadError)throw downloadError;
      const original=new File([blob],batch.file_name||batch.batch_name,{type:blob.type||'application/octet-stream'});
      const parsed=await parsePlatformFile(original,batch.source_platform);
      const {data:mappings,error:mappingError}=await supabase.from('platform_mappings').select('platform,external_key,mapping_json').limit(5000);
      if(mappingError)throw mappingError;
      const overrides=buildMappingOverrides(mappings||[]);
      const result=previewPlatformImport(batch.source_platform,parsed.rows,parsed.headers,overrides);
      if(!result.ok)throw new Error(result.error||'无法解析原始文件。');
      let existingSnapshotCount=0;
      if(result.period_start&&result.period_end){
        const {count,error:overlapError}=await supabase.from('daily_platform_snapshots').select('snapshot_key',{count:'exact',head:true}).eq('platform',batch.source_platform).gte('source_date',result.period_start).lte('source_date',result.period_end);
        if(overlapError)throw overlapError;
        existingSnapshotCount=count||0;
      }
      let comparison=null;
      const start=result.period_start,end=result.period_end;
      if(start&&end&&start.slice(0,7)===end.slice(0,7)){
        const [y,m]=start.split('-').map(Number);
        const monthStart=start.slice(0,7)+'-01';
        const monthEnd=new Date(Date.UTC(y,m,0)).toISOString().slice(0,10);
        if(start===monthStart&&end===monthEnd){
          const {data:existing,error:existingError}=await supabase.from('v_sales_monthly_platform')
            .select('platform,sales_qty,gross_amount,refund_amount,net_amount,gift_qty')
            .eq('period_start',monthStart).eq('platform',batch.source_platform).maybeSingle();
          if(existingError)throw existingError;
          if(existing){
            const current={
              amount:Number(existing.gross_amount||0),refunds:Number(existing.refund_amount||0),
              adjusted:Number(existing.net_amount||0),qty:Number(existing.sales_qty||0),
              gifts:Number(existing.gift_qty||0)
            };
            comparison={report:{id:'raw-based monthly rollup',week_start:monthStart,week_end:monthEnd},existing:current,
              difference:Object.fromEntries(Object.keys(current).map(k=>[k,Number(result.totals[k]||0)-current[k]]))};
          }
        }
      }
      setPreview({batch,headers:parsed.headers,sheetName:parsed.sheet_name,result,comparison,existingSnapshotCount,archivedPeriod:{start:batch.period_start,end:batch.period_end}});
    }catch(ex){setPreviewErr((batch.file_name||batch.batch_name)+' 分析失败: '+(ex.message||String(ex)));}
    finally{setPreviewBusy('');}
  }
  function downloadPreviewExcel(){
    if(!preview?.result?.dailySnapshots?.length)return;
    const grouped=new Map();
    for(const day of preview.result.dailySnapshots){
      const month=String(day.date||'').slice(0,7),platform=preview.batch.source_platform;
      for(const item of Array.isArray(day.sales)?day.sales:[]){
        const code=String(item.code||'').trim().toUpperCase();if(!code)continue;
        const spec=String(item.spec||'').trim(),key=[month,platform,code,spec].join('|');
        if(!grouped.has(key))grouped.set(key,{month,platform,code,name:item.name||'',spec,quantity:0,salesAmount:0,refundAmount:0,giftQty:0});
        const row=grouped.get(key);row.quantity+=Number(item.qty||0);row.salesAmount+=Number(item.amount||0);row.refundAmount+=Number(item.refund||0);if(!row.name&&item.name)row.name=item.name;
      }
      for(const item of Array.isArray(day.gifts)?day.gifts:[]){
        const code=String(item.code||'').trim().toUpperCase();if(!code)continue;
        const spec=String(item.spec||'').trim(),key=[month,platform,code,spec].join('|');
        if(!grouped.has(key))grouped.set(key,{month,platform,code,name:item.name||'',spec,quantity:0,salesAmount:0,refundAmount:0,giftQty:0});
        const row=grouped.get(key);row.giftQty+=Number(item.qty||0);if(!row.name&&item.name)row.name=item.name;
      }
    }
    const rows=[...grouped.values()].sort((a,b)=>a.month.localeCompare(b.month)||a.code.localeCompare(b.code)||a.spec.localeCompare(b.spec)).map(r=>({
      '月份':r.month,'平台':platformNames[r.platform]||r.platform,'产品编码':r.code,'产品名称':r.name,'规格':r.spec,
      '销售数量':Number(r.quantity.toFixed(4)),'销售金额（含税）':Number(r.salesAmount.toFixed(2)),
      '退款金额':Number(r.refundAmount.toFixed(2)),'退款后销售额（含税）':Number((r.salesAmount-r.refundAmount).toFixed(2)),
      '赠品数量':Number(r.giftQty.toFixed(4))
    }));
    if(!rows.length){setPreviewErr('当前文件没有可导出的已识别商品明细。');return;}
    const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows),'平台产品明细');
    XLSX.writeFile(wb,'CIRACLE_'+preview.batch.source_platform+'_'+preview.result.period_start+'_'+preview.result.period_end+'_产品明细.xlsx');
  }
  async function commitPreview(){
    if(!preview||!canUpload||commitBusy)return;
    const {batch,result}=preview;
    if(!result.dailySnapshots?.length){setPreviewErr('没有可正式反映的有效日期数据。');return;}
    const overwriteMessage=preview.existingSnapshotCount>0
      ?'检测到已有 '+preview.existingSnapshotCount+' 天的 '+platformNames[batch.source_platform]+' 数据。\\n本次将覆盖 '+result.period_start+' 至 '+result.period_end+' 范围内该平台的现有数据，其他平台和日期范围不受影响。\\n\\n是否覆盖？'
      :'该期间尚无同平台已确认数据。\\n将导入 '+platformNames[batch.source_platform]+' '+result.period_start+' 至 '+result.period_end+' 的数据。\\n\\n是否继续？';
    const confirmed=window.confirm(overwriteMessage);
    if(!confirmed)return;
    setCommitBusy(true);setPreviewErr('');setCommitMessage('');
    try{
      if(!['tmall','jd','douyin','xhs'].includes(batch.source_platform))throw new Error('该批次不是线上平台销售资料，已阻止正式反映。');
      const {data:verifiedBatch,error:batchCheckError}=await supabase.from('import_batches').select('id,source_file_id,source_platform,status').eq('id',batch.id).maybeSingle();
      if(batchCheckError)throw batchCheckError;
      if(!verifiedBatch||verifiedBatch.source_file_id!==batch.source_file_id||verifiedBatch.source_platform!==batch.source_platform||verifiedBatch.status!=='pending')throw new Error('待处理批次信息已变化或不一致，请刷新列表后重新预览。');
      const {data:verifiedFile,error:fileCheckError}=await supabase.from('source_files').select('id,source_platform,metadata').eq('id',verifiedBatch.source_file_id).maybeSingle();
      if(fileCheckError)throw fileCheckError;
      if(!verifiedFile||verifiedFile.id!==verifiedBatch.source_file_id||verifiedFile.source_platform!==verifiedBatch.source_platform)throw new Error('原始文件与批次的平台信息不一致，已阻止正式反映。');
      const {data:rawRows,error:rawCheckError}=await supabase.from('raw_records').select('platform').eq('batch_id',verifiedBatch.id).limit(500);
      if(rawCheckError)throw rawCheckError;
      const rawPlatforms=[...new Set((rawRows||[]).map(x=>x.platform).filter(Boolean))];
      if(rawPlatforms.some(x=>x!==verifiedBatch.source_platform))throw new Error('原始行的平台标记与批次不一致：'+rawPlatforms.join(', ')+'，已阻止正式反映。');
      const {data,error}=await supabase.rpc('commit_platform_daily_snapshots',{
        p_platform:verifiedBatch.source_platform,p_start:result.period_start,p_end:result.period_end,
        p_snapshots:result.dailySnapshots,p_source_file_id:verifiedFile.id,p_import_batch_id:verifiedBatch.id
      });
      if(error)throw error;
      setCommitMessage('正式反映完成：'+platformNames[batch.source_platform]+' '+result.period_start+' 至 '+result.period_end+'，更新 '+data+' 个日快照。周报、月报、年报及产品排名已按新数据自动重算。');
      setPreview(null);await loadRecent();
    }catch(ex){setPreviewErr('正式反映失败：'+(ex.message||String(ex)));}
    finally{setCommitBusy(false);}
  }
  async function doUpload(e){
    e.preventDefault(); setErr('');setMessage('');
    if(!canUpload){setErr('当前账户只有查看权限，不能上传文件。');return;}
    if(!file){setErr('请选择需要导入的文件。');return;}
    const ext=(file.name.split('.').pop()||'').toLowerCase();
    if(!['xlsx','xls','csv'].includes(ext)){setErr('目前支持 .xlsx、.xls、.csv 文件。');return;}
    if(file.size>50*1024*1024){setErr('文件不能超过 50MB。');return;}
    setBusy(true);
    try{
      const bytes=await file.arrayBuffer();
      const digest=await crypto.subtle.digest('SHA-256',bytes);
      const sha=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');
      const parsed=await parsePlatformFile(file,platform);
      const sheetName=parsed.sheet_name;
      const fields=suggestFields(platform,parsed.headers);
      const rows=parsed.rows;
      const dates=rows.map(row=>dateKey(row[fields.date])||null);
      const validDates=dates.filter(Boolean).sort();
      const dateExceptions=rows.map((row,index)=>({row,date:dates[index],index})).filter(x=>!x.date&&Object.values(x.row).some(v=>String(v??'').trim())).map(x=>({source_row_number:Number(x.row.__source_row)||x.index+2,reason:fields.date?'date_parse_failed':'date_column_missing',value:fields.date?String(x.row[fields.date]??'').slice(0,80):null}));
      const dateInfo={header:fields.date||'',header_found:Boolean(fields.date),dates,period_start:validDates[0]||null,period_end:validDates[validDates.length-1]||null,valid_count:validDates.length,exception_count:dateExceptions.length,exceptions:dateExceptions.slice(0,200)};
      const clean=rows.map((r)=>Object.fromEntries(Object.entries(r).map(([k,v])=>[String(k).replace(/^\uFEFF/,'').trim(),v instanceof Date?v.toISOString():v])));
      const path='raw/'+session.user.id+'/'+sha+'.'+crypto.randomUUID()+'.v4.'+ext;
      const {error:storageErr}=await supabase.storage.from('ciracle-private-files').upload(path,file,{contentType:file.type||'application/octet-stream',upsert:false});
      if(storageErr) throw storageErr;
      const {data:source,error:sourceErr}=await supabase.from('source_files').insert({
        file_name:file.name,storage_path:path,source_platform:platform,
        reporting_period_start:dateInfo.period_start,reporting_period_end:dateInfo.period_end,
        uploaded_by:session.user.id,status:'uploaded',
        metadata:{sha256:sha,parser_version:4,file_size:file.size,sheet_name:sheetName,source_row_count:clean.length,upload_stage:'raw_archive',date_column:dateInfo.header,date_column_found:dateInfo.header_found,date_valid_count:dateInfo.valid_count,date_exception_count:dateInfo.exception_count}
      }).select('id').single();
      if(sourceErr) throw sourceErr;
      const {data:batch,error:batchErr}=await supabase.from('import_batches').insert({
        source_file_id:source.id,batch_name:platform+'_'+(dateInfo.period_start||'undated')+'_'+(dateInfo.period_end||'undated')+'_'+file.name,
        source_platform:platform,period_start:dateInfo.period_start,period_end:dateInfo.period_end,status:'pending',
        row_count:clean.length,accepted_count:0,rejected_count:0,created_by:session.user.id,
        validation_report:{stage:'raw_archive',note:'原始行已保存，尚未进行字段映射及销售口径确认。',sheet_name:sheetName,date_column:dateInfo.header,date_column_found:dateInfo.header_found,date_valid_count:dateInfo.valid_count,date_exception_count:dateInfo.exception_count,date_exceptions:dateInfo.exceptions}
      }).select('id').single();
      if(batchErr) throw batchErr;
      const codeHeaders=['商品编码','商品代码','产品编码','产品代码','货品编码','sku','商品id','产品id','商家编码','编码'];
      const findCode=(obj)=>{const key=Object.keys(obj).find(k=>codeHeaders.some(h=>k.trim().toLowerCase()===h.toLowerCase())||/商品编码|产品编码|货品编码|商家编码/i.test(k));return key?String(obj[key]??'').trim()||null:null;};
      for(let i=0;i<clean.length;i+=500){
        const chunk=clean.slice(i,i+500).map((row,j)=>({
          batch_id:batch.id,source_row_number:Number(row.__source_row)||i+j+2,platform,record_date:dateInfo.dates[i+j],
          record_type:'unclassified',external_product_code:findCode(row),
          external_sku:null,raw_payload:row
        }));
        const {error:rawErr}=await supabase.from('raw_records').insert(chunk);
        if(rawErr){
          await supabase.from('import_batches').update({status:'failed',rejected_count:clean.length-(i),validation_report:{stage:'raw_archive_failed',error:rawErr.message}}).eq('id',batch.id);
          await supabase.from('source_files').update({status:'failed'}).eq('id',source.id);
          throw rawErr;
        }
      }
      await supabase.from('source_files').update({status:'processed'}).eq('id',source.id);
      setMessage('上传成功：已保存 '+clean.length.toLocaleString('zh-CN')+' 行原始数据。日期字段「'+dateInfo.header+'」有效 '+dateInfo.valid_count+' 行，异常 '+dateInfo.exception_count+' 行；统计期间 '+(dateInfo.period_start||'无有效日期')+' 至 '+(dateInfo.period_end||'无有效日期')+'。该批次尚未进入销售报表。');
      setFile(null);
      e.target.reset();
      await loadRecent();
    }catch(ex){setErr(ex.message||'上传失败，请检查文件格式和数据权限。');}
    finally{setBusy(false);}
  }
  return <section className="panel upload-panel">
    <div className="panel-head"><div><h2>Excel 数据导入</h2><p>保存原始文件与原始行，不直接覆盖已确认报表</p></div><span className="tag">原始数据归档</span></div>
    {!canUpload && <div className="error">当前账户无法上传。</div>}
    <form onSubmit={doUpload} className="upload-form">
      <div className="upload-grid upload-grid-single">
        <label>销售平台<select value={platform} onChange={e=>setPlatform(e.target.value)}><option value="tmall">天猫（账期）</option><option value="jd">京东（结算时间）</option><option value="douyin">抖音（结算时间）</option><option value="xhs">小红书（结算时间）</option></select></label>
      </div>
      <label className="file-pick">选择 Excel / CSV 文件<input type="file" accept=".xlsx,.xls,.csv" onChange={e=>setFile(e.target.files?.[0]||null)} required/><small>{file?file.name+' · '+(file.size/1024/1024).toFixed(2)+' MB':'支持 XLSX、XLS、CSV，最大 50MB；读取首个工作表并自动识别平台日期'}</small></label>
      <div className="upload-note"><b>导入保护规则</b><span>同一平台及日期范围再次上传时，正式反映前会提示是否覆盖；选择“否”保留原数据，选择“是”仅替换该平台该日期范围的日快照。每次原始文件及上传批次均保留版本记录。统计日期自动读取天猫「账期」或其他平台「结算时间」。</span></div>
      <button type="submit" disabled={busy||!canUpload}>{busy?'正在上传并归档…':'上传并保存原始数据'}</button>
    </form>
    {message&&<div className="success">{message}</div>}{err&&<div className="error">{err}</div>}
    <div className="recent-head"><h3>最近上传记录</h3><button type="button" className="secondary" onClick={loadRecent}>刷新</button></div>
    {recent.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>文件名</th><th>平台</th><th>统计期间</th><th>状态</th><th>上传时间</th><th>操作</th></tr></thead><tbody>{recent.map(r=><tr key={r.id}><td>{r.file_name}</td><td>{platformNames[r.source_platform]||r.source_platform}</td><td>{r.reporting_period_start||'-'} 至 {r.reporting_period_end||'-'}</td><td>{r.status}{r.batch_status?' / '+r.batch_status:''}</td><td>{new Date(r.uploaded_at).toLocaleString('zh-CN')}</td><td>{canDelete&&r.batch_id&&['pending','failed'].includes(r.batch_status)?<button type="button" className="danger-button" disabled={Boolean(deletingId)} onClick={()=>deleteUpload(r)}>{deletingId===r.batch_id?'删除中…':'删除'}</button>:<span className="muted">{r.batch_status==='committed'?'已正式反映，不可删除':'—'}</span>}</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">暂无上传记录</div>}
    <section className="pending-review">
      <div className="recent-head"><div><h3>待处理原始批次</h3><small>按已完成的周报系统同一套列识别、商品映射及交易分类规则进行数据预览；此操作不会修改原始记录或确认报表。</small></div><button type="button" className="secondary" onClick={loadPending}>刷新</button></div>
      {pending.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>原始文件</th><th>平台</th><th>归档期间</th><th>行数</th><th>操作</th></tr></thead><tbody>{pending.map(batch=><tr key={batch.id}><td>{batch.file_name||batch.batch_name}</td><td>{platformNames[batch.source_platform]||batch.source_platform}</td><td>{batch.period_start||'未识别'} 至 {batch.period_end||'未识别'}</td><td>{count(batch.row_count)}</td><td><div className="row-actions"><button type="button" className="secondary" disabled={Boolean(previewBusy)||Boolean(deletingId)} onClick={()=>previewBatch(batch)}>{previewBusy===batch.id?'正在分析…':'旧系统规则预览'}</button>{canDelete&&<button type="button" className="danger-button" disabled={Boolean(deletingId)} onClick={()=>deleteUpload(batch)}>{deletingId===batch.id?'删除中…':'删除'}</button>}</div></td></tr>)}</tbody></table></div>:<div className="empty-panel compact">当前没有待处理的原始批次。</div>}
      {previewErr&&<div className="error">{previewErr}</div>}
      {preview&&<div className="preview-result"><div className="recent-head"><div><h3>分析预览 · {platformNames[preview.batch.source_platform]}</h3><small>{preview.batch.file_name||preview.batch.batch_name} · 工作表：{preview.sheetName} · {preview.result.period_start} 至 {preview.result.period_end}</small></div><span className="tag">数据预览</span></div><div className="metrics"><Metric label="商品销售额" value={'¥'+money(preview.result.totals.amount)} hint="原始销售金额"/><Metric label="退款金额" value={'¥'+money(preview.result.totals.refunds)} hint="按平台规则识别"/><Metric label="销售净额" value={'¥'+money(preview.result.totals.adjusted)} hint="销售额扣除退款"/><Metric label="商品数量" value={count(preview.result.totals.qty)} hint="按组件系数换算"/></div><div className="metrics secondary-metrics"><Metric label="赠品数量" value={count(preview.result.totals.gifts)} hint="单独统计，不计入商品销量"/><Metric label="其他结算调整" value={'¥'+money(preview.result.totals.adjustments)} hint="不并入商品销售"/><Metric label="有效日期行" value={count(preview.result.valid_date_rows)} hint={'日期异常 '+count(preview.result.date_exception_count)+' 行'}/><Metric label="待核查记录" value={count(preview.result.exceptions.length)} hint={Object.entries(preview.result.exception_counts).map(([k,v])=>k+' '+v).join(' · ')||'无异常'}/></div><div className="upload-note"><b>识别字段</b><span>{Object.entries(preview.result.fields).map(([k,v])=>k+'：'+(v||'未识别')).join(' ｜ ')}</span></div>{preview.comparison&&<div className="comparison-warning"><b>该期间已有历史月报。本次正式反映后，将以当前原始文件替换对应平台和日期范围的日快照，不会重复累加旧批次。</b><p>历史月报：{preview.comparison.report.id} · {preview.comparison.report.week_start} 至 {preview.comparison.report.week_end}；正式反映后月报及年度累计自动重算。</p><div className="table-wrap"><table className="sales-table"><thead><tr><th>指标</th><th>当前确认月报</th><th>本次原始文件</th><th>差异</th></tr></thead><tbody>{[['amount','商品销售额'],['refunds','退款金额'],['adjusted','销售净额'],['qty','商品数量'],['gifts','赠品数量']].map(([k,label])=><tr key={k}><td>{label}</td><td>{k==='qty'||k==='gifts'?count(preview.comparison.existing[k]):'¥'+money(preview.comparison.existing[k])}</td><td>{k==='qty'||k==='gifts'?count(preview.result.totals[k]):'¥'+money(preview.result.totals[k])}</td><td>{k==='qty'||k==='gifts'?count(preview.comparison.difference[k]):'¥'+money(preview.comparison.difference[k])}</td></tr>)}</tbody></table></div></div>}{preview.archivedPeriod.start&&preview.result.period_start!==preview.archivedPeriod.start&&<div className="error">归档期间与原始交易日期不一致：归档 {preview.archivedPeriod.start} 至 {preview.archivedPeriod.end}；实际 {preview.result.period_start} 至 {preview.result.period_end}。请以原始交易日期为准。</div>}{preview.result.exceptions.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>类型</th><th>处理说明</th><th>原始行 / 外部编码</th></tr></thead><tbody>{preview.result.exceptions.slice(0,30).map((x,i)=><tr key={i}><td>{x.severity}</td><td>{x.reason}</td><td>{x.raw?.__source_row||x.raw?.__external_key||'-'}</td></tr>)}</tbody></table>{preview.result.exceptions.length>30&&<small>前 30 条 / 共 {preview.result.exceptions.length} 条</small>}</div>:<div className="success">没有发现待核查记录。</div>}<div className="upload-note"><b>正式反映规则</b><span>同一平台、同一自然日只保留一份数据；本次文件覆盖其实际日期范围，历史重叠批次不再重复相加。</span></div>{commitMessage&&<div className="success">{commitMessage}</div>}{canUpload&&<div className="preview-actions"><button type="button" className="secondary" disabled={!preview.result.dailySnapshots.length} onClick={downloadPreviewExcel}>下载本次上传期间产品明细 Excel</button>{(preview.result.exceptions.length>0||preview.result.date_exception_count>0)&&<div className={preview.result.date_exception_count>0||blockingPreviewIssues.length>0?'error':'upload-note'}>{preview.result.date_exception_count>0?'存在 '+preview.result.date_exception_count+' 行日期异常，需先修正日期后才能正式反映。':'存在 '+preview.result.exceptions.length+' 条规则处理/待核查记录。未映射商品将暂不计入销售额和销量，但已识别的商品销售与赠品可以先正式反映；异常明细会保留，后续补充映射后可重新上传更新。'}</div>}<button type="button" disabled={commitBusy||!preview.result.dailySnapshots.length||blockingPreviewIssues.length>0||preview.result.date_exception_count>0} onClick={commitPreview}>{commitBusy?'正在正式反映…':'确认并更新正式报表'}</button></div>}</div>}
    </section>
  </section>;
}






function FinanceRawUpload({supabase,session,canEdit,onUploaded}) {
 const [file,setFile]=useState(null),[docType,setDocType]=useState('sales_detail');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const types={sales_detail:'金蝶销售明细表',profit_statement:'金蝶销售利润表',inventory_balance:'商品库存余额表',official_financial_statements:'科目余额表'};
 function detectRawDateRange(sheets) {
  const dates=[];
  const headerPattern=/^(销售日期|单据日期|记账日期|发生日期|业务日期|日期|结算日期|盘点日期|库存日期|date|datetime|交易日期)$/i;
  for(const sheet of sheets||[]){
   const rows=sheet.rows||[];
   for(let h=0;h<Math.min(rows.length,20);h++){
    const header=rows[h]||[];
    const cols=header.map((cell,index)=>({index,name:String(cell??'').replace(/\s/g,'').trim()})).filter(x=>headerPattern.test(x.name));
    if(!cols.length)continue;
    for(let r=h+1;r<rows.length;r++){
     for(const col of cols){const d=parsePlatformDate(rows[r]?.[col.index]);if(d)dates.push(d);}
    }
   }
  }
  if(!dates.length)return {start:null,end:null,days:[]};
  const unique=[...new Set(dates)].sort();
  return {start:unique[0],end:unique[unique.length-1],days:unique};
 }
 function endOfMonth(monthStart) {
  const [y,m]=monthStart.split('-').map(Number);
  return new Date(Date.UTC(y,m,0)).toISOString().slice(0,10);
 }
 async function upload(e){
  e.preventDefault();setError('');setMessage('');
  if(!canEdit){setError('当前账户没有财务资料上传权限。');return;}
  if(!file){setError('请先选择 Excel 文件。');return;}
  const ext=(file.name.split('.').pop()||'').toLowerCase();
  if(!['xlsx','xls','csv'].includes(ext)){setError('仅支持 XLSX、XLS、CSV 文件。');return;}
  if(file.size>50*1024*1024){setError('文件不能超过 50MB。');return;}
  setBusy(true);
  try{
   const bytes=await file.arrayBuffer();
   const digest=await crypto.subtle.digest('SHA-256',bytes);
   const sha=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');
   const {data:duplicates,error:dupError}=await supabase.from('source_files').select('id,file_name').contains('metadata',{sha256:sha}).limit(1);
   if(dupError)throw dupError;
   if(duplicates?.length)throw new Error('该文件内容已归档：'+duplicates[0].file_name+'。如需更新，请上传修改后的文件版本。');
   const workbook=XLSX.read(bytes,{type:'array',cellDates:true});
   if(!workbook.SheetNames.length)throw new Error('文件中没有可读取的工作表。');
   const sheetRows=workbook.SheetNames.map(name=>{
    const rows=XLSX.utils.sheet_to_json(workbook.Sheets[name],{defval:null,raw:false});
    return {name,rows:rows.filter(row=>Object.values(row).some(v=>v!==null&&String(v).trim()!==''))};
   });
   const rawSheets=workbook.SheetNames.map(name=>({name,rows:XLSX.utils.sheet_to_json(workbook.Sheets[name],{header:1,defval:null,raw:true})}));
   const totalRows=sheetRows.reduce((n,x)=>n+x.rows.length,0);
   if(!totalRows)throw new Error('未识别到有效数据行，请检查表头和工作表内容。');

   // 先按原始字段解析期间；绝不使用文件名或上传日期推断月份。
   const officialParsed=docType==='official_financial_statements'?parseOfficialFinanceWorkbook(rawSheets):null;
   const managementParsed=docType!=='official_financial_statements'?parseManagementFinanceWorkbook(rawSheets,docType):null;
   let detectedMonths=officialParsed?(officialParsed.months||[]):(managementParsed?.months||[]);
   let detectedStart=null,detectedEnd=null,detectedDays=[];
   if(detectedMonths.length){
    detectedMonths=[...new Set(detectedMonths)].sort();
    detectedStart=detectedMonths[0];
    detectedEnd=endOfMonth(detectedMonths[detectedMonths.length-1]);
   }else{
    const dateRange=detectRawDateRange(rawSheets);
    detectedDays=dateRange.days;
    if(dateRange.start){detectedStart=dateRange.start.slice(0,7)+'-01';detectedEnd=endOfMonth(dateRange.end.slice(0,7)+'-01');}
   }
   if(officialParsed?.period){detectedStart=officialParsed.period+'-01';detectedEnd=endOfMonth(detectedStart);}

   const path='finance-raw/'+session.user.id+'/'+sha+'.v1.'+ext;
   const {error:storageError}=await supabase.storage.from('ciracle-private-files').upload(path,file,{contentType:file.type||'application/octet-stream',upsert:false});
   if(storageError)throw storageError;
   const {data:source,error:sourceError}=await supabase.from('source_files').insert({
    file_name:file.name,storage_path:path,source_platform:null,reporting_period_start:detectedStart,reporting_period_end:detectedEnd,
    uploaded_by:session.user.id,status:'uploaded',
    metadata:{sha256:sha,parser_version:2,source_kind:'finance',finance_document_type:docType,finance_document_label:types[docType],detected_period_start:detectedStart,detected_period_end:detectedEnd,detected_months:detectedMonths,detected_date_count:detectedDays.length,file_size:file.size,sheet_names:workbook.SheetNames,sheet_row_counts:sheetRows.map(x=>({sheet:x.name,row_count:x.rows.length})),source_row_count:totalRows,period_detection:'source_data_only',upload_stage:'raw_archive'}
   }).select('id').single();
   if(sourceError)throw sourceError;
   const periodLabel=detectedStart?(detectedStart.slice(0,7)+(detectedEnd&&detectedEnd.slice(0,7)!==detectedStart.slice(0,7)?' 至 '+detectedEnd.slice(0,7):'')):'期间待识别';
   const {data:batch,error:batchError}=await supabase.from('import_batches').insert({
    source_file_id:source.id,batch_name:'finance_'+docType+'_'+periodLabel+'_'+file.name,source_platform:null,
    period_start:detectedStart,period_end:detectedEnd,status:'pending',row_count:totalRows,accepted_count:0,rejected_count:0,
    created_by:session.user.id,validation_report:{stage:'raw_archive',document_type:docType,detected_period_start:detectedStart,detected_period_end:detectedEnd,detected_months:detectedMonths,detected_date_count:detectedDays.length,sheet_names:workbook.SheetNames,sheet_row_counts:sheetRows.map(x=>({sheet:x.name,row_count:x.rows.length})),period_detection:'source_data_only',note:'期间仅依据原始数据中的日期或会计期间表头自动识别；未识别的资料不按上传人选择或文件名强行归月。'}
   }).select('id').single();
   if(batchError)throw batchError;
   const records=[];
   for(const sheet of sheetRows){
    sheet.rows.forEach((row,index)=>{
     const dateKeyName=Object.keys(row).find(k=>/销售日期|单据日期|记账日期|发生日期|业务日期|日期|结算日期|date|time/i.test(k));
     const parsedDate=dateKeyName?parsePlatformDate(row[dateKeyName]):null;
     const codeKey=Object.keys(row).find(k=>/商品编码|产品编码|货品编码|商家编码|sku|商品代码/i.test(k));
     const normalized={};
     for(const [k,v] of Object.entries(row))normalized[String(k).trim()]=v instanceof Date?v.toISOString():v;
     records.push({batch_id:batch.id,source_row_number:index+2,platform:null,record_date:parsedDate,record_type:docType,external_product_code:codeKey?String(row[codeKey]??'').trim()||null:null,external_sku:null,raw_payload:{...normalized,__source_sheet:sheet.name,__source_file:file.name}});
    });
   }
   for(let i=0;i<records.length;i+=500){
    const {error:rowError}=await supabase.from('raw_records').insert(records.slice(i,i+500));
    if(rowError){
     await supabase.from('import_batches').update({status:'failed',rejected_count:records.length-i,validation_report:{stage:'raw_archive_failed',error:rowError.message}}).eq('id',batch.id);
     await supabase.from('source_files').update({status:'failed'}).eq('id',source.id);
     throw rowError;
    }
   }
   if(docType==='official_financial_statements'){
    const parsed=officialParsed;
    if(!parsed.items.length)throw new Error('原始文件已归档，但未能识别科目或会计期间。请确认表头包含科目编码、科目名称及“2026年第10期”等期间信息。'+(parsed.issues.length?' '+parsed.issues.join('；'):''));
    const parsedMonths=parsed.months?.length?parsed.months:[parsed.period+'-01'];
    const financeItems=parsed.items.map(item=>({month_start:item.month_start,category:item.category,item_name:item.item_name,amount:item.amount,amount_basis:item.amount_basis,source_type:'official_statement',source_file_id:source.id,source_row_ref:item.source_row_ref,source_period_start:item.source_period_start||item.month_start,source_period_end:item.source_period_end||endOfMonth(item.month_start),record_status:'unreviewed',notes:'按科目余额表表头自动识别会计期间；费用取本期发生额，不将本年累计额重复计入月度损益',created_by:session.user.id}));
    const {error:financeInsertError}=await supabase.from('finance_monthly_items').insert(financeItems);
    if(financeInsertError)throw financeInsertError;
    for(const monthStart of parsedMonths){
     const {error:supersedeError}=await supabase.from('finance_monthly_items').update({record_status:'superseded'}).eq('month_start',monthStart).eq('source_type','official_statement').like('source_row_ref','official_statement|%').neq('source_file_id',source.id).neq('record_status','excluded');
     if(supersedeError)throw supersedeError;
    }
    await supabase.from('import_batches').update({status:'committed',period_start:parsedMonths[0],period_end:endOfMonth(parsedMonths[parsedMonths.length-1]),accepted_count:financeItems.length,rejected_count:parsed.issues.length,validation_report:{stage:'official_statement_parsed',detected_period:parsed.period,parsed_months:parsedMonths,parsed_items:financeItems.length,checks:parsed.checks,account_totals:parsed.accountTotals,account_ytd_totals:parsed.accountYtdTotals,comparisons:parsed.comparisons,issues:parsed.issues,note:'会计期间从科目余额表表头读取；本期发生额按借方减贷方归属该期；本年累计发生额另存为年初至该期的累计参考，不重复计入月度损益。'}}).eq('id',batch.id);
    setMessage('已归档并解析科目余额表：自动识别会计期间 '+parsed.period+'，提取 '+financeItems.length+' 条科目数据。');
   }else{
    const parsed=managementParsed;
    if(docType==='inventory_balance'){
     await supabase.from('import_batches').update({status:'committed',accepted_count:totalRows,validation_report:{stage:'archived_non_pnl_source',document_type:docType,detected_period_start:detectedStart,detected_period_end:detectedEnd,issues:parsed.issues,note:detectedStart?'库存快照期间由原始日期字段识别。':'未发现库存日期字段，已归档但不强行归属月份。'}}).eq('id',batch.id);
     setMessage('已归档商品库存余额表。'+(detectedStart?'原始数据识别期间：'+periodLabel+'。':'原始数据未提供可识别的库存日期，暂不归属月份。')+'库存余额不会直接计入当月损益。');
    }else{
     if(!parsed.items.length)throw new Error('原始文件已归档，但未能从销售日期/单据日期识别有效经营数据。'+(parsed.issues.length?' '+parsed.issues.join('；'):''));
     const sourceType='raw_data';
     const financeItems=parsed.items.map(item=>({month_start:item.month_start,category:item.category,item_name:item.item_name,amount:item.amount,amount_basis:item.amount_basis,source_type:sourceType,source_file_id:source.id,source_row_ref:'finance|'+docType+'|'+item.source_row_ref,source_period_start:item.source_period_start,source_period_end:item.source_period_end,record_status:'unreviewed',notes:'依据原始单据日期自动归属月份；不使用手动月份或文件名。文件类型：'+docType,created_by:session.user.id}));
     const {error:financeInsertError}=await supabase.from('finance_monthly_items').insert(financeItems);
     if(financeInsertError)throw financeInsertError;
     for(const monthStart of parsed.months){
      const {error:supersedeError}=await supabase.from('finance_monthly_items').update({record_status:'superseded'}).eq('month_start',monthStart).eq('source_type',sourceType).like('source_row_ref','finance|'+docType+'|%').neq('source_file_id',source.id).neq('record_status','excluded');
      if(supersedeError)throw supersedeError;
     }
     const firstMonth=parsed.months[0],lastMonth=parsed.months[parsed.months.length-1];
     if(firstMonth&&lastMonth){
      const lastEnd=endOfMonth(lastMonth);
      await supabase.from('source_files').update({reporting_period_start:firstMonth,reporting_period_end:lastEnd}).eq('id',source.id);
      await supabase.from('import_batches').update({period_start:firstMonth,period_end:lastEnd}).eq('id',batch.id);
     }
     await supabase.from('import_batches').update({status:'committed',accepted_count:financeItems.length,rejected_count:parsed.issues.length,validation_report:{stage:'internal_finance_parsed',document_type:docType,detected_months:parsed.months,parsed_items:financeItems.length,issues:parsed.issues,note:'按原始单据日期自动归属；不使用手动月份。'}}).eq('id',batch.id);
     setMessage('已解析并归档内部经营资料：'+types[docType]+'。自动识别月份：'+parsed.months.map(x=>x.slice(0,7)).join('、')+'；写入 '+financeItems.length+' 条经营明细。'+(parsed.issues.length?' 待检查：'+parsed.issues.join('；'):''));
    }
   }
   await supabase.from('source_files').update({status:'processed'}).eq('id',source.id);
   setFile(null);e.target.reset();onUploaded?.();
  }catch(ex){setError(ex.message||'上传失败，请检查文件格式及数据库权限。');}
  finally{setBusy(false);}
 }
 return <section className="panel">
  <div className="panel-head"><div><h2>财务原始资料上传</h2><p>系统直接读取原始单据日期或科目余额表会计期间，自动识别日、月及跨月范围；不再手动选择月份。</p></div><span className="tag">原始资料归档</span></div>
  <form className="upload-form" onSubmit={upload}>
   <div className="upload-grid finance-upload-grid">
    <label>资料类型<select value={docType} onChange={e=>setDocType(e.target.value)}>{Object.entries(types).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
   </div>
   <label className="file-pick">选择财务 Excel / CSV 文件<input type="file" accept=".xlsx,.xls,.csv" onChange={e=>setFile(e.target.files?.[0]||null)} required/><small>{file?file.name+' · '+(file.size/1024/1024).toFixed(2)+' MB':'支持多工作表 XLSX、XLS、CSV，最大 50MB'}</small></label>
   <div className="upload-note"><b>自动识别规则</b><span>销售明细与销售利润表逐行读取销售日期/单据日期，跨月文件自动拆分；科目余额表读取表头会计期间；库存表仅在原始数据含日期时归属期间。无法识别的期间会提示，不根据文件名或上传时间猜测。</span></div>
   <button type="submit" disabled={busy||!canEdit}>{busy?'正在归档并识别期间…':'上传并解析经营数据'}</button>
   {!canEdit&&<small>当前账户无法上传财务资料。</small>}
  </form>
  {message&&<div className="success">{message}</div>}{error&&<div className="error">{error}</div>}
 </section>;
}

function calculateManagementPnl(rows) {
 const active=(rows||[]).filter(x=>['raw_data','official_statement'].includes(x.source_type)&&x.record_status!=='excluded'&&x.record_status!=='superseded');
 const docType=x=>String(x.source_row_ref||'').split('|')[1]||'';
 const rawRows=active.filter(x=>x.source_type==='raw_data');
 const docs=new Set(rawRows.map(docType));
 const sumRaw=(category,basis,types)=>{
  return rawRows.filter(x=>x.category===category&&x.amount_basis===basis&&(!types||types.includes(docType(x)))).reduce((n,x)=>n+Number(x.amount||0),0);
 };
 const sumAccount=(category)=>{
  return active.filter(x=>x.source_type==='official_statement'&&x.category===category&&x.amount_basis==='official_ex_vat'&&String(x.source_row_ref||'').endsWith('|period_total')).reduce((n,x)=>n+Number(x.amount||0),0);
 };
 const revenue=sumRaw('revenue','ex_vat',['sales_detail']);
 const cogs=sumRaw('product_cost','ex_vat',['profit_statement']);
 const salesExpense=sumAccount('sales_expense_total');
 const adminExpense=sumAccount('admin_expense_total');
 const financeCost=sumAccount('finance_cost_total');
 const expenseBreakdown={sales_expense_total:salesExpense,admin_expense_total:adminExpense};
 const operatingExpenses=salesExpense+adminExpense;
 const incomeTax=null;
 const salesVat=sumRaw('sales_vat','tax',['sales_detail']);
 const hasRevenue=docs.has('sales_detail')&&rawRows.some(x=>x.category==='revenue'&&docType(x)==='sales_detail');
 const hasCogs=docs.has('profit_statement')&&rawRows.some(x=>x.category==='product_cost'&&docType(x)==='profit_statement');
 const officialParentRows=active.filter(x=>x.source_type==='official_statement'&&String(x.source_row_ref||'').endsWith('|period_total'));
 const hasSalesExpense=officialParentRows.some(x=>x.category==='sales_expense_total');
 const hasAdminExpense=officialParentRows.some(x=>x.category==='admin_expense_total');
 const hasFinanceCost=officialParentRows.some(x=>x.category==='finance_cost_total');
 const hasExpenses=hasSalesExpense&&hasAdminExpense&&hasFinanceCost;
 const missing=[];
 if(!hasRevenue) missing.push('金蝶销售明细表');
 if(!hasCogs) missing.push('金蝶销售利润表');
 if(!hasSalesExpense||!hasAdminExpense||!hasFinanceCost) missing.push('财务报表-科目余额表（销售费用、管理费用、财务费用本期发生额）');
 const complete=hasRevenue&&hasCogs&&hasExpenses;
 const grossProfit=hasRevenue&&hasCogs?revenue-cogs:null;
 const operatingProfitBeforeFinance=complete?revenue-cogs-operatingExpenses:null;
 const operatingProfit=operatingProfitBeforeFinance;
 const profitBeforeTax=complete?operatingProfit-financeCost:null;
 const netProfit=null;
 return {revenue,cogs,expenseBreakdown,operatingExpenses,salesExpense,adminExpense,financeCost,incomeTax,salesVat,grossProfit,operatingProfitBeforeFinance,operatingProfit,profitBeforeTax,netProfit,complete,missing,months:[...new Set(active.map(x=>x.month_start))].sort(),docs:[...docs]};
}

function FinanceDashboard({supabase,session,membership}) {
 const [items,setItems]=useState([]),[checks,setChecks]=useState([]),[monthly,setMonthly]=useState([]),[sources,setSources]=useState([]);
 const [month,setMonth]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[loading,setLoading]=useState(true),[reprocessing,setReprocessing]=useState('');
 const canEdit=['admin','editor'].includes(membership?.role);
 const categoryNames={revenue:'销售收入',product_cost:'产品成本',logistics:'物流费用',marketing:'营销费用',sales_service:'销售服务费',other_sales:'样品及其他销售费用',reimbursement:'报销费用',testing_filing:'检测及备案',payroll_insurance:'工资与社保',other:'其他费用',sales_expense_total:'销售费用合计',admin_expense_total:'管理费用合计',finance_cost_total:'财务费用合计',tax:'税费',sales_vat:'销项增值税（不作为费用扣减）',tax_surcharge:'税金及附加',income_tax:'所得税',tax_liability:'应交税费余额（非损益）',finance_cost:'财务费用',internal_check_revenue:'销售利润表收入核对值',inventory_balance:'库存余额（资产存量）',adjustment:'调整项',official_check_product_cost:'财务报表核对·产品成本',official_check_tax:'财务报表核对·税金及附加',official_check_sales_expense_total:'财务报表核对·销售费用合计',official_check_admin_expense_total:'财务报表核对·管理费用合计',official_check_finance_cost_total:'财务报表核对·财务费用合计',official_check_operating_profit:'财务报表核对·营业利润',official_check_profit_before_tax:'财务报表核对·利润总额',official_check_income_tax:'财务报表核对·所得税',official_check_net_profit:'财务报表核对·净利润'};
 const sourceNames={raw_data:'内部原始数据',manual_statement:'历史手动数据',official_statement:'财务报表数据',derived:'系统计算'};
 const statusNames={unreviewed:'待核对',reconciled:'已核对',superseded:'已被新版替代',excluded:'已排除'};
 const checkNames={pending:'待核对',matched:'一致',raw_selected:'采用原始数据',manual_selected:'采用手动值',needs_review:'需复核'};
 async function load(){
  setLoading(true);setError('');
  const [i,c,m,s]=await Promise.all([
   supabase.from('finance_monthly_items').select('id,month_start,category,item_name,amount,amount_basis,source_type,source_file_id,source_row_ref,source_period_start,source_period_end,record_status,notes,created_at').order('month_start',{ascending:false}).limit(10000),
   supabase.from('finance_reconciliations').select('id,month_start,metric_key,metric_label,raw_value,manual_value,selected_value,selected_source,difference,reconciliation_status,explanation,raw_source_file_id,manual_source_file_id').order('month_start',{ascending:false}).limit(5000),
   supabase.from('finance_monthly').select('month_start,revenue_ex_vat,product_cogs,marketing_expense,payroll_expense,logistics_expense,other_expense,operating_profit,status,source_file_name,notes').order('month_start',{ascending:false}).limit(120),
   supabase.from('source_files').select('id,file_name,storage_path,source_platform,reporting_period_start,reporting_period_end,status,uploaded_at,metadata').order('uploaded_at',{ascending:false}).limit(100)
  ]);
  const failed=[i.error,c.error,m.error,s.error].filter(Boolean);
  if(failed.length){setError(failed.map(x=>x.message).join(' · '));setLoading(false);return;}
  const nextItems=i.data||[],nextChecks=c.data||[],nextMonthly=m.data||[],nextSources=s.data||[];
  setItems(nextItems);setChecks(nextChecks);setMonthly(nextMonthly);setSources(nextSources);
  const allMonths=[...new Set([...nextItems.map(x=>x.month_start),...nextChecks.map(x=>x.month_start),...nextMonthly.map(x=>x.month_start),...nextSources.map(x=>x.reporting_period_start?.slice(0,7)+'-01')].filter(x=>x&&x!=='undefined-01'))].sort().reverse();
  if(!month&&allMonths.length)setMonth(allMonths[0]);
  else if(month&&!allMonths.includes(month)&&allMonths.length)setMonth(allMonths[0]);
  setLoading(false);
 }
 useEffect(()=>{load();},[]);
 async function reprocessArchived(source){
  if(!canEdit||!source?.storage_path)return;
  setError('');setNotice('');setReprocessing(source.id);
  try{
   const docType=source.metadata?.finance_document_type;
   const period=source.metadata?.period_month||source.reporting_period_start?.slice(0,7);
   if(!docType)throw new Error('无法识别原始文件类型。');
   const {data:blob,error:downloadError}=await supabase.storage.from('ciracle-private-files').download(source.storage_path);
   if(downloadError)throw downloadError;
   const bytes=await blob.arrayBuffer();
   const workbook=XLSX.read(bytes,{type:'array',cellDates:true});
   const rawSheets=workbook.SheetNames.map(name=>({name,rows:XLSX.utils.sheet_to_json(workbook.Sheets[name],{header:1,defval:null,raw:true})}));
   const {data:batch,error:batchError}=await supabase.from('import_batches').select('id').eq('source_file_id',source.id).maybeSingle();
   if(batchError)throw batchError;
   let parsed,sourceType;
   if(docType==='official_financial_statements'){
    parsed=parseOfficialFinanceWorkbook(rawSheets);sourceType='official_statement';
   }else{
    parsed=parseManagementFinanceWorkbook(rawSheets,docType,period);sourceType=docType==='manual_pnl'?'manual_statement':'raw_data';
   }
   if(docType==='inventory_balance'){
    if(batch?.id)await supabase.from('import_batches').update({status:'committed',validation_report:{stage:'archived_non_pnl_source',document_type:docType,period_month:period,issues:parsed.issues,note:'库存余额仅作为成本核对依据，不直接计入损益。'}}).eq('id',batch.id);
    await supabase.from('source_files').update({status:'processed'}).eq('id',source.id);
    setNotice('库存余额表已重新检查并保留为资产存量参考，未计入损益。');
    await load();return;
   }
   if(!parsed.items?.length)throw new Error('原始文件已读取，但没有提取到可反映的财务项目。'+(parsed.issues?.length?' '+parsed.issues.join('；'):''));
   const months=parsed.months?.length?parsed.months:[...new Set(parsed.items.map(x=>x.month_start).filter(Boolean))].sort();
   const financeItems=parsed.items.map(item=>({month_start:item.month_start||period+'-01',category:item.category,item_name:item.item_name,amount:item.amount,amount_basis:item.amount_basis,source_type:sourceType,source_file_id:source.id,source_row_ref:sourceType==='official_statement'?item.source_row_ref:'finance|'+docType+'|'+item.source_row_ref,source_period_start:item.source_period_start||item.month_start||period+'-01',source_period_end:item.source_period_end||source.reporting_period_end,record_status:'unreviewed',notes:sourceType==='official_statement'?'财务报表客观凭证；不自动并入内部经营损益':'内部经营资料；按原始日期或月份列归属。文件类型：'+docType,created_by:session.user.id}));
   const {data:insertedItems,error:insertError}=await supabase.from('finance_monthly_items').insert(financeItems).select('id');
   if(insertError)throw insertError;
   const insertedIds=(insertedItems||[]).map(x=>x.id);
   if(!insertedIds.length)throw new Error('财务明细写入后未返回记录编号，无法安全替换旧版本。');
   const {error:oldSameFileError}=await supabase.from('finance_monthly_items').update({record_status:'superseded'}).eq('source_file_id',source.id).not('id','in','('+insertedIds.join(',')+')').neq('record_status','excluded');
   if(oldSameFileError)throw oldSameFileError;
   for(const monthStart of months){
    const query=supabase.from('finance_monthly_items').update({record_status:'superseded'}).eq('month_start',monthStart).eq('source_type',sourceType).neq('source_file_id',source.id).neq('record_status','excluded');
    const {error:supersedeError}=sourceType==='official_statement'?await query.like('source_row_ref','official_statement|%'):await query.like('source_row_ref','finance|'+docType+'|%');
    if(supersedeError)throw supersedeError;
   }
   const firstMonth=months[0],lastMonth=months[months.length-1];
   const lastMonthEnd=new Date(Date.UTC(Number(lastMonth.slice(0,4)),Number(lastMonth.slice(5,7)),0)).toISOString().slice(0,10);
   await supabase.from('source_files').update({status:'processed',reporting_period_start:firstMonth,reporting_period_end:lastMonthEnd}).eq('id',source.id);
   if(batch?.id)await supabase.from('import_batches').update({status:'committed',period_start:firstMonth,period_end:lastMonthEnd,accepted_count:financeItems.length,rejected_count:parsed.issues?.length||0,validation_report:{stage:'reprocessed_from_archive',document_type:docType,parsed_months:months,parsed_items:financeItems.length,checks:parsed.checks,account_totals:parsed.accountTotals,account_ytd_totals:parsed.accountYtdTotals,comparisons:parsed.comparisons,issues:parsed.issues||[]}}).eq('id',batch.id);
   setNotice('重新解析完成：'+source.file_name+'；归属月份 '+months.map(x=>x.slice(0,7)).join('、')+'；写入 '+financeItems.length+' 条记录。');
   await load();
  }catch(ex){setError('重新解析失败：'+(ex.message||'请检查原始文件及权限。'));}
  finally{setReprocessing('');}
 }
 const monthItems=items.filter(x=>x.month_start===month&&x.record_status!=='excluded'&&x.record_status!=='superseded');
 const monthChecks=checks.filter(x=>x.month_start===month);
 const monthSummary=monthly.find(x=>x.month_start===month);
 const monthPnl=calculateManagementPnl(monthItems);
 const yearRows=items.filter(x=>String(x.month_start||'').startsWith(String(month||'').slice(0,4))&&x.source_type==='raw_data'&&x.record_status!=='excluded'&&x.record_status!=='superseded');
 const yearMonthKeys=[...new Set(yearRows.map(x=>x.month_start))].sort();
 const yearPnlRows=yearMonthKeys.map(key=>calculateManagementPnl(yearRows.filter(x=>x.month_start===key)));
 const completeYearPnl=yearPnlRows.filter(x=>x.complete);
 const ytdPnl=completeYearPnl.reduce((acc,x)=>({revenue:acc.revenue+x.revenue,cogs:acc.cogs+x.cogs,operatingExpenses:acc.operatingExpenses+x.operatingExpenses,operatingProfit:acc.operatingProfit+x.operatingProfit,financeCost:acc.financeCost+x.financeCost,profitBeforeTax:acc.profitBeforeTax+x.profitBeforeTax,netProfit:acc.netProfit+x.netProfit}),{revenue:0,cogs:0,operatingExpenses:0,operatingProfit:0,financeCost:0,profitBeforeTax:0,netProfit:0});
 const monthSources=sources.filter(x=>x.reporting_period_start&&x.reporting_period_end&&month&&x.reporting_period_start<=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).toISOString().slice(0,10)&&x.reporting_period_end>=month);
 const totals={};
 for(const row of monthItems){
  if(!totals[row.category])totals[row.category]={raw:0,rawBreakdown:{},manual:0,official:0,derived:0,rawCount:0,manualCount:0,officialCount:0,unreviewed:0,basis:new Set()};
  const g=totals[row.category],v=Number(row.amount||0);
  if(row.source_type==='raw_data'){g.raw+=v;g.rawCount++;const sourceKey=String(row.source_row_ref||'').split('|')[1]+'|'+row.amount_basis;g.rawBreakdown[sourceKey]=(g.rawBreakdown[sourceKey]||0)+v;}
  if(row.source_type==='manual_statement'){g.manual+=v;g.manualCount++;}
  if(row.source_type==='official_statement'){g.official+=v;g.officialCount++;}
  if(row.source_type==='derived')g.derived+=v;
  if(row.record_status==='unreviewed')g.unreviewed++;
  g.basis.add(row.amount_basis);
 }
 const selected=(key)=>monthChecks.find(x=>x.metric_key===key);
 const revenueCheck=selected('revenue');
 const rawRevenue=totals.revenue?.raw;
 const confirmedRevenue=monthPnl.docs.includes('sales_detail')?monthPnl.revenue:(revenueCheck?.selected_value!==null&&revenueCheck?.selected_value!==undefined?Number(revenueCheck.selected_value):rawRevenue!==undefined&&totals.revenue.rawCount?rawRevenue:null);
 const operatingCheck=selected('operating_profit');
 const operatingValue=monthPnl.complete?monthPnl.operatingProfit:(operatingCheck?.selected_value!==null&&operatingCheck?.selected_value!==undefined?Number(operatingCheck.selected_value):(monthSummary?.status==='confirmed'&&monthSummary?.operating_profit!==null?Number(monthSummary.operating_profit):null));
 const margin=confirmedRevenue&&operatingValue!==null?operatingValue/confirmedRevenue*100:null;
 const pendingChecks=monthChecks.filter(x=>['pending','needs_review'].includes(x.reconciliation_status)).length;
 const missingCore=monthPnl.complete?[]:monthPnl.missing;
 const basisText=(g)=>g?[...g.basis].map(x=>({ex_vat:'不含税',incl_vat:'含税',vat:'税额',official_ex_vat:'财务报表不含税',tax:'税费金额',balance:'期末余额（非损益）',unknown:'口径未定'}[x]||x)).join(' / '):'—';
 const sumSource=(sourceType,category,basis,docType)=>monthItems.filter(x=>x.source_type===sourceType&&x.category===category&&x.amount_basis===basis&&(!docType||String(x.source_row_ref||'').split('|')[1]===docType)&&x.record_status!=='excluded'&&x.record_status!=='superseded').reduce((n,x)=>n+Number(x.amount||0),0);
 const officialAmount=(category)=>sumSource('official_statement',category,'official_ex_vat')+sumSource('official_statement',category,'tax');
 const comparisonRows=[
  {key:'revenue',label:'销售收入（不含税）',internal:sumSource('raw_data','revenue','ex_vat','sales_detail'),official:sumSource('official_statement','revenue','official_ex_vat'),internalReady:monthItems.some(x=>x.source_type==='raw_data'&&x.category==='revenue'&&String(x.source_row_ref||'').split('|')[1]==='sales_detail')},
  {key:'product_cost',label:'产品销售成本',internal:sumSource('raw_data','product_cost','ex_vat','profit_statement'),official:sumSource('official_statement','official_check_product_cost','official_ex_vat'),internalReady:monthItems.some(x=>x.source_type==='raw_data'&&x.category==='product_cost'&&String(x.source_row_ref||'').split('|')[1]==='profit_statement')},

 ];
 return <div className="finance-dashboard">
  <div className="section-head"><div><h2>月度财务与利润管理</h2><p>销售收入与产品成本采用金蝶明细；销售、管理、财务费用采用科目余额表本期发生额。缺失资料不按零处理。</p></div><div className="finance-month-tools"><select value={month} onChange={e=>setMonth(e.target.value)}><option value="">选择月份</option>{[...new Set([...items.map(x=>x.month_start),...checks.map(x=>x.month_start),...monthly.map(x=>x.month_start),...sources.map(x=>x.reporting_period_start?.slice(0,7)+'-01')].filter(x=>x&&x!=='undefined-01'))].sort().reverse().map(x=><option key={x} value={x}>{x.slice(0,7)}</option>)}</select><button className="secondary" type="button" onClick={load}>刷新数据</button></div></div>
  {error&&<div className="error">{error}</div>}{notice&&<div className="success">{notice}</div>}
  <FinanceRawUpload supabase={supabase} session={session} canEdit={canEdit} onUploaded={load}/>
  {loading?<div className="empty-panel compact">正在读取财务数据…</div>:!month?<div className="empty-panel">尚无月度财务数据。先建立统一报表结构，后续上传文件后自动显示。</div>:<>
   <div className="metrics">
    <Metric label="销售收入（不含税）" value={confirmedRevenue===null?'—':'¥'+money(confirmedRevenue)} hint={revenueCheck?.selected_source==='raw_data'?'按对账选定的原始数据':'仅显示可确认的原始数据'}/>
    <Metric label="经营利润" value={operatingValue===null?'—':'¥'+money(operatingValue)} hint={monthPnl.complete?'按内部原始资料自动计算，待管理员确认':monthSummary?.status==='confirmed'?'月度汇总已确认':operatingCheck?'按对账结果':'等待完整费用及利润核对'}/>
    <Metric label="经营利润率" value={margin===null?'—':margin.toFixed(2)+'%'} hint="经营利润 ÷ 不含税销售收入"/>
    <Metric label="待核对项目" value={count(pendingChecks)} hint={'缺少核心原始类别 '+missingCore.length+' 项'}/>
   </div>
   <section className="panel"><div className="panel-head"><div><h2>内部经营损益自动计算</h2><p>销售收入和产品成本采用金蝶内部明细；销售、管理及财务费用采用科目余额表本期发生额。平台广告费可另行手动记录作渠道分析，不重复计入损益。销项增值税单独列示，不作为费用扣减。</p></div><span className="tag">{monthPnl.complete?'资料齐全，待审核':'资料待补齐'}</span></div>
    <div className="table-wrap"><table className="sales-table"><thead><tr><th>内部损益项目</th><th>本月金额（RMB）</th><th>说明</th></tr></thead><tbody>
     <tr><td>销售收入（不含税）</td><td>{monthPnl.docs.includes('sales_detail')?'¥'+money(monthPnl.revenue):'—'}</td><td>金蝶销售明细表</td></tr>
     <tr><td>产品销售成本</td><td>{monthPnl.docs.includes('profit_statement')?'¥'+money(monthPnl.cogs):'—'}</td><td>金蝶销售利润表</td></tr>
     <tr><td>销售毛利</td><td>{monthPnl.grossProfit===null?'—':'¥'+money(monthPnl.grossProfit)}</td><td>销售收入－产品销售成本</td></tr>
     <tr><td>销售费用</td><td>{monthPnl.complete?'¥'+money(monthPnl.salesExpense):'—'}</td><td>科目余额表：本期发生额（借方－贷方）</td></tr>
     <tr><td>管理费用</td><td>{monthPnl.complete?'¥'+money(monthPnl.adminExpense):'—'}</td><td>科目余额表：本期发生额（借方－贷方）</td></tr>
     <tr><td>经营利润（未扣财务费用）</td><td className="strong-cell">{monthPnl.operatingProfit===null?'待资料完整':'¥'+money(monthPnl.operatingProfit)}</td><td>销售收入－产品成本－销售费用－管理费用</td></tr>
     <tr><td>财务费用</td><td>{monthPnl.complete?'¥'+money(monthPnl.financeCost):'—'}</td><td>科目余额表：本期发生额（借方－贷方）</td></tr>
     <tr><td>税前利润</td><td>{monthPnl.profitBeforeTax===null?'待资料完整':'¥'+money(monthPnl.profitBeforeTax)}</td><td>经营利润－财务费用</td></tr>
     <tr><td>所得税 / 净利润</td><td>待税额数据</td><td>当前费用口径未单独导入所得税，不自动推算净利润</td></tr>
     <tr><td>销项增值税（参考）</td><td>{monthPnl.docs.includes('sales_detail')?'¥'+money(monthPnl.salesVat):'—'}</td><td>不计入经营费用</td></tr>
    </tbody></table></div>
    {!monthPnl.complete&&<div className="upload-note"><b>本月暂不确认经营利润</b><span>尚缺：{monthPnl.missing.join('、')}。含税、未税口径不明的金额不会自动混入不含税损益。</span></div>}
    <div className="finance-ytd"><b>{String(month||'').slice(0,4)} 年累计（仅累计资料完整月份）</b><span>已完整计算 {completeYearPnl.length} / {yearMonthKeys.length} 个月</span><div className="table-wrap"><table className="sales-table"><thead><tr><th>指标</th><th>年累计金额</th></tr></thead><tbody><tr><td>销售收入</td><td>{completeYearPnl.length?'¥'+money(ytdPnl.revenue):'—'}</td></tr><tr><td>产品成本</td><td>{completeYearPnl.length?'¥'+money(ytdPnl.cogs):'—'}</td></tr><tr><td>经营费用</td><td>{completeYearPnl.length?'¥'+money(ytdPnl.operatingExpenses):'—'}</td></tr><tr><td>经营利润</td><td>{completeYearPnl.length?'¥'+money(ytdPnl.operatingProfit):'—'}</td></tr><tr><td>税前利润</td><td>{completeYearPnl.length?'¥'+money(ytdPnl.profitBeforeTax):'—'}</td></tr></tbody></table></div></div>
   </section>
   <section className="panel"><div className="panel-head"><div><h2>{month.slice(0,7)} · 费用与收入分类</h2><p>损益计算只采用科目余额表中销售费用、管理费用、财务费用的本期发生额；子科目仅供查看，不重复计入。</p></div><span className="tag">{monthItems.length} 条记录</span></div>
    {Object.keys(totals).length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>项目</th><th>内部原始数据</th><th>历史手动数据</th><th>财务报表客观凭证</th><th>系统计算</th><th>口径</th><th>未核对</th></tr></thead><tbody>{Object.entries(totals).sort((a,b)=>(Object.keys(categoryNames).indexOf(a[0])-Object.keys(categoryNames).indexOf(b[0]))).map(([key,g])=><tr key={key}><td>{categoryNames[key]||key}</td><td>{g.rawCount?Object.entries(g.rawBreakdown).map(([k,v])=><div key={k}>{k.replace('|',' · ')}: ¥{money(v)}</div>):'—'}</td><td>{g.manualCount?'¥'+money(g.manual):'—'}</td><td>{g.officialCount?'¥'+money(g.official):'—'}</td><td>{g.derived?'¥'+money(g.derived):'—'}</td><td>{basisText(g)}</td><td>{g.unreviewed?count(g.unreviewed):'0'}</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">本月尚无财务明细记录。</div>}
   </section>
   {monthItems.some(x=>x.source_type==='official_statement')&&<section className="panel"><div className="panel-head"><div><h2>财务报表科目编码明细（客观凭证）</h2><p>按科目编码分类；父级汇总科目不重复计入。此处金额不自动并入内部经营损益。</p></div><span className="tag">{monthItems.filter(x=>x.source_type==='official_statement').length} 条科目</span></div><div className="table-wrap"><table className="sales-table"><thead><tr><th>科目编码 / 项目</th><th>分类</th><th>金额</th><th>金额口径</th><th>来源行</th></tr></thead><tbody>{monthItems.filter(x=>x.source_type==='official_statement').map(x=><tr key={x.id}><td>{x.item_name}</td><td>{categoryNames[x.category]||x.category}</td><td>¥{money(x.amount)}</td><td>{basisText({basis:new Set([x.amount_basis])})}</td><td>{x.source_row_ref}</td></tr>)}</tbody></table></div></section>}
   {monthItems.some(x=>x.source_type==='official_statement')&&<section className="panel"><div className="panel-head"><div><h2>经营数据与财务报表核对</h2><p>按相同项目和科目编码分类比较；差异仅提示，不自动调整内部金额。</p></div><span className="tag">对照分析</span></div><div className="table-wrap"><table className="sales-table"><thead><tr><th>指标</th><th>内部经营数据</th><th>财务报表凭证</th><th>差异（内部－财务报表）</th><th>状态</th></tr></thead><tbody>{comparisonRows.map(row=>{const officialReady=row.officialReady??monthItems.some(x=>x.source_type==='official_statement'&&(x.category===row.key||x.category==='official_check_'+row.key||(row.key==='payroll'&&x.category==='payroll_insurance')));const both=row.internalReady&&officialReady&&row.internal!==null&&row.internal!==undefined;const diff=both?Number((Number(row.internal)-Number(row.official)).toFixed(2)):null;return <tr key={row.key}><td>{row.label}</td><td>{row.internalReady&&row.internal!==null?'¥'+money(row.internal):'—'}</td><td>{officialReady?'¥'+money(row.official):'—'}</td><td>{diff===null?'—':'¥'+money(diff)}</td><td>{!row.internalReady?'待内部资料':!officialReady?'待财务报表':Math.abs(diff)<0.01?'一致':'差异待解释'}</td></tr>;})}</tbody></table></div></section>}
   <section className="panel"><div className="panel-head"><div><h2>历史核对记录</h2><p>保留既有核对记录；新月份按当前统一口径计算</p></div><span className="tag">{monthChecks.length} 项核对</span></div>
    {monthChecks.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>指标</th><th>原始数据</th><th>历史手动值</th><th>差异</th><th>采用值</th><th>采用来源</th><th>状态</th></tr></thead><tbody>{monthChecks.map(x=><tr key={x.id}><td>{x.metric_label}</td><td>{x.raw_value===null?'—':'¥'+money(x.raw_value)}</td><td>{x.manual_value===null?'—':'¥'+money(x.manual_value)}</td><td>{x.difference===null?'—':'¥'+money(x.difference)}</td><td className="strong-cell">{x.selected_value===null?'—':'¥'+money(x.selected_value)}</td><td>{{raw_data:'原始数据',manual_statement:'历史手动值',pending:'待决定'}[x.selected_source]||x.selected_source}</td><td>{checkNames[x.reconciliation_status]||x.reconciliation_status}</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">尚未建立本月的逐项对账记录。</div>}
   </section>
   <section className="panel"><div className="panel-head"><div><h2>月度原始文件与资料完整度</h2><p>同一月份可保留多个版本；新版不覆盖旧文件</p></div><span className="tag">{monthSources.length} 个文件</span></div>
    {monthSources.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>文件名</th><th>期间</th><th>类型</th><th>状态</th><th>上传时间</th></tr></thead><tbody>{monthSources.map(x=><tr key={x.id}><td>{x.file_name}</td><td>{x.reporting_period_start} 至 {x.reporting_period_end||'—'}</td><td>{x.source_platform||'财务 / 经营'}</td><td>{x.status}{canEdit&&x.metadata?.source_kind==='finance'&&x.storage_path&&<button className="secondary" type="button" disabled={reprocessing===x.id} onClick={()=>reprocessArchived(x)}>{reprocessing===x.id?'解析中…':'重新解析'}</button>}</td><td>{new Date(x.uploaded_at).toLocaleString('zh-CN')}</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">本月尚未上传财务原始文件。</div>}
   </section>
   <section className="panel"><div className="panel-head"><div><h2>当前月份数据状态</h2><p>以下状态用于防止未完成月份被误当作正式经营结果</p></div></div>
    <div className="finance-completeness"><div><b>内部原始财务明细</b><span>{monthItems.some(x=>x.source_type==='raw_data')?'已导入':'待上传'}</span></div><div><b>财务报表客观凭证</b><span>{monthItems.some(x=>x.source_type==='official_statement')?'已解析':'待上传'}</span></div><div><b>历史手动数据</b><span>{monthItems.some(x=>x.source_type==='manual_statement')?'已导入':'待上传'}</span></div><div><b>逐项差异核对</b><span>{monthChecks.length?pendingChecks?'有待核对项':'已建立核对记录':'待建立'}</span></div><div><b>月报确认状态</b><span>{monthSummary?.status==='confirmed'?'已确认':'未确认 / 草稿'}</span></div></div>
    {missingCore.length>0&&<div className="upload-note"><b>尚缺核心项目</b><span>{missingCore.map(x=>categoryNames[x]||x).join('、')}。缺少的数据不会按 0 元处理，也不会生成正式经营利润率。</span></div>}
   </section>
  </>}
 </div>;
}

function AccessLogDashboard({supabase}) {
 const [rows,setRows]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const load=async()=>{
  setLoading(true);setError('');
  const {data,error}=await supabase.from('app_access_logs').select('id,user_id,display_name,event_type,route,user_agent,created_at').order('created_at',{ascending:false}).limit(500);
  if(error)setError(error.message);else setRows(data||[]);
  setLoading(false);
 };
 useEffect(()=>{load();},[]);
 const labels={login:'登录成功',visit:'进入系统',logout:'退出登录'};
 return <div className="access-dashboard">
  <div className="section-head"><div><h2>登录与访问记录</h2><p>记录已授权成员的成功登录、进入系统及主动退出；不保存密码、令牌或 IP 地址。</p></div><button className="secondary" onClick={load}>刷新记录</button></div>
  {error&&<div className="error">{error}</div>}
  {loading?<div className="empty-panel compact">正在读取访问记录…</div>:rows.length?<div className="panel"><div className="access-summary"><b>最近 {rows.length} 条记录</b><span>仅管理员可查看</span></div><div className="table-wrap"><table className="sales-table access-table"><thead><tr><th>时间</th><th>成员</th><th>事件</th><th>页面</th><th>设备信息</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{new Date(r.created_at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})}</td><td><b>{r.display_name||'未命名成员'}</b><small className="access-id">{r.user_id}</small></td><td><span className={'access-event '+r.event_type}>{labels[r.event_type]||r.event_type}</span></td><td>{r.route||'/'}</td><td className="access-agent">{r.user_agent||'—'}</td></tr>)}</tbody></table></div></div>:<div className="empty-panel">暂无访问记录；新登录后将开始记录。</div>}
 </div>;
}

function ExecutiveDashboard({supabase,lang}) {
 const tr=(zh,ko)=>lang==='ko'?ko:zh;
 const [sources,setSources]=useState([]),[sales,setSales]=useState([]),[profit,setProfit]=useState([]),[expenses,setExpenses]=useState([]);
 const [year,setYear]=useState('2026'),[cutoff,setCutoff]=useState('ALL'),[loading,setLoading]=useState(true),[error,setError]=useState('');
 useEffect(()=>{
  let alive=true;
  async function load(){
   setLoading(true);setError('');
   const {data,error:queryError}=await supabase.rpc('get_management_overview_data');
   if(!alive)return;
   if(queryError){setError(queryError.message);setLoading(false);return;}
   const salesRows=(data?.sales||[]).map(x=>({...x,date:x.sale_date,month:String(x.sale_date||'').slice(0,7)}));
   const profitRows=(data?.profit||[]).map(x=>({...x,date:x.sale_date,month:String(x.sale_date||'').slice(0,7)}));
   if(alive){setSales(salesRows);setProfit(profitRows);setExpenses(data?.expenses||[]);setSources([]);setLoading(false);}
  }
  load();
  return ()=>{alive=false;};
 },[supabase]);
 const years=[...new Set([...sales.map(x=>x.month.slice(0,4)),...profit.map(x=>x.month.slice(0,4)),...expenses.map(x=>String(x.month_start).slice(0,4))])].sort();
 const activeYear=years.includes(year)?year:(years[years.length-1]||'2026');
 const months=[...new Set([...sales,...profit].filter(x=>x.month.startsWith(activeYear)).map(x=>x.month))].sort();
 const activeMonth=cutoff==='ALL'?'':cutoff&&months.includes(cutoff)?cutoff:(months[months.length-1]||'');
 const within=(x)=>x.month.startsWith(activeYear)&&(!activeMonth||x.month<=activeMonth);
 const sRows=sales.filter(within),pRows=profit.filter(within);
 const sum=(rows,key)=>rows.reduce((n,x)=>n+Number(x[key]||0),0);
 const revenue=sum(sRows,'amount'),qty=sum(sRows,'qty'),cogs=sum(pRows,'cost'),gross=sum(pRows,'gross')||sum(pRows,'revenue')-cogs;
 const salesMonths=[...new Set(sRows.map(x=>x.month))];
 const profitCoverageComplete=salesMonths.length>0&&salesMonths.every(m=>pRows.some(x=>x.month===m));
 const grossMargin=profitCoverageComplete&&revenue?gross/revenue*100:null,costRate=profitCoverageComplete&&revenue?cogs/revenue*100:null;
 const expRows=expenses.filter(x=>String(x.month_start).startsWith(activeYear)&&(!activeMonth||String(x.month_start).slice(0,7)<=activeMonth)&&x.source_row_ref?.endsWith('|period_total'));
 const expSum=cat=>sum(expRows.filter(x=>x.category===cat),'amount');
 const salesExpense=expSum('sales_expense_total'),adminExpense=expSum('admin_expense_total'),financeCost=expSum('finance_cost_total');
 const hasSalesExpense=expRows.some(x=>x.category==='sales_expense_total'&&Number(x.amount)>0),hasAdminExpense=expRows.some(x=>x.category==='admin_expense_total'&&Number(x.amount)>0),hasFinanceCost=expRows.some(x=>x.category==='finance_cost_total'&&Number(x.amount)>0);
 const expenseCoverageComplete=salesMonths.length>0&&salesMonths.every(m=>['sales_expense_total','admin_expense_total','finance_cost_total'].every(cat=>expRows.some(x=>String(x.month_start).slice(0,7)===m&&x.category===cat&&Number(x.amount)>0)));
 const operatingProfit=expenseCoverageComplete&&pRows.length?revenue-cogs-salesExpense-adminExpense:null;
 const productMap=new Map(),customerMap=new Map(),channelMap=new Map(),monthMap=new Map();
 for(const r of sRows){
  const p=productMap.get(r.code)||{code:r.code,name:r.name,spec:r.spec,qty:0,amount:0};p.qty+=r.qty;p.amount+=r.amount;productMap.set(r.code,p);
  const c=customerMap.get(r.customer)||{name:r.customer,amount:0,qty:0};c.amount+=r.amount;c.qty+=r.qty;customerMap.set(r.customer,c);
  const ch=channelMap.get(r.channel)||{name:r.channel,amount:0,qty:0};ch.amount+=r.amount;ch.qty+=r.qty;channelMap.set(r.channel,ch);
  const m=monthMap.get(r.month)||{month:r.month,amount:0,qty:0};m.amount+=r.amount;m.qty+=r.qty;monthMap.set(r.month,m);
 }
 const productProfitMap=new Map();
 for(const r of pRows){if(!r.code)continue;const p=productProfitMap.get(r.code)||{revenue:0,cost:0,gross:0};p.revenue+=r.revenue;p.cost+=r.cost;p.gross+=r.gross||r.revenue-r.cost;productProfitMap.set(r.code,p);}
 for(const product of productMap.values()){const p=productProfitMap.get(product.code);product.cost=p?.cost??null;product.gross=p?.gross??null;product.margin=p&&p.revenue?p.gross/p.revenue*100:null;}
 const topProducts=[...productMap.values()].sort((a,b)=>b.amount-a.amount).slice(0,8);
 const topCustomers=[...customerMap.values()].sort((a,b)=>b.amount-a.amount);
 const channels=[...channelMap.values()].sort((a,b)=>b.amount-a.amount);
 const trend=[...monthMap.values()].sort((a,b)=>a.month.localeCompare(b.month));
 const maxTrend=Math.max(1,...trend.map(x=>x.amount)),maxProduct=Math.max(1,...topProducts.map(x=>x.amount)),maxCustomer=Math.max(1,...topCustomers.map(x=>x.amount)),maxChannel=Math.max(1,...channels.map(x=>x.amount));
 const profitByCustomer=new Map();
 for(const r of pRows){const p=profitByCustomer.get(r.customer)||{revenue:0,cost:0,gross:0};p.revenue+=r.revenue;p.cost+=r.cost;p.gross+=r.gross||r.revenue-r.cost;profitByCustomer.set(r.customer,p);}
 for(const customer of customerMap.values()){const p=profitByCustomer.get(customer.name);customer.profitRevenue=p?.revenue??null;customer.cost=p?.cost??null;customer.gross=p?.gross??null;customer.margin=p&&p.revenue?p.gross/p.revenue*100:null;customer.costCoverage=!!p;}
 const uniqueCustomers=customerMap.size;
 const fmtPct=x=>x===null?'—':x.toFixed(1)+'%';
 const bar=(value,max)=>Math.max(2,Math.min(100,value/max*100));
 return <div className="executive-dashboard">
  <div className="section-head"><div><h2>{tr('2026 年度经营驾驶舱','2026년 경영 대시보드')}</h2><p>{tr('以金蝶销售明细及销售利润表为核心；线上平台报表保持独立，不重复计入公司收入。','Kingdee 판매명세서와 판매이윤표 기준. 온라인 플랫폼 보고서는 별도이며 회사 매출에 중복 합산하지 않습니다.')}</p></div><div className="dashboard-filters"><select value={activeYear} onChange={e=>{setYear(e.target.value);setCutoff('ALL');}}>{years.map(y=><option key={y} value={y}>{y}</option>)}</select><select value={activeMonth} onChange={e=>setCutoff(e.target.value)}><option value="ALL">{tr('全部已导入月份','전체 업로드 월')}</option>{months.map(m=><option key={m} value={m}>{m}</option>)}</select></div></div>
  {error&&<div className="error">{error}</div>}
  {loading?<div className="empty-panel">正在汇总金蝶经营数据…</div>:!sales.length?<div className="empty-panel">尚无可用于经营驾驶舱的金蝶销售明细。请先上传并解析销售明细表。</div>:<>
   <div className="dashboard-period"><span>{activeYear} {tr('年累计至','年 누계 기준')} {activeMonth||tr('最新月份','최신 월')}</span><span>{tr('销售明细','销售明细')} {sales.filter(x=>x.month.startsWith(activeYear)).length.toLocaleString('zh-CN')} {tr('行 · 交易客户','행 · 거래처')} {uniqueCustomers}</span></div>
   <div className="metrics executive-kpis">
    <Metric label={tr('累计销售收入（不含税）','누적 매출(부가세 제외)')} value={'¥'+money(revenue)} hint={tr('金蝶销售明细表 · 公司口径','Kingdee 판매명세 · 회사 기준')}/>
    <Metric label={tr('累计产品销售数量','누적 판매 수량')} value={count(qty)} hint={tr('按销售明细数量汇总','판매명세 수량 합계')}/>
    <Metric label={tr('累计毛利','누적 매출총이익')} value={profitCoverageComplete?'¥'+money(gross):'—'} hint={tr('销售利润表收入减产品成本','판매이윤표 매출-제품원가')}/>
    <Metric label={tr('毛利率','매출총이익률')} value={fmtPct(grossMargin)} hint={tr('毛利 ÷ 销售收入','매출총이익 ÷ 매출')}/>
   </div>
   <div className="metrics executive-kpis secondary-metrics">
    <Metric label={tr('产品成本率','제품 원가율')} value={fmtPct(costRate)} hint={tr('产品成本 ÷ 销售收入','제품원가 ÷ 매출')}/>
    <Metric label={tr('销售费用（科目 5601）','판매비용(계정 5601)')} value={hasSalesExpense?'¥'+money(salesExpense):'—'} hint={tr('仅累计已上传科目余额表月份','科目余额表 업로드 월만 누계')}/>
    <Metric label={tr('管理费用（科目 5602）','관리비용(계정 5602)')} value={hasAdminExpense?'¥'+money(adminExpense):'—'} hint={tr('仅累计已上传科目余额表月份','科目余额表 업로드 월만 누계')}/>
    <Metric label={tr('经营利润','영업이익')} value={operatingProfit===null?'—':'¥'+money(operatingProfit)} hint={operatingProfit===null?tr('费用科目数据尚不完整或部分月份未上传','비용 계정 자료 미완성'):tr('收入 − 产品成本 − 销售费用 − 管理费用','매출-원가-판매비-관리비')}/>
   </div>
   <div className="dashboard-grid">
    <section className="panel"><div className="panel-head"><div><h2>{tr('月度销售趋势','월별 매출 추이')}</h2><p>{tr('不含税销售收入 · 金蝶销售明细','부가세 제외 매출 · Kingdee 판매명세')}</p></div><span className="tag">{trend.length} {tr('个月','개월')}</span></div>{trend.length?<div className="bar-chart">{trend.map(x=><div className="bar-col" key={x.month}><b>¥{money(x.amount)}</b><div className="bar-column-track"><div className="bar-column-fill" style={{height:bar(x.amount,maxTrend)+'%'}}/></div><span>{x.month.slice(5)}</span></div>)}</div>:<div className="empty-panel compact">暂无趋势数据</div>}</section>
    <section className="panel"><div className="panel-head"><div><h2>{tr('销售渠道结构','판매 채널 구성')}</h2><p>{tr('按金蝶客户类别汇总','Kingdee 고객 유형 기준')}</p></div></div>{channels.length?<div className="rank-list">{channels.map(x=><div className="rank-row" key={x.name}><div className="rank-label"><b>{x.name}</b><strong>¥{money(x.amount)}</strong></div><div className="bar-track"><div className="bar-fill" style={{width:bar(x.amount,maxChannel)+'%'}}/></div><small>{fmtPct(revenue?x.amount/revenue*100:null)} · {count(x.qty)} {tr('件','개')}</small></div>)}</div>:<div className="empty-panel compact">暂无渠道数据</div>}</section>
    <section className="panel"><div className="panel-head"><div><h2>{tr('产品销售排名','제품 매출 순위')}</h2><p>{tr('按产品编码汇总销售额、数量及销售利润表中的产品成本与毛利率','제품 코드별 매출·수량 합계. 제품별 원가는 임의 배분하지 않음')}</p></div></div>{topProducts.length?<div className="rank-list">{topProducts.map((x,i)=><div className="rank-row" key={x.code}><div className="rank-label"><b>{i+1}. {x.code} · {x.name}</b><strong>¥{money(x.amount)}</strong></div><div className="bar-track"><div className="bar-fill" style={{width:bar(x.amount,maxProduct)+'%'}}/></div><small>{count(x.qty)} {tr('件','개')} · {fmtPct(revenue?x.amount/revenue*100:null)} {tr('销售占比','매출 비중')} · {tr('产品毛利率','제품 매출총이익률')} {fmtPct(x.margin)}</small></div>)}</div>:<div className="empty-panel compact">暂无产品数据</div>}</section>
    <section className="panel"><div className="panel-head"><div><h2>{tr('客户经营与毛利分析','거래처별 매출 및 마진 분석')}</h2><p>{tr('按客户汇总销售收入、产品成本及毛利；成本缺失时不计算毛利率','거래처별 매출·제품원가·매출총이익 집계. 원가 자료가 없으면 마진율을 계산하지 않습니다.')}</p></div><span className="tag">{uniqueCustomers} {tr('家客户','개 거래처')}</span></div>{topCustomers.length?<div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse',fontSize:'13px',textAlign:'right'}}><thead><tr style={{borderBottom:'1px solid #e5e7eb',color:'#667085'}}><th style={{padding:'10px',textAlign:'left'}}># / {tr('客户','거래처')}</th><th style={{padding:'10px'}}>{tr('销售收入','매출액')}</th><th style={{padding:'10px'}}>{tr('产品成本','제품원가')}</th><th style={{padding:'10px'}}>{tr('毛利','매출총이익')}</th><th style={{padding:'10px'}}>{tr('毛利率','마진율')}</th><th style={{padding:'10px'}}>{tr('销售占比','매출 비중')}</th></tr></thead><tbody>{topCustomers.map((x,i)=><tr key={x.name} style={{borderBottom:'1px solid #f0f1f3'}}><td style={{padding:'11px 10px',textAlign:'left',fontWeight:600}}>{i+1}. {x.name}{String(x.name||'').trim()==='上海萧臣生物科技有限公司'&&<small style={{display:'block',fontWeight:400,color:'#667085',marginTop:3}}>{tr('备注：罐装成本','비고: 충진(罐装) 원가')}</small>}</td><td style={{padding:'11px 10px'}}>¥{money(x.amount)}</td><td style={{padding:'11px 10px'}}>{x.costCoverage?'¥'+money(x.cost):'—'}</td><td style={{padding:'11px 10px'}}>{x.costCoverage?'¥'+money(x.gross):'—'}</td><td style={{padding:'11px 10px',fontWeight:700,color:x.margin===null?'#98a2b3':x.margin<30?'#b42318':'#344054'}}>{fmtPct(x.margin)}</td><td style={{padding:'11px 10px'}}>{fmtPct(revenue?x.amount/revenue*100:null)}</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">暂无客户数据</div>}</section>
   </div>
   <section className="panel"><div className="panel-head"><div><h2>{tr('费用与利润概览','비용 및 이익 요약')}</h2><p>{tr('费用只累计已上传的科目余额表月份；不把平台广告费重复加进销售费用。','비용은 科目余额表가 업로드된 월만 합산. 플랫폼 광고비를 판매비용에 중복 추가하지 않습니다.')}</p></div></div><div className="expense-grid"><div><span>{tr('产品成本','제품 원가')}</span><b>{profitCoverageComplete?'¥'+money(cogs):'—'}</b><small>{fmtPct(costRate)}</small></div><div><span>{tr('销售费用','판매비용')}</span><b>{expRows.some(x=>x.category==='sales_expense_total')?'¥'+money(salesExpense):'—'}</b><small>{fmtPct(expenseCoverageComplete&&revenue?salesExpense/revenue*100:null)}</small></div><div><span>{tr('管理费用','관리비용')}</span><b>{expRows.some(x=>x.category==='admin_expense_total')?'¥'+money(adminExpense):'—'}</b><small>{fmtPct(expenseCoverageComplete&&revenue?adminExpense/revenue*100:null)}</small></div><div><span>{tr('财务费用','금융비용')}</span><b>{hasFinanceCost?'¥'+money(financeCost):'—'}</b><small>{fmtPct(expenseCoverageComplete&&revenue?financeCost/revenue*100:null)}</small></div></div></section>

  </>}
 </div>;
}

function ManagementDashboard({supabase,session,membership,page}) {
 const [months,setMonths]=useState([]),[platformRows,setPlatformRows]=useState([]),[products,setProducts]=useState([]),[notes,setNotes]=useState([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [category,setCategory]=useState('operations'),[title,setTitle]=useState(''),[content,setContent]=useState('');
 const canEdit=['admin','editor'].includes(membership?.role);
 async function load(){
  setError('');
  const {data:monthData,error:monthError}=await supabase.from('v_sales_period_total').select('period_start,period_end,sales_qty,gross_amount,refund_amount,net_amount,gift_qty,platform_count,covered_platform_days').eq('period_type','monthly').order('period_start',{ascending:false}).limit(24);
  if(monthError){setError(monthError.message);return;}
  setMonths(monthData||[]);
  const current=monthData?.[0];
  if(current){
   const [{data:lines,error:lineError},{data:noteData,error:noteError}]=await Promise.all([
    supabase.from('v_sales_monthly_platform').select('platform,sales_qty,gross_amount,refund_amount,net_amount,gift_qty,other_adjustments').eq('period_start',current.period_start),
    supabase.from('management_notes').select('id,note_date,category,title,content,status').neq('status','archived').order('note_date',{ascending:false}).limit(40)
   ]);
   if(lineError||noteError){setError(lineError?.message||noteError?.message);return;}
   setPlatformRows((lines||[]).map(x=>({platform:x.platform,amount:Number(x.gross_amount||0),refunds:Number(x.refund_amount||0),adjusted:Number(x.net_amount||0),qty:Number(x.sales_qty||0),gifts:Number(x.gift_qty||0)})).sort((a,b)=>b.adjusted-a.adjusted));
   const {data:productRows,error:productError}=await supabase.from('v_sales_monthly_product').select('product_code,product_name,spec,quantity,gross_amount,refund_amount,gift_qty').eq('month_start',current.period_start).limit(5000);
   if(productError){setError(productError.message);return;}
   const byProduct={};
   for(const x of productRows||[]){const k=String(x.product_code||'').toUpperCase();if(!byProduct[k])byProduct[k]={code:k,name:x.product_name||'',spec:x.spec||'',qty:0,gifts:0,amount:0};byProduct[k].qty+=Number(x.quantity||0);byProduct[k].gifts+=Number(x.gift_qty||0);byProduct[k].amount+=Number(x.gross_amount||0)-Number(x.refund_amount||0);}
   setProducts(Object.values(byProduct).sort((a,b)=>b.amount-a.amount).slice(0,40));
   setNotes(noteData||[]);
  } else {setPlatformRows([]);setProducts([]);}
  if(!current){
   const {data:noteData,error:noteError}=await supabase.from('management_notes').select('id,note_date,category,title,content,status').neq('status','archived').order('note_date',{ascending:false}).limit(40);
   if(noteError)setError(noteError.message);else setNotes(noteData||[]);
  }
 }
 useEffect(()=>{load();},[]);
 async function addNote(e){
  e.preventDefault();if(!canEdit||!title.trim())return;setBusy(true);
  const noteDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai'}).format(new Date());
  const {error}=await supabase.from('management_notes').insert({note_date:noteDate,category,title:title.trim(),content:content.trim(),status:'open',created_by:session.user.id});
  if(error)setError(error.message);else{setTitle('');setContent('');await load();}
  setBusy(false);
 }
 async function setDone(id){const {error}=await supabase.from('management_notes').update({status:'done',updated_at:new Date().toISOString()}).eq('id',id);if(error)setError(error.message);else await load();}
 const current=months[0],previous=months[1];
 const net=Number(current?.net_amount||0),prevNet=Number(previous?.net_amount||0),mom=prevNet?(net-prevNet)/prevNet*100:null;
 const year=current?.period_start?.slice(0,4);
 const ytd=months.filter(x=>x.period_start?.slice(0,4)===year).reduce((n,x)=>n+Number(x.net_amount||0),0);
 const max=Math.max(1,...months.map(x=>Number(x.net_amount||0)));
 const filteredNotes=page==='finance'?notes.filter(n=>n.category==='finance'):page==='people'?notes.filter(n=>n.category==='hr'||n.category==='operations'):notes;
 const headings={overview:'经营总览',platform:'销售经营分析',finance:'财务事项',people:'组织与重点事项'};
 return <div className="management-dashboard">
  <div className="section-head"><div><h2>{headings[page]}</h2><p>{page==='overview'?'销售及利润数据由金蝶月度明细统一提供':(current?current.period_start+' 至 '+current.period_end:'尚无销售数据')}</p></div><span className="tag">{months.length} 个月度期间</span></div>
  {error&&<div className="error">{error}</div>}
  {page==='overview'&&<section className="panel"><div className="panel-head"><div><h2>金蝶经营数据总览</h2><p>公司月度、年度销售收入以金蝶上传的《商品销售明细表》为唯一销售汇总来源；线上平台数据不在此重复累计。</p></div><span className="tag">等待金蝶数据接入</span></div><div className="finance-source-grid"><div><b>销售收入 / 销售数量</b><span>读取金蝶《商品销售明细表》</span><small>待建立导入与校验</small></div><div><b>销售成本 / 销售毛利</b><span>读取金蝶《销售利润表》</span><small>待建立导入与校验</small></div><div><b>库存余额</b><span>读取金蝶《商品库存余额表》</span><small>待建立导入与校验</small></div></div><div className="upload-note" style={{marginTop:16}}><b>统计原则</b><span>金蝶销售明细已包含手动映射后的线上平台销售。月度及年度经营报表直接使用金蝶全量数据，不再额外叠加四个平台原始数据。</span></div></section>}
  {page==='platform'&&<section className="panel"><div className="panel-head"><div><h2>平台销售表现</h2><p>最新月 · 原始数据映射后商品销售、退款、净额及赠品</p></div></div>{platformRows.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>平台</th><th>商品销售额</th><th>退款金额</th><th>销售净额</th><th>销量</th><th>赠品</th></tr></thead><tbody>{platformRows.map(x=><tr key={x.platform}><td>{platformNames[x.platform]||x.platform}</td><td>¥{money(x.amount)}</td><td>¥{money(x.refunds)}</td><td className="strong-cell">¥{money(x.adjusted)}</td><td>{count(x.qty)}</td><td>{count(x.gifts)}</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">当前没有平台明细</div>}</section>}
  {page==='platform'&&<section className="panel"><div className="panel-head"><div><h2>产品销售排名</h2><p>按最新月份销售净额排序；赠品单独统计</p></div></div>{products.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>产品编码</th><th>产品名称</th><th>规格</th><th>销量</th><th>赠品</th><th>销售净额</th></tr></thead><tbody>{products.map(x=><tr key={x.code}><td>{x.code}</td><td>{x.name||'—'}</td><td>{x.spec||'—'}</td><td>{count(x.qty)}</td><td>{count(x.gifts)}</td><td className="strong-cell">¥{money(x.amount)}</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">暂无产品明细</div>}</section>}
  <section className="panel"><div className="panel-head"><div><h2>重点工作与待决事项</h2><p>记录工作进展、下一步、责任及需决策内容</p></div><span className="tag">{notes.filter(n=>n.status!=='done').length} 项待办</span></div>
   {filteredNotes.length?<div className="note-list">{filteredNotes.slice(0,12).map(n=><div className="note-item" key={n.id}><div><span className="note-meta">{n.note_date} · {n.category} · {n.status}</span><b>{n.title}</b>{n.content&&<p>{n.content}</p>}</div>{n.status!=='done'&&canEdit&&<button className="secondary" onClick={()=>setDone(n.id)}>完成</button>}</div>)}</div>:<div className="empty-panel compact">暂无管理事项记录</div>}
  </section>
  {canEdit&&<section className="panel"><div className="panel-head"><div><h2>新增管理事项</h2><p>销售、财务、人事、运营及产品事项统一登记</p></div></div><form className="note-form" onSubmit={addNote}><select value={category} onChange={e=>setCategory(e.target.value)}><option value="sales">销售</option><option value="finance">财务</option><option value="hr">人事</option><option value="operations">运营</option><option value="product">产品</option><option value="marketing">市场</option></select><input value={title} onChange={e=>setTitle(e.target.value)} placeholder="事项标题" required/><textarea value={content} onChange={e=>setContent(e.target.value)} placeholder="进展、下一步、负责人或决策要求"/><button disabled={busy}>{busy?'保存中…':'保存事项'}</button></form></section>}
 </div>;
}

function WeeklyReport({supabase}) {
 const [rows,setRows]=useState([]),[error,setError]=useState('');
 useEffect(()=>{
  supabase.from('v_sales_weekly_platform').select('period_start,period_end,platform,sales_qty,gross_amount,refund_amount,net_amount,gift_qty,covered_platform_days').order('period_start',{ascending:false}).limit(180).then(({data,error})=>{if(error){setError(error.message);return;}setRows(data||[]);});
 },[]);
 const groups={};
 for(const x of rows){
  const k=x.period_start;
  if(!groups[k])groups[k]={start:x.period_start,end:x.period_end,gross:0,refunds:0,net:0,qty:0,gifts:0,platforms:0,coverage:{}};
  const g=groups[k];g.gross+=Number(x.gross_amount||0);g.refunds+=Number(x.refund_amount||0);g.net+=Number(x.net_amount||0);g.qty+=Number(x.sales_qty||0);g.gifts+=Number(x.gift_qty||0);g.platforms++;g.coverage[x.platform]=Number(x.covered_platform_days||0);
 }
 const weeks=Object.values(groups).sort((a,b)=>b.start.localeCompare(a.start));
 return <section className="panel"><div className="panel-head"><div><h2>周度销售分析</h2><p>以四个平台唯一的自然日快照合并；同一日期即使出现在多个旧批次，也只累计一次</p></div><span className="tag">{weeks.length} 周</span></div>{error&&<div className="error">{error}</div>}
 {weeks.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>周期间</th><th>商品销售额</th><th>退款</th><th>销售净额</th><th>销量</th><th>赠品</th><th>平台覆盖</th></tr></thead><tbody>{weeks.map(w=><tr key={w.start}><td>{w.start} 至 {w.end}</td><td>¥{money(w.gross)}</td><td>¥{money(w.refunds)}</td><td className="strong-cell">¥{money(w.net)}</td><td>{count(w.qty)}</td><td>{count(w.gifts)}</td><td>{w.platforms}/4 · {Object.values(w.coverage).reduce((a,b)=>Math.max(a,b),0)}/7日</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">暂无周度数据</div>}
 </section>;
}

function AnnualReport({supabase}) {
 const [rows,setRows]=useState([]),[annual,setAnnual]=useState([]),[error,setError]=useState('');
 useEffect(()=>{
  Promise.all([
   supabase.from('v_sales_period_total').select('period_start,period_end,sales_qty,gross_amount,refund_amount,net_amount,gift_qty,platform_count').eq('period_type','monthly').order('period_start',{ascending:false}).limit(60),
   supabase.from('v_sales_period_total').select('period_start,period_end,sales_qty,gross_amount,refund_amount,net_amount,gift_qty,platform_count').eq('period_type','annual').order('period_start',{ascending:false})
  ]).then(([m,a])=>{if(m.error||a.error)setError(m.error?.message||a.error?.message);else{setRows(m.data||[]);setAnnual(a.data||[]);}});
 },[]);
 return <section className="panel"><div className="panel-head"><div><h2>年度经营分析</h2><p>月度与年度指标均由四个平台原始日快照合并计算；无日快照月份使用原有确认月报</p></div><span className="tag">{rows.length} 个月度期间</span></div>{error&&<div className="error">{error}</div>}
 {annual.length?<div className="metrics">{annual.map(y=><Metric key={y.period_start} label={y.period_start.slice(0,4)+' 年销售净额'} value={'¥'+money(y.net_amount)} hint={'销量 '+count(y.sales_qty)+' · 赠品 '+count(y.gift_qty)}/>)}</div>:<div className="empty-panel compact">暂无年度数据</div>}
 {rows.length?<div className="table-wrap" style={{marginTop:18}}><table className="sales-table"><thead><tr><th>月份</th><th>商品销售额</th><th>退款金额</th><th>销售净额</th><th>销量</th><th>赠品</th><th>平台覆盖</th></tr></thead><tbody>{[...rows].reverse().map(r=><tr key={r.period_start}><td>{r.period_start?.slice(0,7)}</td><td>¥{money(r.gross_amount)}</td><td>¥{money(r.refund_amount)}</td><td className="strong-cell">¥{money(r.net_amount)}</td><td>{count(r.sales_qty)}</td><td>{count(r.gift_qty)}</td><td>{r.platform_count}/4</td></tr>)}</tbody></table></div>:null}
 </section>;
}

function ManagementExtra({page}) {
 return <div>
 {page==='finance'&&<><section className="panel"><div className="panel-head"><div><h2>财务与利润管理</h2><p>金额统一采用不含税口径；未导入的数据不显示推算值</p></div><span className="tag">资料待导入</span></div><div className="metrics"><Metric label="产品成本率" value="—" hint="等待库存余额表"/><Metric label="营销费用率" value="—" hint="等待营销费用明细"/><Metric label="人工费用率" value="—" hint="等待工资及社保数据"/><Metric label="经营利润率" value="—" hint="等待完整利润表"/></div></section><section className="panel"><div className="panel-head"><div><h2>月度财务数据来源</h2><p>资料齐全后自动形成月报、季度及年度趋势</p></div></div><div className="finance-source-grid"><div><b>销售收入</b><span>平台已确认销售净额</span><small>已接入</small></div><div><b>产品成本</b><span>库存余额表、出库成本</span><small>待上传</small></div><div><b>营销费用</b><span>平台推广、达人、活动费用</span><small>待上传</small></div><div><b>人工与社保</b><span>工资、社保及福利</span><small>待上传</small></div><div><b>其他费用</b><span>物流、租金、办公及服务费</span><small>待上传</small></div><div><b>库存周转</b><span>期初、入库、出库、期末</span><small>待上传</small></div></div></section><section className="panel"><div className="panel-head"><div><h2>利润指标计算口径</h2></div></div><div className="rules"><div><b>产品成本率</b><span>产品销售成本 ÷ 不含税销售收入</span></div><div><b>营销费用率</b><span>营销推广费用 ÷ 不含税销售收入</span></div><div><b>人工费用率</b><span>工资、社保及福利 ÷ 不含税销售收入</span></div><div><b>经营利润率</b><span>经营利润 ÷ 不含税销售收入；物流等费用完整计入</span></div></div></section></>}
 {page==='people'&&<><section className="panel"><div className="panel-head"><div><h2>组织与人事管理</h2><p>当前尚未导入人员、薪酬及绩效数据</p></div><span className="tag">资料待建立</span></div><div className="finance-source-grid"><div><b>人员编制</b><span>部门、岗位、在岗人数</span><small>待建立</small></div><div><b>人工成本</b><span>工资、奖金、社保及福利</span><small>待建立</small></div><div><b>招聘与离职</b><span>岗位需求、到岗及离职情况</span><small>待建立</small></div><div><b>绩效与目标</b><span>部门目标、负责人及完成率</span><small>待建立</small></div></div></section><section className="panel"><div className="panel-head"><div><h2>重点工作管理</h2><p>后续统一记录负责人、截止时间、进度及决策要求</p></div></div><div className="empty-panel compact">管理事项录入区待连接；不会虚构工作进度。</div></section></>}
 </div>;
}

function MappingManager({supabase,membership}) {
  const [rows,setRows]=useState([]),[platform,setPlatform]=useState('all'),[search,setSearch]=useState('');
  const [editing,setEditing]=useState(''),[draft,setDraft]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState('');
  const [newPlatform,setNewPlatform]=useState('tmall'),[newExternal,setNewExternal]=useState(''),[newCode,setNewCode]=useState('');
  const [newKind,setNewKind]=useState('sales'),[newFactor,setNewFactor]=useState('1'),[newShare,setNewShare]=useState('1');
  const [mappingFile,setMappingFile]=useState(null),[importPreview,setImportPreview]=useState(null),[importBusy,setImportBusy]=useState(false);
  const canEdit=['admin','editor'].includes(membership?.role);
  const platformMeta={
    tmall:{sheet:'天猫对应编码',key:'sku',prefix:'sku:',fallback:'itemId'},
    xhs:{sheet:'小红书对应编码',key:'规格ID',prefix:'specId:'},
    douyin:{sheet:'抖音对应编码',key:'商品ID',prefix:'productId:'},
    jd:{sheet:'京东对应编码',key:'商品编码',prefix:'itemNo:'}
  };
  async function load(){
    const {data,error}=await supabase.from('platform_mappings').select('platform,external_key,mapping_json,updated_at').order('platform').order('external_key').limit(5000);
    if(error)setError(error.message);else{setRows(data||[]);setError('');}
  }
  useEffect(()=>{load();},[]);
  const visible=rows.filter(r=>(platform==='all'||r.platform===platform)&&((r.external_key+' '+JSON.stringify(r.mapping_json||[])).toLowerCase().includes(search.toLowerCase())));
  function makeExternalKey(p,value){
    const v=String(value||'').trim();
    if(!v)return '';
    if(/^(sku|itemId|itemNo|productId|specId):/i.test(v))return v;
    return (p==='tmall'?(v.toLowerCase().startsWith('set-')?'sku:':'sku:'):platformMeta[p].prefix)+v;
  }
  function parseMappingWorkbook(file){
    return file.arrayBuffer().then(buffer=>{
      const wb=XLSX.read(buffer,{type:'array',cellDates:true});
      const sheetMap=[
        {platform:'tmall',name:'天猫对应编码',keyHeaders:['SKU','商品ID'],codeHeaders:['稀拉克儿编码'],qtyHeaders:['数量'],shareHeaders:['比例']},
        {platform:'xhs',name:'小红书对应编码',keyHeaders:['规格ID','规格id'],codeHeaders:['稀拉克儿编码'],qtyHeaders:['数量'],shareHeaders:['比例']},
        {platform:'douyin',name:'抖音对应编码',keyHeaders:['商品ID'],codeHeaders:['稀拉克儿编码'],qtyHeaders:['数量'],shareHeaders:['比例']},
        {platform:'jd',name:'京东对应编码',keyHeaders:['商品编码'],codeHeaders:['稀拉克儿编码'],qtyHeaders:['数量'],shareHeaders:['百分比','比例']}
      ];
      const grouped=new Map(),issues=[];
      const clean=v=>String(v??'').trim();
      const headerIndex=(matrix,headers)=>matrix.findIndex(row=>headers.some(h=>row.some(c=>clean(c).replace(/\s/g,'').toLowerCase()===h.replace(/\s/g,'').toLowerCase())));
      for(const cfg of sheetMap){
        const sheetName=wb.SheetNames.find(n=>n===cfg.name);
        if(!sheetName){issues.push(cfg.name+' 工作表不存在');continue;}
        const matrix=XLSX.utils.sheet_to_json(wb.Sheets[sheetName],{header:1,raw:true,defval:''});
        const hi=headerIndex(matrix,[...cfg.keyHeaders,...cfg.codeHeaders]);
        if(hi<0){issues.push(cfg.name+' 未找到表头');continue;}
        const headers=(matrix[hi]||[]).map(clean);
        const findCol=names=>headers.findIndex(h=>names.some(n=>h.replace(/\s/g,'').toLowerCase()===n.replace(/\s/g,'').toLowerCase()));
        const keyCols=cfg.keyHeaders.map(h=>findCol([h])).filter(i=>i>=0);
        const codeCol=findCol(cfg.codeHeaders),qtyCol=findCol(cfg.qtyHeaders),shareCol=findCol(cfg.shareHeaders);
        if(codeCol<0){issues.push(cfg.name+' 缺少稀拉克儿编码列');continue;}
        let currentKey='';
        for(let ri=hi+1;ri<matrix.length;ri++){
          const row=matrix[ri]||[];
          const vals=keyCols.map(i=>clean(row[i])).filter(Boolean);
          if(vals.length){
            const raw=vals[0];
            const isTmallSku=cfg.platform==='tmall'&&keyCols.length>1&&keyCols[0]>=0&&clean(row[keyCols[0]]);
            const useSku=cfg.platform==='tmall'&&Boolean(isTmallSku);
            const key=(useSku?'sku:':cfg.platform==='tmall'?'itemId:':platformMeta[cfg.platform].prefix)+raw;
            currentKey=key;
          }
          const code=clean(row[codeCol]).toUpperCase();
          if(!code)continue;
          if(!currentKey){issues.push(cfg.name+' 第 '+(ri+1)+' 行没有可关联的平台编码');continue;}
          const factorRaw=qtyCol>=0?clean(row[qtyCol]):'1';
          const shareRaw=shareCol>=0?clean(row[shareCol]):'1';
          const factor=Number(factorRaw||1),share=Number(shareRaw||0);
          if(!Number.isFinite(factor)||factor<0||!Number.isFinite(share)||share<0){issues.push(cfg.name+' 第 '+(ri+1)+' 行数量/比例无效');continue;}
          const kind=share>0?'sales':'gift';
          const item={code,kind,factor,share:kind==='sales'?share:0,lookup:currentKey.split(':')[0],platform:cfg.platform,externalCode:currentKey.slice(currentKey.indexOf(':')+1)};
          if(!grouped.has(cfg.platform+'|'+currentKey))grouped.set(cfg.platform+'|'+currentKey,{platform:cfg.platform,external_key:currentKey,mapping_json:[]});
          grouped.get(cfg.platform+'|'+currentKey).mapping_json.push(item);
        }
      }
      return {rows:[...grouped.values()],issues,sheetCount:sheetMap.length};
    });
  }
  async function previewMappingFile(file){
    setError('');setMessage('');setImportPreview(null);
    if(!file)return;
    try{
      const parsed=await parseMappingWorkbook(file);
      if(!parsed.rows.length)throw new Error('没有识别到任何有效映射。请确认四个平台工作表和列名。');
      const existing=new Set(rows.map(r=>r.platform+'|'+r.external_key));
      const fresh=parsed.rows.filter(r=>!existing.has(r.platform+'|'+r.external_key));
      const duplicates=parsed.rows.length-fresh.length;
      setImportPreview({...parsed,newRows:fresh,duplicateCount:duplicates,fileName:file.name});
    }catch(ex){setError('映射文件读取失败：'+(ex.message||String(ex)));}
  }
  async function importMappingFile(){
    if(!importPreview||!canEdit||importBusy)return;
    setImportBusy(true);setError('');setMessage('');
    try{
      const records=importPreview.newRows;
      for(let i=0;i<records.length;i+=200){
        const {error}=await supabase.from('platform_mappings').upsert(records.slice(i,i+200),{onConflict:'platform,external_key',ignoreDuplicates:true});
        if(error)throw error;
      }
      setMessage('映射文件导入完成：新增 '+records.length+' 个外部编码键，已存在并跳过 '+importPreview.duplicateCount+' 个；未覆盖现有规则。'+(importPreview.issues.length?' 另有 '+importPreview.issues.length+' 条工作表/行问题，请检查预览。':''));
      setImportPreview(null);setMappingFile(null);await load();
    }catch(ex){setError('导入失败：'+(ex.message||String(ex)));}
    finally{setImportBusy(false);}
  }
  async function addManual(e){
    e.preventDefault();setError('');setMessage('');
    const externalKey=makeExternalKey(newPlatform,newExternal),code=newCode.trim().toUpperCase(),factor=Number(newFactor),share=Number(newShare);
    if(!externalKey||!code){setError('请填写平台外部编码和 Ciracle 产品编码。');return;}
    if(!Number.isFinite(factor)||factor<0||!Number.isFinite(share)||share<0){setError('数量系数和分配比例必须是大于或等于 0 的数字。');return;}
    const exists=rows.some(r=>r.platform===newPlatform&&r.external_key===externalKey);
    if(exists){setError('该平台编码已存在。请在下方找到对应记录并编辑，避免覆盖现有映射。');return;}
    const item={code,kind:newKind,factor,share:newKind==='sales'?share:0,lookup:externalKey.split(':')[0],platform:newPlatform,externalCode:externalKey.slice(externalKey.indexOf(':')+1)};
    const {error}=await supabase.from('platform_mappings').insert({platform:newPlatform,external_key:externalKey,mapping_json:[item],updated_at:new Date().toISOString()});
    if(error)setError(error.message);else{setMessage('新编码映射已添加；下次预览时生效。');setNewExternal('');setNewCode('');setNewFactor('1');setNewShare('1');await load();}
  }
  async function save(row){
    let value;try{value=JSON.parse(draft);}catch{setError('JSON 格式错误');return;}
    if(!Array.isArray(value)){setError('映射规则必须是数组');return;}
    for(const x of value){if(!x.code||!['sales','gift','exclude'].includes(x.kind)||!Number.isFinite(Number(x.factor))){setError('每条规则需有 code、kind 和数字 factor');return;}}
    const {error}=await supabase.from('platform_mappings').update({mapping_json:value,updated_at:new Date().toISOString()}).eq('platform',row.platform).eq('external_key',row.external_key);
    if(error)setError(error.message);else{setMessage('映射规则已保存；下一次预览将使用新规则。');setEditing('');await load();}
  }
  return <section className="panel">
    <div className="panel-head"><div><h2>产品编码映射</h2><p>管理四个平台外部商品编码与 Ciracle 内部产品编码的对应关系。</p></div><span className="tag">{rows.length} 条规则</span></div>
    <div className="metrics mapping-stats">{['tmall','jd','douyin','xhs'].map(p=><Metric key={p} label={platformNames[p]} value={count(rows.filter(r=>r.platform===p).length)} hint="已登记外部编码键"/>)}</div>
    {canEdit&&<div className="panel mapping-maintenance">
      <div className="panel-head"><div><h3>手动新增编码</h3><p>适用于新增商品、SKU、规格ID或京东商品编号；已存在的编码不会被覆盖。</p></div></div>
      <form className="upload-form" onSubmit={addManual}>
        <div className="upload-grid">
          <label>平台<select value={newPlatform} onChange={e=>setNewPlatform(e.target.value)}><option value="tmall">天猫</option><option value="jd">京东</option><option value="douyin">抖音</option><option value="xhs">小红书</option></select></label>
          <label>平台商品编码<input value={newExternal} onChange={e=>setNewExternal(e.target.value)} placeholder={newPlatform==='tmall'?'SKU 或商品ID':newPlatform==='jd'?'商品编码':newPlatform==='xhs'?'规格ID':'商品ID'} /></label>
          <label>Ciracle 产品编码<input value={newCode} onChange={e=>setNewCode(e.target.value)} placeholder="例如 C-105 / F-31"/></label>
          <label>映射类型<select value={newKind} onChange={e=>setNewKind(e.target.value)}><option value="sales">销售商品</option><option value="gift">赠品</option><option value="exclude">非商品排除</option></select></label>
          <label>数量系数<input type="number" min="0" step="0.01" value={newFactor} onChange={e=>setNewFactor(e.target.value)}/></label>
          <label>销售分配比例<input type="number" min="0" step="0.000001" value={newShare} onChange={e=>setNewShare(e.target.value)} disabled={newKind!=='sales'}/></label>
        </div>
        <button type="submit">新增编码映射</button>
      </form>
      <div className="divider-line"></div>
      <div className="panel-head"><div><h3>Excel 批量新增</h3><p>上传包含四个平台工作表的商品编码对应表。只新增数据库中不存在的外部编码，不覆盖已有映射。</p></div></div>
      <div className="upload-form">
        <label className="file-pick">选择映射 Excel 文件<input type="file" accept=".xlsx,.xls" onChange={e=>{const file=e.target.files?.[0]||null;setMappingFile(file);previewMappingFile(file);}}/><small>{mappingFile?mappingFile.name:'支持四个平台对应编码工作表：天猫对应编码、小红书对应编码、抖音对应编码、京东对应编码'}</small></label>
        {importPreview&&<div className="upload-note"><b>导入预览</b><span>识别到 {importPreview.rows.length} 个外部编码键；可新增 {importPreview.newRows.length} 个；已存在并跳过 {importPreview.duplicateCount} 个。{importPreview.issues.length>0?'问题：'+importPreview.issues.slice(0,8).join('；'):''}</span><button type="button" onClick={importMappingFile} disabled={importBusy||!importPreview.newRows.length}>{importBusy?'正在导入…':'确认新增映射'}</button></div>}
      </div>
    </div>}
    <div className="mapping-toolbar"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="搜索外部商品编码或内部产品代码"/><select value={platform} onChange={e=>setPlatform(e.target.value)}><option value="all">全部平台</option><option value="tmall">天猫</option><option value="jd">京东</option><option value="douyin">抖音</option><option value="xhs">小红书</option></select><button className="secondary" onClick={load}>刷新</button></div>
    {message&&<div className="success">{message}</div>}{error&&<div className="error">{error}</div>}
    {visible.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>平台</th><th>外部编码键</th><th>映射规则</th><th>操作</th></tr></thead><tbody>{visible.map(r=>{const k=r.platform+'|'+r.external_key;const parts=Array.isArray(r.mapping_json)?r.mapping_json:[];return <tr key={k}><td>{platformNames[r.platform]||r.platform}</td><td><code>{r.external_key}</code></td><td>{editing===k?<textarea className="mapping-editor" value={draft} onChange={e=>setDraft(e.target.value)}/>:<div className="mapping-parts">{parts.map((x,i)=><span key={i} className={x.kind==='gift'?'gift-chip':x.kind==='exclude'?'exclude-chip':'sales-chip'}>{x.kind==='gift'?'赠品':x.kind==='exclude'?'排除':'销售'} · {String(x.code||'').toUpperCase()} × {x.factor??1}{x.kind==='sales'?' · 分配 '+(Number(x.share||0)*100).toFixed(2)+'%':''}</span>)}</div>}</td><td>{editing===k?<><button onClick={()=>save(r)}>保存</button><button className="secondary" onClick={()=>setEditing('')}>取消</button></>:<button className="secondary" disabled={!canEdit} onClick={()=>{setEditing(k);setDraft(JSON.stringify(parts,null,2));}}>编辑</button>}</td></tr>})}</tbody></table></div>:<div className="empty-panel compact">没有符合条件的映射规则</div>}
    <div className="upload-note"><b>规则口径</b><span>销售按 code、factor、share 分配；赠品单独计数；exclude 排除。产品代码忽略英文大小写。新增或修改只影响后续预览和新批次，不会自动改写已确认月报。</span></div>
    {!canEdit&&<small>当前账户无法修改映射。</small>}
  </section>;
}

function TranslationTerms({supabase,session,membership}) {
  const [rows,setRows]=useState([]);
  const [sourceText,setSourceText]=useState('');
  const [targetText,setTargetText]=useState('');
  const [category,setCategory]=useState('product');
  const [note,setNote]=useState('');
  const [filter,setFilter]=useState('pending');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const canEdit=['admin','editor'].includes(membership?.role);
  async function load(){
    const q=supabase.from('translation_terms').select('id,source_text,target_text,category,status,context_note,created_at').order('created_at',{ascending:false}).limit(300);
    const {data,error}=filter==='all'?await q:await q.eq('status',filter);
    if(error)setError(error.message);else {setRows(data||[]);setError('');}
  }
  useEffect(()=>{load();},[filter]);
  async function add(e){
    e.preventDefault();setBusy(true);setError('');setMessage('');
    const {error}=await supabase.from('translation_terms').insert({
      source_text:sourceText.trim(),target_text:targetText.trim()||null,
      category,context_note:note.trim()||null,created_by:session.user.id,status:targetText.trim()?'pending':'pending'
    });
    if(error)setError(error.code==='23505'?'该原文已有待审核记录，请在列表中处理。':error.message);
    else {setSourceText('');setTargetText('');setNote('');setMessage('已加入术语审核列表。原文保持不变，未经批准不会作为正式翻译。');await load();}
    setBusy(false);
  }
  async function review(id,status){
    if(!canEdit)return;
    const row=rows.find(x=>x.id===id);
    const patch={status,reviewed_by:session.user.id,reviewed_at:new Date().toISOString()};
    if(status==='approved'&&!row?.target_text){setError('请先填写正式译文，再批准。');return;}
    const {error}=await supabase.from('translation_terms').update(patch).eq('id',id);
    if(error)setError(error.message);else {setMessage(status==='approved'?'已批准并保存到官方术语库。':'已标记为暂不采用。');await load();}
  }
  async function editTranslation(id,value){
    const {error}=await supabase.from('translation_terms').update({target_text:value}).eq('id',id);
    if(error)setError(error.message);else await load();
  }
  const categoryName={product:'产品名称',person:'人名',brand:'品牌及公司',platform:'平台术语',business:'经营及财务',other:'其他'};
  return <section className="panel">
    <div className="panel-head"><div><h2>翻译术语管理</h2><p>原始中文不修改；未经确认的译名不进入正式报表。</p></div><span className="tag">官方术语库</span></div>
    <form className="term-form" onSubmit={add}>
      <div className="term-grid">
        <label>中文原文<input value={sourceText} onChange={e=>setSourceText(e.target.value)} required placeholder="输入产品名、人名或业务术语"/></label>
        <label>韩文译名<input value={targetText} onChange={e=>setTargetText(e.target.value)} placeholder="可先留空，待代表确认"/></label>
        <label>分类<select value={category} onChange={e=>setCategory(e.target.value)}>{Object.entries(categoryName).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
      </div>
      <label className="term-note">出现位置或备注<textarea value={note} onChange={e=>setNote(e.target.value)} placeholder="例如：天猫商品标题、员工姓名、月报指标"/></label>
      <button disabled={busy||!canEdit}>{busy?'正在保存…':'加入待确认列表'}</button>
      {!canEdit&&<small>当前账户无法新增或审核术语。</small>}
    </form>
    {message&&<div className="success">{message}</div>}{error&&<div className="error">{error}</div>}
    <div className="term-toolbar"><h3>术语审核清单</h3><select value={filter} onChange={e=>setFilter(e.target.value)}><option value="pending">待确认</option><option value="approved">已批准</option><option value="rejected">暂不采用</option><option value="all">全部</option></select></div>
    {rows.length?<div className="table-wrap"><table className="sales-table term-table"><thead><tr><th>中文原文</th><th>韩文官方译名</th><th>分类</th><th>状态</th><th>审核操作</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td><b>{r.source_text}</b>{r.context_note&&<small className="term-context">{r.context_note}</small>}</td><td><input className="term-translation" defaultValue={r.target_text||''} placeholder="待确认译名" disabled={!canEdit||r.status!=='pending'} onBlur={e=>{if(e.target.value!==(r.target_text||''))editTranslation(r.id,e.target.value);}}/></td><td>{categoryName[r.category]||r.category}</td><td>{({pending:'待确认',approved:'已批准',rejected:'暂不采用'})[r.status]||r.status}</td><td>{r.status==='pending'&&canEdit?<div className="term-actions"><button type="button" onClick={()=>review(r.id,'approved')}>批准</button><button type="button" className="secondary" onClick={()=>review(r.id,'rejected')}>暂不采用</button></div>: '—'}</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">当前筛选条件下没有术语记录 /</div>}
    <div className="upload-note term-rule"><b>处理原则</b><span>产品名、人名、品牌名等没有官方译名的内容统一收集。审批前保留原文，不自动翻译；批准后进入官方术语库，供韩文与中文经营报告共用。</span></div>
  </section>;
}

function UploadRows({rows}) {
  return rows.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>文件名</th><th>平台</th><th>统计期间</th><th>日期校验</th><th>状态</th><th>上传时间</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{r.file_name}</td><td>{{tmall:'天猫',jd:'京东',douyin:'抖音',xhs:'小红书'}[r.source_platform]||r.source_platform}</td><td>{r.reporting_period_start||'-'} 至 {r.reporting_period_end||'-'}</td><td>{(r.validation_report||r.metadata)?.date_column ? ((r.validation_report||r.metadata).date_column+' · 有效 '+((r.validation_report||r.metadata).date_valid_count??0)+' / 异常 '+((r.validation_report||r.metadata).date_exception_count??0)) : '未记录'}</td><td>{r.status}</td><td>{new Date(r.uploaded_at).toLocaleString('zh-CN')}</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">暂无上传记录</div>;
}
function UploadHistory({supabase}) {
 const [rows,setRows]=useState([]); const [error,setError]=useState('');
 useEffect(()=>{supabase.from('import_batches').select('id,batch_name,source_platform,period_start,period_end,status,row_count,accepted_count,rejected_count,created_at,validation_report').order('created_at',{ascending:false}).limit(30).then(({data,error})=>{if(error)setError(error.message);else setRows(data||[]);});},[]);
 return <section className="panel"><div className="panel-head"><div><h2>导入版本记录</h2><p>所有原始导入批次均保留，不覆盖历史记录</p></div></div>{error?<div className="error">{error}</div>:<UploadRows rows={rows.map(r=>({...r,file_name:r.batch_name,source_platform:r.source_platform,reporting_period_start:r.period_start,reporting_period_end:r.period_end,uploaded_at:r.created_at}))}/>}</section>;
}



function AdRoiCalculator({lang,kingdeeProducts,kingdeeMonths}) {
 const ko=lang==='ko';
 const tr=(zh,kr)=>ko?kr:zh;
 const [platform,setPlatform]=useState('tmall');
 const [selectedMonth,setSelectedMonth]=useState('');
 const [monthlyInputs,setMonthlyInputs]=useState(()=>{
  try{return JSON.parse(window.localStorage.getItem('ciracle-monthly-ad-management-v1')||'{}');}catch{return {};}
 });
 const [planning,setPlanning]=useState(()=>{
  try{return JSON.parse(window.localStorage.getItem('ciracle-monthly-ad-planning-v1')||'{}');}catch{return {};}
 });
 useEffect(()=>{try{window.localStorage.setItem('ciracle-monthly-ad-management-v1',JSON.stringify(monthlyInputs));}catch{}},[monthlyInputs]);
 useEffect(()=>{try{window.localStorage.setItem('ciracle-monthly-ad-planning-v1',JSON.stringify(planning));}catch{}},[planning]);
 const monthOptions=[...new Set((kingdeeMonths||[]).map(r=>r.month_start).filter(Boolean))].sort();
 useEffect(()=>{if(!selectedMonth&&monthOptions.length)setSelectedMonth(monthOptions[monthOptions.length-1]);},[selectedMonth,monthOptions.join('|')]);
 const activeMonth=monthOptions.includes(selectedMonth)?selectedMonth:(monthOptions[monthOptions.length-1]||'');
 const monthIndex=monthOptions.indexOf(activeMonth);
 const previousMonth=monthIndex>0?monthOptions[monthIndex-1]:'';
 const getMonthData=(month)=>{
  const rows=(kingdeeProducts||[]).filter(r=>r.platform===platform&&r.month_start===month);
  return {
   qty:rows.reduce((s,r)=>s+Number(r.sales_qty||0),0),
   revenue:rows.reduce((s,r)=>s+Number(r.sales_revenue||0),0),
   productCost:rows.reduce((s,r)=>s+Number(r.sales_cost||0),0)
  };
 };
 const current=getMonthData(activeMonth);
 const previous=getMonthData(previousMonth);
 const key=activeMonth+'|'+platform;
 const cfg=monthlyInputs[key]||{};
 const planKey=activeMonth+'|'+platform;
 const plan=planning[planKey]||{};
 const val=(name)=>Number(cfg[name]||0);
 const update=(name,value)=>setMonthlyInputs(prev=>({...prev,[key]:{...(prev[key]||{}),[name]:value}}));
 const updatePlan=(name,value)=>setPlanning(prev=>({...prev,[planKey]:{...(prev[planKey]||{}),[name]:value}}));
 const expenses=[
  ['platformFee',tr('平台扣点及佣金','플랫폼 수수료 및 커미션')],
  ['logistics',tr('物流及配送费用','물류 및 배송비')],
  ['packaging',tr('包装及赠品成本','포장 및 증정 원가')],
  ['paymentFee',tr('支付手续费','결제 수수료')],
  ['creatorFee',tr('达人佣金','达人 커미션')],
  ['refundLoss',tr('退款及退货损失','환불 및 반품 손실')],
  ['otherCost',tr('其他平台经营费用','기타 플랫폼 운영비')]
 ];
 const extraCost=expenses.reduce((s,[k])=>s+val(k),0);
 const totalCost=current.productCost+extraCost;
 const beforeAd=current.revenue-totalCost;
 const adSpend=val('adSpend');
 const afterAd=beforeAd-adSpend;
 const margin=current.revenue>0?afterAd/current.revenue:null;
 const roas=adSpend>0?current.revenue/adSpend:null;
 const adRate=current.revenue>0?adSpend/current.revenue:null;
 const actualCpc=val('clicks')>0?adSpend/val('clicks'):null;
 const actualCvr=val('clicks')>0?val('orders')/val('clicks')*100:null;
 const aov=val('orders')>0?current.revenue/val('orders'):null;
 const targetMargin=val('targetMargin')/100;
 const maxAdBudget=Math.max(0,beforeAd-current.revenue*targetMargin);
 const allowableCpc=val('clicks')>0?maxAdBudget/val('clicks'):null;
 const targetRevenue=Number(plan.targetRevenue||0);
 const targetCvr=Number(plan.targetCvr||val('targetCvr')||0);
 const targetAov=Number(plan.targetAov||aov||0);
 const nonAdCostRate=current.revenue>0?totalCost/current.revenue:null;
 const projectedNonAdCost=nonAdCostRate===null?null:targetRevenue*nonAdCostRate;
 const plannedAdBudget=targetRevenue>0&&projectedNonAdCost!==null?Math.max(0,targetRevenue-projectedNonAdCost-targetRevenue*targetMargin):null;
 const expectedOrders=targetAov>0?targetRevenue/targetAov:null;
 const expectedClicks=expectedOrders!==null&&targetCvr>0?expectedOrders/(targetCvr/100):null;
 const plannedCpc=plannedAdBudget!==null&&expectedClicks>0?plannedAdBudget/expectedClicks:null;
 const pct=(v)=>v===null||!Number.isFinite(v)?'—':(v*100).toFixed(1)+'%';
 const moneyValue=(v)=>v===null||!Number.isFinite(v)?'—':'¥'+money(v);
 const delta=(a,b)=>b>0?((a-b)/b*100):null;
 const input=(name,label,suffix='¥',hint='')=><label className="roi-field" key={name}><span>{label}</span><div><input type="number" min="0" step="0.01" value={cfg[name]??''} onChange={e=>update(name,e.target.value)}/><small>{suffix}</small></div>{hint&&<small>{hint}</small>}</label>;
 const planInput=(name,label,suffix='¥')=><label className="roi-field" key={name}><span>{label}</span><div><input type="number" min="0" step="0.01" value={plan[name]??''} onChange={e=>updatePlan(name,e.target.value)}/><small>{suffix}</small></div></label>;
 return <div className="roi-calculator">
  <section className="panel">
   <div className="panel-head"><div><h2>{tr('广告投放经营分析','광고 집행 경영 분석')}</h2><p>{tr('按平台及已结账月份分析实际收入、产品成本、经营费用和广告投入；不使用广告平台归因销售额。','플랫폼별 확정월의 실제 매출·제품원가·운영비·광고비를 분석합니다. 광고 플랫폼 귀속매출은 사용하지 않습니다.')}</p></div><span className="tag">{tr('平台月度损益','플랫폼 월간 손익')}</span></div>
   <div className="roi-select-grid">
    <label>{tr('平台','플랫폼')}<select value={platform} onChange={e=>setPlatform(e.target.value)}>{['tmall','jd','douyin','xhs'].map(p=><option key={p} value={p}>{platformNames[p]}</option>)}</select></label>
    <label>{tr('已结账月份','확정 월')}<select value={activeMonth} onChange={e=>setSelectedMonth(e.target.value)}>{monthOptions.map(m=><option key={m} value={m}>{m}</option>)}</select></label>
    <div className="roi-cost-source"><span>{tr('数据口径','데이터 기준')}</span><b>{tr('金蝶月度实际','金蝶 월간 실적')}</b><small>{tr('只显示已导入的结账月份','업로드된 확정월만 표시')}</small></div>
   </div>
   {!activeMonth&&<div className="empty-panel compact">{tr('暂无已结账的金蝶平台数据。','확정된 金蝶 플랫폼 데이터가 없습니다.')}</div>}
   <div className="roi-results" style={{marginTop:14}}>
    <Metric label={tr('平台销售收入','플랫폼 매출')} value={moneyValue(current.revenue)} hint={tr('金蝶销售利润表 · 不含税','金蝶 판매이윤표 · 부가세 제외')}/>
    <Metric label={tr('产品销售成本','제품 판매원가')} value={moneyValue(current.productCost)} hint={tr('金蝶销售利润表','金蝶 판매이윤표')}/>
    <Metric label={tr('销售数量','판매 수량')} value={count(current.qty)} hint={tr('所选平台及月份','선택 플랫폼 및 월')}/>
   </div>
  </section>
  <section className="panel">
   <div className="panel-head"><div><h3>{tr('月度经营费用录入','월간 운영비 입력')}</h3><p>{tr('金蝶销售收入及产品成本自动读取；以下平台费用按该平台该月实际发生额填写，不再拆分单笔订单。','金蝶 매출과 제품원가는 자동 조회합니다. 아래 플랫폼 비용은 해당 월 실제 발생액을 입력하며 단건 주문으로 나누지 않습니다.')}</p></div></div>
   <div className="roi-fields">
    {expenses.map(([k,label])=>input(k,label,'¥'))}
    {input('adSpend',tr('实际广告费','실제 광고비'),'¥')}
   </div>
   <div className="upload-note"><b>{tr('数据说明','데이터 안내')}</b><span>{tr('产品成本来自金蝶；平台扣点、物流、包装赠品、支付手续费、达人佣金、退款退货损失及其他费用目前按月手动录入。请按不含税口径录入，避免重复计入金蝶费用科目。','제품원가는 金蝶 기준입니다. 플랫폼 수수료·물류·포장/증정·결제 수수료·达人 커미션·환불/반품 손실·기타 비용은 현재 월별 수동 입력입니다. 부가세 제외 기준으로 입력하고 金蝶 비용 계정과 중복 계상하지 않도록 합니다.')}</span></div>
  </section>
  <section className="panel">
   <div className="panel-head"><div><h3>{tr('上月经营结果','전월 경영 실적')}</h3><p>{tr('以所选月份的实际数据评价广告投入后的经营结果。','선택 월 실제 데이터로 광고 집행 후 경영성과를 평가합니다.')}</p></div></div>
   <div className="expense-grid">
    <div><span>{tr('平台总成本（不含广告）','플랫폼 총비용(광고비 제외)')}</span><b>{moneyValue(totalCost)}</b><small>{tr('产品成本 + 其他经营费用','제품원가 + 기타 운영비')}</small></div>
    <div><span>{tr('广告前贡献利润','광고 전 공헌이익')}</span><b>{moneyValue(beforeAd)}</b><small>{pct(current.revenue>0?beforeAd/current.revenue:null)}</small></div>
    <div><span>{tr('广告后经营利润','광고 후 영업이익')}</span><b>{moneyValue(afterAd)}</b><small>{tr('广告前贡献利润 − 广告费','광고 전 공헌이익 − 광고비')}</small></div>
    <div><span>{tr('广告后经营利润率','광고 후 영업이익률')}</span><b>{pct(margin)}</b><small>{tr('广告后经营利润 ÷ 平台销售收入','광고 후 영업이익 ÷ 플랫폼 매출')}</small></div>
   </div>
   <div className="roi-results" style={{marginTop:14}}>
    <Metric label={tr('广告 ROAS','광고 ROAS')} value={roas===null?'—':roas.toFixed(2)+'x'} hint={tr('平台销售收入 ÷ 实际广告费','플랫폼 매출 ÷ 실제 광고비')}/>
    <Metric label={tr('广告费率','광고비율')} value={pct(adRate)} hint={tr('实际广告费 ÷ 平台销售收入','실제 광고비 ÷ 플랫폼 매출')}/>
    <Metric label={tr('实际 CPC','실제 CPC')} value={moneyValue(actualCpc)} hint={tr('实际广告费 ÷ 点击量','실제 광고비 ÷ 클릭수')}/>
    <Metric label={tr('广告转化率','광고 전환율')} value={actualCvr===null?'—':actualCvr.toFixed(2)+'%'} hint={tr('广告订单数 ÷ 点击量','광고 주문수 ÷ 클릭수')}/>
   </div>
   <div className="roi-fields" style={{marginTop:14}}>
    {input('clicks',tr('广告点击量','광고 클릭수'),'次')}
    {input('orders',tr('广告成交订单数','광고 전환 주문수'),'单')}
    {input('targetMargin',tr('目标广告后净利率','목표 광고 후 순이익률'),'%')}
   </div>
   <div className="roi-results" style={{marginTop:14}}>
    <Metric label={tr('目标 ROAS（参考）','목표 ROAS(참고)')} value={maxAdBudget>0&&current.revenue>0?(current.revenue/maxAdBudget).toFixed(2)+'x':'—'} hint={tr('按目标利润率反算可用广告预算','목표 이익률 기준 허용 광고예산 역산')}/>
    <Metric label={tr('可承受广告预算','허용 광고예산')} value={moneyValue(maxAdBudget)} hint={tr('广告前贡献利润 − 目标利润','광고 전 공헌이익 − 목표이익')}/>
    <Metric label={tr('可承受 CPC','허용 CPC')} value={moneyValue(allowableCpc)} hint={tr('可承受广告预算 ÷ 点击量','허용 광고예산 ÷ 클릭수')}/>
   </div>
   {previousMonth&&<div className="upload-note"><b>{tr('环比参考','전월 대비 참고')}</b><span>{previousMonth} → {activeMonth} · {tr('销售收入','매출')} {pct(delta(current.revenue,previous.revenue)===null?null:delta(current.revenue,previous.revenue)/100)} · {tr('产品成本','제품원가')} {previous.productCost>0?((current.productCost-previous.productCost)/previous.productCost*100).toFixed(1)+'%':'—'}</span></div>}
  </section>
  <section className="panel">
   <div className="panel-head"><div><h3>{tr('本月改善及下月投放计划','당월 개선 및 익월 광고 계획')}</h3><p>{tr('根据已结账月份的成本结构和目标利润率，反算下月广告预算及 CPC 上限。','확정월 비용 구조와 목표 이익률을 기준으로 익월 광고예산 및 CPC 상한을 역산합니다.')}</p></div></div>
   <div className="roi-fields">
    {planInput('targetRevenue',tr('下月目标销售收入','익월 목표 매출'),'¥')}
    {planInput('targetAov',tr('预计客单价','예상 객단가'),'¥/单')}
    {planInput('targetCvr',tr('预计广告转化率','예상 광고 전환율'),'%')}
   </div>
   <div className="roi-results" style={{marginTop:14}}>
    <Metric label={tr('下月计划广告预算','익월 계획 광고예산')} value={moneyValue(plannedAdBudget)} hint={tr('目标收入 − 预计非广告成本 − 目标利润','목표 매출 − 예상 광고 외 비용 − 목표이익')}/>
    <Metric label={tr('预计点击量','예상 클릭수')} value={expectedClicks===null?'—':count(Math.round(expectedClicks))} hint={tr('目标收入 ÷ 客单价 ÷ 转化率','목표 매출 ÷ 객단가 ÷ 전환율')}/>
    <Metric label={tr('下月 CPC 上限','익월 CPC 상한')} value={moneyValue(plannedCpc)} hint={tr('计划广告预算 ÷ 预计点击量','계획 광고예산 ÷ 예상 클릭수')}/>
   </div>
   <div className="upload-note"><b>{tr('执行建议','실행 기준')}</b><span>{tr('优先检查广告费率上升但销售收入未同步增长的平台；降低低转化流量的出价，将预算向利润率和转化效率更稳定的渠道倾斜。以上为计算指标，不自动生成主观经营结论。','광고비율은 상승하지만 매출이 동반 증가하지 않은 플랫폼을 우선 점검합니다. 전환이 낮은 트래픽의 입찰가를 낮추고 수익률과 전환 효율이 안정적인 채널로 예산을 조정합니다. 이는 계산 지표이며 주관적 경영평가를 자동 생성하지 않습니다.')}</span></div>
  </section>
 </div>;
}

function Brand(){return <div className="brand"><img className="brand-logo" src="/ciracle-logo.svg" alt="Ciracle 稀拉克儿"/></div>}
function Metric({label,value,hint}){return <article className="metric"><span>{label}</span><strong>{value}</strong><small>{hint}</small></article>}

createRoot(document.getElementById('root')).render(<App/>);