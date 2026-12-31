import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import * as XLSX from 'xlsx';
import { parseOfficialFinanceWorkbook } from './lib/finance-account-parser.js';
import { parseManagementFinanceWorkbook } from './lib/finance-management-parser.js';
import { suggestFields } from './lib/import-engine.ts';
import { PRODUCTS } from './data/platform-mappings';
import { buildMappingOverrides, dateKey, parsePlatformFile, previewPlatformImport } from './lib/import-preview.js';
import MonthlyMeetingReport from './monthly-meeting.jsx';
import YearEndReview from './year-end-review.jsx';
import EmployeeReports from './employee-reports.jsx';
import './style.css';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

const money = (value) => Number(value || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const count = (value) => Number(value || 0).toLocaleString('zh-CN');
const companyNamesKo = {"重庆李小姐":"개인","曼玉潮妆":"만위조장","上海哆薇贸易有限公司":"율아이","天猫稀拉克儿旗舰店":"티몰 씨라클","悦尔韩妆":"웨얼한장","上海煜磊国际贸易有限公司":"율아이","广东快客电子商务有限公司（KK馆）":"광동KK전자상거래유한공사","京东稀拉克儿旗舰店":"징둥 씨라클","美妆精品时尚连锁店（千色店）":"미장 정품 체인(千色)","妆点美妆":"장점미장","深圳美帝（赞玛氏）":"심천 미제(赞玛氏)","深圳美帝（KK馆)":"심천 미제(KK관)","广州市卓悦化妆品贸易有限公司":"광주시 탁열화장품무역유한공사","广州娇兰佳人化妆品连锁有限公司":"광주교란가인화장품체인유한공사","上海觅亦贸易有限公司":"상해미이무역유한공사","深圳美帝（芭莎美妆）":"심천 미제(바사미장)","济南让美品牌管理有限公司":"제남양미브랜드관리유한공사","广州嘉鸿":"광주가홍","Ciracle微信小程序":"위챗 씨라클","日上日妍进口护肤":"일상일연 수입 화장품","优贝施生活馆（四川成都）":"유베이스 생활관(사천성도)","杭州花町物语电子商务有限公司":"항주화딩우위전자상거래유한공사","上海且成贸易有限公司":"상해체청무역유한공사","上海长发（kkv）":"상해장발(KKV)","江苏迅高智能科技有限公司":"강소신고지능과기유한공사","厦门亿鸿洲_得物APP":"하문억홍주_더우APP","深圳市虹顺电子商务有限公司":"심천시홍순전자상거래유한공사","抖音稀拉克儿直营店":"더우인 씨라클","得物稀拉克儿旗舰店":"더우 씨라클","达人寄样":"왕훙 샘플 발송","赠送产品":"증정처리","残次品":"불량품","零散客户":"소매","宜宾鸣蝉化妆品销售有限公司":"이빈밍찬화장품판매유한공사","杭州子荷电子商务有限公司":"항주자하전자상거래유한공사","小红书稀拉克儿旗舰店":"샤오훙수 씨라클","仓内加工单":"창내 가공","补销货":"보충","韩国柯得株式会社":"한국 콧데 화장품"};
const displayCompanyName = (value, lang = 'zh') => {
 const text = String(value ?? '').trim();
 if (lang === 'ko') return companyNamesKo[text] || (/(哆薇|煜磊)/.test(text) ? '율아이' : text);
 return /(哆薇|煜磊)/.test(text) ? '上海煜磊国际贸易有限公司' : text;
};
const platformNames = { tmall: '天猫', jd: '京东', douyin: '抖音', xhs: '小红书' };
const productNames = {
 'C-05': { zh: '稀拉克儿粉色祛痘修护液', ko: '레드 스팟 핑크 파우더' },
 'C-06': { zh: '稀拉克儿摇摇祛痘精华液', ko: '안티 블래미씨 씨씨 파우더' },
 'C-13': { zh: '稀拉克儿毛孔清洁祛黑头鼻贴', ko: '블랙헤드 오프 코팩' },
 'C-64': { zh: '稀拉克儿毛孔清洁祛黑头鼻贴', ko: '블랙헤드 오프 코팩' },
 'C-65': { zh: '稀拉克儿毛孔清洁祛黑头鼻贴', ko: '블랙헤드 오프 코팩' },
 'C-77': { zh: '稀拉克儿摇摇祛痘精华液', ko: '안티 블래미씨 씨씨 파우더' },
 'C-59': { zh: '稀拉克儿摇摇祛痘精华液', ko: '안티 블래미씨 씨씨 파우더' },
 'C-69': { zh: '稀拉克儿粉色祛痘修护液', ko: '레드 스팟 핑크 파우더' },
 'C-30': { zh: '稀拉克儿粉色祛痘修护液（焕新配方）', ko: '뉴 레드 스팟 핑크 파우더' },
 'C-101': { zh: '稀拉克儿粉色祛痘修护液（焕新配方）', ko: '뉴 레드 스팟 핑크 파우더' },
 'C-102': { zh: '稀拉克儿痘后修护霜', ko: '수딩 리페어 크림' },
 'C-901': { zh: '稀拉克儿粉色祛痘修护液组合', ko: '레드 스팟 핑크 파우더 셋트' },
 'C-902': { zh: '稀拉克儿粉色祛痘修护液+摇摇精华液组合', ko: '데이-나이트 파우더 셋트' },
 'C-904': { zh: '稀拉克儿日夜多效祛痘组', ko: '데이-나이트 파우더 셋트' },
 'C-103': { zh: '稀拉克儿三效祛痘贴', ko: '데이-나이트 여드름 패치' },
 'C-': { zh: '稀拉克儿青萃融肌洁颜油', ko: '씨라클 앱솔루트 딥 클렌징 오일' },
 'F-31': { zh: '双头棉签（白）', ko: '면봉(화이트)' },
 'F-66': { zh: '黑头铲', ko: '黑头铲' },
 'C-13-1': { zh: '稀拉克儿毛孔清洁祛黑头鼻贴（贴标）', ko: '블랙헤드 오프 코팩' },
 'F-17': { zh: '黑头棉签', ko: '면봉(블랙헤드)' },
 'F-02': { zh: '可拉伸湿敷巾', ko: '화장솜' },
 'F-65': { zh: '手提袋', ko: '쇼핑백' },
 'F-20': { zh: '防伪码', ko: '정품 인증 코드' }
};
const productSpecs = {"C-05":"16ml","C-06":"16ml","C-13":"5ml*1","C-64":"5ml*5","C-65":"5ml*10","C-77":"2ml","C-59":"5ml","C-69":"2ml","C-30":"2ml","C-101":"5ml","C-102":"50g","C-901":"5ml+2ml","C-902":"5ml+5ml","C-904":"2ml+2ml","C-103":"24+15贴","F-31":"30B-1","C-13-1":"5ml*1","F-17":"5支/袋","F-02":"50片/包","F-65":"—","F-20":"AD,AF,AG,AH"};
const productSpecFor = (code, fallback = '') => productSpecs[String(code || '').trim().toUpperCase()] || fallback || '—';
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
const legacyReportViewerMode = new URLSearchParams(window.location.search).get('view') === 'legacy-november';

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
      if (!supabase || !session?.user) {
        setMembership(null);
        setLoading(false);
        return;
      }

      // Reuse this tab's last verified membership while refreshing it from Supabase.
      // This avoids a full-screen permission spinner on every same-tab page revisit.
      const cacheKey = 'ciracle_membership_' + session.user.id;
      let hasCachedMembership = false;
      try {
        const cached = window.sessionStorage.getItem(cacheKey);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed && !parsed.denied && parsed.is_active) {
            setMembership(parsed);
            setLoading(false);
            hasCachedMembership = true;
          }
        }
      } catch (_) {}

      if (!hasCachedMembership) setLoading(true);
      setError('');
      const { data, error: memberError } = await supabase.from('app_users').select('display_name, role, is_active, can_view_management, can_view_korea_meeting').eq('user_id', session.user.id).maybeSingle();
      if (!alive) return;
      if (memberError) {
        setError('无法验证成员权限：' + memberError.message);
        setMembership({ denied: true });
        try { window.sessionStorage.removeItem(cacheKey); } catch (_) {}
      } else if (!data || !data.is_active) {
        setMembership({ denied: true });
        try { window.sessionStorage.removeItem(cacheKey); } catch (_) {}
      } else {
        setMembership(data);
        try { window.sessionStorage.setItem(cacheKey, JSON.stringify(data)); } catch (_) {}
      }
      setLoading(false);
    }
    loadMember();
    return () => { alive = false; };
  }, [session]);

  useEffect(() => {
    let alive = true;
    async function loadReport() {
      if (!supabase || !session || !membership || membership.denied || membership.can_view_korea_meeting) { setReport(null); setPlatformRows([]); return; }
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
    try { if (session?.user?.id) window.sessionStorage.removeItem('ciracle_membership_' + session.user.id); } catch (_) {}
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
  if (legacyReportViewerMode) {
    const legacyReportAllowed = membership?.role === 'admin' || ['linka', 'david ahn', 'tanosie'].includes(String(membership?.display_name || '').trim().toLowerCase());
    if (!legacyReportAllowed) return <div className="center-page"><section className="login-card"><Brand/><h1>접근 권한이 없습니다</h1><p>2026년 11월 경영실적 보고에 접근할 권한이 없습니다.</p><button className="secondary" onClick={signOut}>로그아웃</button></section></div>;
    return <div className="online-view-shell"><header className="online-view-header"><Brand/><div><h1>{lang==='ko'?'2026년 11월 경영실적 보고':'2026年11月经营业绩报告'}</h1></div><div className="online-view-user"><LanguageToggle lang={lang} onChange={setLang}/><span>{session.user.email?.toLowerCase()==='linka@ciracle.com.cn'?(lang==='ko'?'linka 님':'linka 先生'):(membership?.display_name || session.user.email)}</span><a className="view-link" href="/">{lang==='ko'?'월간 한국회의':'月度韩国会议'}</a><button className="logout" onClick={signOut}>{lang==='ko'?'로그아웃':'退出'}</button></div></header><MonthlyMeetingReport supabase={supabase} session={session} membership={membership} lang={lang} displayCompanyName={(value)=>displayCompanyName(value,lang)} productNameFor={productNameFor} productSpecFor={productSpecFor} legacyReportMode/><footer>CIRACLE</footer></div>;
  }
  if (membership?.can_view_korea_meeting) return <div className="online-view-shell"><header className="online-view-header"><Brand/><div><div className="eyebrow">CIRACLE · MONTHLY KOREA MEETING</div><h1>{lang==='ko'?'월간 한국회의':'月度韩国会议'}</h1></div><div className="online-view-user"><LanguageToggle lang={lang} onChange={setLang}/><span>{membership?.display_name || session.user.email}</span><a className="view-link" href="/?view=legacy-november">{lang==='ko'?'2026년 11월 경영실적 보고':'2026年11月经营业绩报告'}</a><button className="logout" onClick={signOut}>{lang==='ko'?'로그아웃':'退出'}</button></div></header><MonthlyMeetingReport supabase={supabase} session={session} membership={membership} lang={lang} displayCompanyName={displayCompanyName}/><footer>CIRACLE · MONTHLY KOREA MEETING</footer></div>;

  if (membership?.role === 'viewer' && !membership?.can_view_management) return <div className="online-view-shell"><header className="online-view-header"><Brand/><div><div className="eyebrow">CIRACLE · WEEKLY MEETING</div><h1>{lang==='ko'?'주간 내부 회의':'周例会'}</h1><p>{lang==='ko'?'직원 공용 · 원가 비공개':'员工共享 · 不展示产品成本'}</p></div><div className="online-view-user"><LanguageToggle lang={lang} onChange={setLang}/><span>{membership?.display_name || session.user.email}</span><button className="logout" onClick={signOut}>{lang==='ko'?'로그아웃':'退出'}</button></div></header><WeeklyReport supabase={supabase} session={session} membership={membership} lang={lang}/><footer>CIRACLE · 周例会</footer></div>;

  if ((managementViewerMode || (membership?.role === 'viewer' && membership?.can_view_management && !onlineViewerMode)) && membership?.can_view_management) return <div className="online-view-shell"><header className="online-view-header"><Brand/><div><div className="eyebrow">CIRACLE · MANAGEMENT REPORT</div><h1>{activePage==='koreaAccounts'?(lang==='ko'?'한국회의 계정 설정':'韩国会议账户设置'):activePage==='monthly'?(lang==='ko'?'월간 한국회의':'月度韩国会议'):activePage==='weekly'?(lang==='ko'?'주간 내부 회의':'周例会'):(lang==='ko'?'연말 결산회의':'年度总结会议')}</h1><p>{activePage==='monthly'?(lang==='ko'?'한국 본사 × 중국 법인 · 월간 경영실적 및 의사결정':'韩国总部 × 中国法人 · 月度经营复盘与决策'):activePage==='weekly'?(lang==='ko'?'직원 공용 · 원가 비공개':'员工共享 · 不展示产品成本'):(lang==='ko'?'2026년 성과 회고와 2027년 목표':'2026年经营复盘与2027年目标')}</p></div><div className="online-view-user"><LanguageToggle lang={lang} onChange={setLang}/><span>{session.user.email?.toLowerCase()==='linka@ciracle.com.cn'?(lang==='ko'?'linka 님':'linka 先生'):(membership?.display_name || session.user.email)}</span><button className="view-link" onClick={()=>setActivePage('overview')}>{lang==='ko'?'연말 결산회의':'年度总结会议'}</button><button className="view-link" onClick={()=>setActivePage('employeeReports')}>{lang==='ko'?'직원 업무총결':'员工年度总结'}</button><button className="view-link" onClick={()=>setActivePage('weekly')}>{lang==='ko'?'주간회의':'周例会'}</button><button className="view-link" onClick={()=>setActivePage('monthly')}>{lang==='ko'?'월간 한국회의':'月度韩国会议'}</button><a className="view-link" href="/?view=legacy-november">{lang==='ko'?'2026년 11월 경영실적 보고':'2026年11月经营业绩报告'}</a><a className="view-link" href="/?view=online">{lang==='ko'?'온라인 플랫폼 실적':'线上平台业绩'}</a><button className="logout" onClick={signOut}>{lang==='ko'?'로그아웃':'退出'}</button></div></header><div style={{display:activePage==='monthly'?'block':'none'}}><MonthlyMeetingReport supabase={supabase} session={session} membership={membership} lang={lang} displayCompanyName={displayCompanyName}/></div><div style={{display:activePage==='weekly'?'block':'none'}}><WeeklyReport supabase={supabase} session={session} membership={membership} lang={lang}/></div><div style={{display:activePage==='overview'?'block':'none'}}><YearEndReview supabase={supabase} lang={lang} productSpecFor={productSpecFor}/></div><div style={{display:activePage==='employeeReports'?'block':'none'}}><EmployeeReports lang={lang}/></div><footer>{lang==='ko'?'CIRACLE 연말 결산회의':'CIRACLE 年度总结会议'}</footer></div>;
  if (onlineViewerMode) return <div className="online-view-shell"><header className="online-view-header"><Brand/><div><div className="eyebrow">CIRACLE · ONLINE SALES</div><h1>{lang==='ko'?'온라인 플랫폼 매출 실적':'线上平台销售实绩'}</h1><p>{lang==='ko'?'4개 플랫폼 주간·월간 데이터 · 금액은 세금 포함':'四个平台周度与月度数据 · 金额均为含税口径'}</p></div><div className="online-view-user"><LanguageToggle lang={lang} onChange={setLang}/><span>{session.user.email?.toLowerCase()==='linka@ciracle.com.cn'?(lang==='ko'?'linka 님':'linka 先生'):(membership?.display_name || session.user.email)}</span><a className="view-link" href="/?view=management">{lang==='ko'?'경영 종합으로 돌아가기':'返回经营总览'}</a><button className="logout" onClick={signOut}>{lang==='ko'?'로그아웃':'退出'}</button></div></header><OnlineViewer supabase={supabase} lang={lang} setLang={setLang}/><footer>{lang==='ko'?'온라인 채널 별도 집계 · Kingdee 경영보고서 매출 합계에 미포함':'线上渠道独立统计 · 不并入金蝶经营报表销售合计'}</footer></div>;

  return <div className="shell">
    <aside className="sidebar"><Brand/><div className="nav-label">{lang==='ko'?'경영 분석':'经营分析'}</div><div className={"nav-item "+(activePage==='overview'?'active':'')} onClick={()=>setActivePage('overview')}>{lang==='ko'?'연말 결산회의':'年度总结会议'}</div><div className={"nav-item "+(activePage==='platformCosts'?'active':'')} onClick={()=>setActivePage('platformCosts')}>{lang==='ko'?'플랫폼 비용 명세':'平台费用明细'}</div><div className={"nav-item "+(activePage==='people'?'active':'')} onClick={()=>setActivePage('people')}>{lang==='ko'?'조직 및 주요 과제':'组织与重点事项'}</div><div className="nav-label">{lang==='ko'?'회의 관리':'会议管理'}</div><div className={"nav-item "+(activePage==='employeeReports'?'active':'')} onClick={()=>setActivePage('employeeReports')}>{lang==='ko'?'직원 연말 업무총결':'员工年度工作总结'}</div><div className={"nav-item "+(activePage==='weekly'?'active':'')} onClick={()=>setActivePage('weekly')}>{lang==='ko'?'주간 내부 회의':'周例会'}</div><div className={"nav-item "+(activePage==='monthly'?'active':'')} onClick={()=>setActivePage('monthly')}>{lang==='ko'?'월간 한국회의':'月度韩国会议'}</div><a className="nav-item" href="/?view=legacy-november">{lang==='ko'?'2026년 11월 경영실적 보고':'2026年11月经营业绩报告'}</a><div className="nav-label">{lang==='ko'?'데이터 관리':'数据管理'}</div><div className={"nav-item "+(activePage==='upload'?'active':'')} onClick={()=>setActivePage('upload')}>{lang==='ko'?'원본 데이터 업로드':'原始数据上传'}</div><div className="nav-item" onClick={()=>setActivePage('mapping')}>{lang==='ko'?'제품 코드 매핑':'产品编码映射'}</div><div className={"nav-item "+(activePage==='history'?'active':'')} onClick={()=>setActivePage('history')}>{lang==='ko'?'업로드 버전 기록':'导入版本记录'}</div>{membership?.role==='admin'&&<><div className="nav-label">{lang==='ko'?'시스템 관리':'系统管理'}</div><div className={"nav-item "+(activePage==='access'?'active':'')} onClick={()=>setActivePage('access')}>{lang==='ko'?'로그인·방문 기록':'登录与访问记录'}</div><div className={"nav-item "+(activePage==='koreaAccounts'?'active':'')} onClick={()=>setActivePage('koreaAccounts')}>{lang==='ko'?'한국회의 계정 설정':'韩国会议账户设置'}</div></>}<div className="sidebar-foot">CIRACLE · {lang==='ko'?'경영 대시보드':'管理驾驶舱'}</div></aside>
    <main className="main"><header className="topbar"><div><div className="eyebrow">CIRACLE · MANAGEMENT REPORT</div><h1>{activePage==='koreaAccounts'?(lang==='ko'?'한국회의 계정 설정':'韩国会议账户设置'):activePage==='monthly'?(lang==='ko'?'월간 한국회의':'月度韩国会议'):activePage==='weekly'?(lang==='ko'?'주간 내부 회의':'周例会'):(lang==='ko'?'연말 결산회의':'年度总结会议')}</h1><p>{activePage==='monthly'?(lang==='ko'?'한국 본사 × 중국 법인 · 월간 경영실적 및 의사결정':'韩国总部 × 中国法人 · 月度经营复盘与决策'):activePage==='weekly'?(lang==='ko'?'金蝶 판매손익표 기준 · 원가 비공개 · 온라인 투입비용 수동 입력':'按金蝶销售利润表统计 · 周会视图不显示产品成本 · 线上投入费用手动录入'):(lang==='ko'?'2026년 성과 회고와 2027년 목표':'2026年经营复盘与2027年目标')}</p></div><div className="user-area"><LanguageToggle lang={lang} onChange={setLang}/>{membership?.role==='admin'&&<a className="view-link" href="/?view=online" target="_blank" rel="noreferrer">{lang==='ko'?'온라인 플랫폼 보고서':'线上平台报表'}</a>}<span>{session.user.email?.toLowerCase()==='linka@ciracle.com.cn'?(lang==='ko'?'linka 님':'linka 先生'):(membership?.display_name || session.user.email)} · {membership?.role}</span><button className="logout" onClick={signOut}>退出</button></div></header>
      {activePage!=='weekly'&&activePage!=='monthly'&&<section className="status"><span className="dot ok"></span><div><b>{lang==='ko'?'데이터베이스 연결됨 · 회원 권한 확인 완료':'数据库已连接 · 已验证成员权限'}</b><p>{lang==='ko'?'온라인 4개 플랫폼 매출은 본 경영보고서에 합산하지 않으며, 회사 월간·연간 매출은 Kingdee 판매손익표를 기준으로 합니다.':'线上四个平台数据不并入本经营报表；公司月度及年度销售收入以金蝶销售利润表为准。'}</p></div></section>}
      {activePage==='monthly' ? <MonthlyMeetingReport supabase={supabase} session={session} membership={membership} lang={lang} displayCompanyName={displayCompanyName}/> : activePage==='annual' ? <AnnualReport supabase={supabase}/> : activePage==='weekly' ? null : activePage==='platformCosts' ? <PlatformCostsDashboard supabase={supabase}/> : activePage==='finance' ? <FinanceDashboard supabase={supabase} session={session} membership={membership}/> : activePage==='access' && membership?.role==='admin' ? <AccessLogDashboard supabase={supabase}/> : activePage==='koreaAccounts' && membership?.role==='admin' ? <KoreaAccountProvisioner supabase={supabase}/> : activePage==='people' ? <><ManagementExtra page={activePage}/><ManagementDashboard supabase={supabase} session={session} membership={membership} page={activePage}/></> : activePage==='upload' ? <><section className="panel"><div className="panel-head"><div><h2>原始数据上传</h2><p>平台销售数据与财务经营资料统一在此上传；原有解析、校验及归档规则保持不变。</p></div><span className="tag">统一入口</span></div></section><UploadPanel supabase={supabase} session={session} membership={membership}/><FinanceRawUpload supabase={supabase} session={session} canEdit={['admin','editor'].includes(membership?.role)} onUploaded={()=>{}}/></> : activePage==='employeeReports' ? <EmployeeReports lang={lang}/> : activePage==='overview' || activePage==='platform' ? <YearEndReview supabase={supabase} lang={lang} productSpecFor={productSpecFor}/> : activePage==='mapping' ? <MappingManager supabase={supabase} membership={membership}/> : <UploadHistory supabase={supabase}/>}<div style={{display:activePage==='weekly'?'block':'none'}}><WeeklyReport supabase={supabase} session={session} membership={membership} lang={lang}/></div> <footer>{lang==='ko'?'내부 경영관리 보고서 · CIRACLE':'内部经营管理报表 · CIRACLE'}</footer>
    </main>
  </div>;
}


function OnlineViewer({supabase,lang,setLang}) {
 const tr=(zh,ko)=>lang==='ko'?ko:zh;
 const [months,setMonths]=useState([]),[platformRows,setPlatformRows]=useState([]),[productRows,setProductRows]=useState([]),[dailyRows,setDailyRows]=useState([]);
 const [year,setYear]=useState(''),[selectedMonth,setSelectedMonth]=useState(''),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 useEffect(()=>{
  let alive=true;
  async function load(){
   setLoading(true);setError('');
   const [m,p,g,d]=await Promise.all([
    supabase.from('v_sales_period_total').select('period_start,period_end,sales_qty,gross_amount,refund_amount,net_amount,gift_qty,platform_count,exception_count').eq('period_type','monthly').order('period_start',{ascending:true}).limit(240),
    supabase.from('v_sales_monthly_platform').select('period_start,platform,sales_qty,gross_amount,refund_amount,net_amount,gift_qty,exception_count').order('period_start',{ascending:true}).limit(1200),
    supabase.from('v_sales_monthly_product').select('month_start,platform,product_code,product_name,spec,quantity,gross_amount,refund_amount,gift_qty').order('month_start',{ascending:true}).limit(10000),
    supabase.from('v_sales_daily_platform').select('source_date,platform').order('source_date',{ascending:true}).limit(5000)
   ]);
   if(!alive)return;
   const failed=m.error||p.error||g.error;
   if(failed){setError(failed.message||'读取销售数据失败');setLoading(false);return;}
   const nextMonths=m.data||[],nextPlatforms=p.data||[],nextProducts=g.data||[];
   setMonths(nextMonths);setPlatformRows(nextPlatforms);setProductRows(nextProducts);setDailyRows(d.error?[]:(d.data||[]));
   const latest=nextMonths[nextMonths.length-1];
   if(latest){
    const latestYear=latest.period_start.slice(0,4);
    setYear(latestYear);
    setSelectedMonth(latest.period_start);
   }
   setLoading(false);
  }
  const channel=supabase.channel('online-sales-daily-snapshot-refresh').on('postgres_changes',{event:'*',schema:'public',table:'daily_platform_snapshots'},()=>load()).subscribe();
  load();
  return ()=>{alive=false;supabase.removeChannel(channel);};
 },[supabase]);
 const years=[...new Set(months.map(x=>x.period_start.slice(0,4)))].sort();
 const yearMonths=months.filter(x=>x.period_start.slice(0,4)===year);
 const cutoff=selectedMonth||yearMonths[yearMonths.length-1]?.period_start||'';
 const ytdMonths=yearMonths.filter(x=>!cutoff||x.period_start<=cutoff);
 const selected=months.find(x=>x.period_start===selectedMonth)||null;
 const selectedPlatforms=platformRows.filter(x=>x.period_start===cutoff).sort((a,b)=>Number(b.net_amount||0)-Number(a.net_amount||0));
 const latestUploadedDate=dailyRows.filter(x=>String(x.source_date||'').slice(0,7)===String(cutoff||'').slice(0,7)).map(x=>String(x.source_date||'')).sort().slice(-1)[0]||'—';
 const sum=(rows,key)=>rows.reduce((n,x)=>n+Number(x[key]||0),0);
 const ytd={gross:sum(ytdMonths,'gross_amount'),refunds:sum(ytdMonths,'refund_amount'),net:sum(ytdMonths,'net_amount'),qty:sum(ytdMonths,'sales_qty'),gifts:sum(ytdMonths,'gift_qty'),exceptions:sum(ytdMonths,'exception_count')};
 const currentPlatforms=platformRows.filter(x=>x.period_start===selectedMonth);
 const ytdPlatformMap={};
 for(const r of platformRows.filter(x=>x.period_start.slice(0,4)===year&&(!cutoff||x.period_start<=cutoff))){
  if(!ytdPlatformMap[r.platform])ytdPlatformMap[r.platform]={platform:r.platform,gross:0,refunds:0,net:0,qty:0,gifts:0,exceptions:0};
  const x=ytdPlatformMap[r.platform];x.gross+=Number(r.gross_amount||0);x.refunds+=Number(r.refund_amount||0);x.net+=Number(r.net_amount||0);x.qty+=Number(r.sales_qty||0);x.gifts+=Number(r.gift_qty||0);x.exceptions+=Number(r.exception_count||0);
 }
 const ytdPlatforms=Object.values(ytdPlatformMap).sort((a,b)=>b.net-a.net);
 const productMap={};
 for(const r of productRows.filter(x=>selectedMonth?x.month_start===cutoff:(x.month_start.slice(0,4)===year&&(!cutoff||x.month_start<=cutoff)))){
  const code=String(r.product_code||'').trim().toUpperCase();
  if(!code)continue;
  if(!productMap[code])productMap[code]={code,name:r.product_name||'',spec:r.spec||'',qty:0,gifts:0,amount:0};
  const x=productMap[code];x.qty+=Number(r.quantity||0);x.gifts+=Number(r.gift_qty||0);x.amount+=Number(r.gross_amount||0)-Number(r.refund_amount||0);
 }
 const ranked=Object.values(productMap).sort((a,b)=>b.amount-a.amount).slice(0,30).map(r=>({...r,name:productNameFor(r.code,r.name,lang)}));
 const currentLabel=selectedMonth?selectedMonth.slice(0,7):'全年累计';
 const displayPlatforms=selectedMonth?selectedPlatforms:ytdPlatforms;
 const availablePlatformCount=selectedMonth?selectedPlatforms.length:ytdPlatforms.length;
 const exportExcel=()=>{
  const monthSheet=ytdMonths.map(r=>({
   [tr('月份','월')]:r.period_start.slice(0,7),[tr('商品销售额（含税）','상품 매출액(세금 포함)')]:Number(r.gross_amount||0),
   [tr('退款金额','환불 금액')]:Number(r.refund_amount||0),[tr('销售净额（含税）','순매출액(세금 포함)')]:Number(r.net_amount||0),
   [tr('商品销量','상품 판매 수량')]:Number(r.sales_qty||0),[tr('赠品数量','증정품 수량')]:Number(r.gift_qty||0),
   [tr('平台数','플랫폼 수')]:Number(r.platform_count||0),[tr('规则处理记录','규칙 처리 기록')]:Number(r.exception_count||0)
  }));
  const platformSheet=platformRows.filter(r=>r.period_start.slice(0,4)===year&&(!cutoff||r.period_start<=cutoff)).map(r=>({
   [tr('月份','월')]:r.period_start.slice(0,7),[tr('平台','플랫폼')]:platformNames[r.platform]||r.platform,
   [tr('商品销售额（含税）','상품 매출액(세금 포함)')]:Number(r.gross_amount||0),[tr('退款金额','환불 금액')]:Number(r.refund_amount||0),
   [tr('销售净额（含税）','순매출액(세금 포함)')]:Number(r.net_amount||0),[tr('商品销量','상품 판매 수량')]:Number(r.sales_qty||0),
   [tr('赠品数量','증정품 수량')]:Number(r.gift_qty||0),[tr('规则处理记录','규칙 처리 기록')]:Number(r.exception_count||0)
  }));
  const detailMap={};
  for(const r of productRows.filter(x=>x.month_start.slice(0,4)===year&&(!cutoff||x.month_start<=cutoff))){
   const platform=r.platform||'unknown';
   const code=String(r.product_code||'').trim().toUpperCase();
   if(!code)continue;
   const key=platform+'|'+code;
   if(!detailMap[key])detailMap[key]={platform,code,name:r.product_name||'',spec:r.spec||'',qty:0,gifts:0,gross:0,refund:0};
   const x=detailMap[key];
   x.qty+=Number(r.quantity||0);x.gifts+=Number(r.gift_qty||0);
   x.gross+=Number(r.gross_amount||0);x.refund+=Number(r.refund_amount||0);
  }
  const detailRows=Object.values(detailMap).map(r=>({
   [tr('平台','플랫폼')]:platformNames[r.platform]||r.platform,
   [tr('产品编码','제품 코드')]:r.code,
   [tr('产品名称','제품명')]:productNameFor(r.code,r.name,lang),
   [tr('规格','규격')]:r.spec,
   [tr('商品销量','상품 판매 수량')]:r.qty,
   [tr('赠品数量','증정품 수량')]:r.gifts,
   [tr('商品销售额（含税）','상품 매출액(세금 포함)')]:Number(r.gross.toFixed(2)),
   [tr('退款金额','환불 금액')]:Number(r.refund.toFixed(2)),
   [tr('销售净额（含税）','순매출액(세금 포함)')]:Number((r.gross-r.refund).toFixed(2))
  })).sort((a,b)=>String(a[tr('平台','플랫폼')]).localeCompare(String(b[tr('平台','플랫폼')]))||Number(b[tr('销售净额（含税）','순매출액(세금 포함)')])-Number(a[tr('销售净额（含税）','순매출액(세금 포함)')]));
  const wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(monthSheet),tr('月度汇总','월별 요약'));
  XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(platformSheet),tr('平台月度明细','플랫폼 월별 상세'));
  XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(productSheet),tr('产品月度排名','제품 월간 순위'));
  XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(detailRows),tr('平台产品明细','플랫폼 제품 명세'));
  const platformSheetNames={tmall:tr('天猫产品','티몰 제품'),jd:tr('京东产品','징둥 제품'),xhs:tr('小红书产品','샤오홍슈 제품'),douyin:tr('抖音产品','더우인 제품')};
  for(const platform of ['tmall','jd','xhs','douyin']){
   const rows=detailRows.filter(r=>r[tr('平台','플랫폼')]===platformNames[platform]);
   if(rows.length)XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows),platformSheetNames[platform]);
  }
  XLSX.writeFile(wb,'CIRACLE_'+(lang==='ko'?'온라인매출':'线上销售')+'_'+year+'_'+(cutoff?cutoff.slice(0,7):(lang==='ko'?'연간':'全年'))+'.xlsx');
 };
 return <main className="online-view-content">
  {error&&<div className="error">{error}</div>}
  <section className="panel online-filter-panel">
   <div className="panel-head"><div><h2>{tr('查询条件 / 查询期间','조회 조건 / 조회 기간')}</h2><p>{tr('按年度、月份切换；累计金额自动从当年1月汇总至所选月份','연도와 월을 선택하면 해당 연도 1월부터 선택 월까지 자동 누계됩니다.')}</p></div><span className="tag">{tr('数据实时读取','실시간 데이터')}</span></div>
   <div className="finance-month-tools">
    <label>{tr('年度','연도')}<select value={year} onChange={e=>{setYear(e.target.value);const next=months.filter(x=>x.period_start.slice(0,4)===e.target.value);setSelectedMonth(next[next.length-1]?.period_start||'');}}>{years.map(y=><option key={y} value={y}>{y}{lang==='ko'?'년':'年'}</option>)}</select></label>
    <label>{tr('截止月份','기준 월')}<select value={selectedMonth} onChange={e=>setSelectedMonth(e.target.value)}><option value="">{tr('全年累计','연간 누계')}</option>{yearMonths.map(x=><option key={x.period_start} value={x.period_start}>{x.period_start.slice(0,7)}</option>)}</select></label>
    <button className="secondary" type="button" onClick={()=>window.location.reload()}>{tr('刷新数据','데이터 새로고침')}</button>
    <button type="button" onClick={exportExcel} disabled={loading||!ytdMonths.length}>{tr('导出完整明细 Excel','전체 명세 Excel 다운로드')}</button>
   </div>
  </section>
  {loading?<div className="empty-panel compact">{tr('正在读取已确认的月度销售数据…','확정된 월별 매출 데이터를 불러오는 중…')}</div>:!ytdMonths.length?<div className="empty-panel">{tr('所选年度暂无月度销售数据。','선택한 연도에 월별 매출 데이터가 없습니다.')}</div>:<>
   <div className="metrics">
    <Metric label={tr("当月累计销售净额（含税）","당월 누계 순매출액(세금 포함)")} value={selected?'¥'+money(selected.net_amount):'¥'+money(ytd.net)} hint={selected?selected.period_start.slice(0,7)+' · 1日至最新上传日':tr('所选年度累计','선택 연도 누계')}/>
    <Metric label={tr("当月累计商品销量","당월 누계 상품 판매 수량")} value={selected?count(selected.sales_qty):count(ytd.qty)} hint={tr("按已确认日数据汇总，退款数量冲减","확정된 일별 데이터 기준, 환불 수량 차감")}/>
    <Metric label={tr("当月累计赠品数量","당월 누계 증정품 수량")} value={selected?count(selected.gift_qty):count(ytd.gifts)} hint={tr("赠品与付费销售分开统计","증정품과 유상 판매 별도 집계")}/>
    <Metric label={tr("最新上传日期","최신 업로드 날짜")} value={latestUploadedDate} hint={tr("仅统计已确认的日快照；从当月1日累计","확정된 일별 스냅샷만 집계 · 당월 1일부터 누계")}/>
   </div>
   <section className="panel"><div className="panel-head"><div><h2>{year}{tr('年 月度销售趋势（含税）','년 월별 매출 추이(세금 포함)')}</h2><p>{tr('销售净额 = 商品销售额 − 退款金额；特殊处理记录包含非商品排除、结算调整及未匹配记录','순매출액 = 상품 매출액 − 환불 금액. 규칙 처리 기록에는 비상품 제외, 정산 조정 및 미매핑 기록이 포함됩니다.')}</p></div><span className="tag">{ytdMonths.length}{tr('个月','개월')}</span></div>
    <div className="table-wrap"><table className="sales-table"><thead><tr><th>{tr('月份','월')}</th><th>{tr('商品销售额','상품 매출액')}</th><th>{tr('退款金额','환불 금액')}</th><th>{tr('销售净额','순매출액')}</th><th>{tr('销量','판매 수량')}</th><th>{tr('赠品','증정품')}</th><th>{tr('平台数','플랫폼 수')}</th><th>{tr('规则处理记录','규칙 처리 기록')}</th></tr></thead><tbody>{ytdMonths.map(r=><tr key={r.period_start} className={r.period_start===selectedMonth?'selected-row':''}><td><button className="table-link" type="button" onClick={()=>setSelectedMonth(r.period_start)}>{r.period_start.slice(0,7)}</button></td><td>¥{money(r.gross_amount)}</td><td>¥{money(r.refund_amount)}</td><td className="strong-cell">¥{money(r.net_amount)}</td><td>{count(r.sales_qty)}</td><td>{count(r.gift_qty)}</td><td>{r.platform_count}/4</td><td>{Number(r.exception_count||0)?count(r.exception_count):'—'}</td></tr>)}</tbody><tfoot><tr><th>{tr('累计','누계')}</th><th>¥{money(ytd.gross)}</th><th>¥{money(ytd.refunds)}</th><th className="strong-cell">¥{money(ytd.net)}</th><th>{count(ytd.qty)}</th><th>{count(ytd.gifts)}</th><th>{availablePlatformCount}/4</th><th>{ytd.exceptions?count(ytd.exceptions):'—'}</th></tr></tfoot></table></div>
   </section>
   <section className="panel"><div className="panel-head"><div><h2>{tr('平台表现','플랫폼 실적')} / {currentLabel}{tr('月累计','월 누계')}</h2><p>{tr('按当月1日至最新上传日累计；只读取已确认的日快照','당월 1일부터 최신 업로드일까지 누계 · 확정된 일별 스냅샷만 조회')}</p></div><span className="tag">{availablePlatformCount}/4{tr('个平台','개 플랫폼')}</span></div>
    {displayPlatforms.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>{tr('平台','플랫폼')}</th><th>{tr('商品销售额','상품 매출액')}</th><th>{tr('退款金额','환불 금액')}</th><th>{tr('销售净额','순매출액')}</th><th>{tr('销量','판매 수량')}</th><th>{tr('赠品','증정품')}</th><th>{tr('规则处理记录','규칙 처리 기록')}</th></tr></thead><tbody>{displayPlatforms.map(r=><tr key={r.platform}><td>{platformNames[r.platform]||r.platform}</td><td>¥{money(r.gross_amount??r.gross)}</td><td>¥{money(r.refund_amount??r.refunds)}</td><td className="strong-cell">¥{money(r.net_amount??r.net)}</td><td>{count(r.sales_qty??r.qty)}</td><td>{count(r.gift_qty??r.gifts)}</td><td>{Number((r.exception_count??r.exceptions)||0)?count(r.exception_count??r.exceptions):'—'}</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">{tr('暂无平台明细','플랫폼 상세 데이터가 없습니다.')}</div>}
   </section>
   <section className="panel"><div className="panel-head"><div><h2>{tr('产品销售排名','제품 판매 순위')} / {currentLabel}{tr('月累计','월 누계')}</h2><p>{tr('按当月1日至最新上传日汇总 · 按销售净额排序 · 退款冲减 · 赠品单列','당월 1일부터 최신 업로드일까지 집계 · 순매출액 순 정렬 · 환불 차감 · 증정품 별도 표시')}</p></div><span className="tag">{tr('前30项','상위 30개')}</span></div>
    {ranked.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>{tr('产品编码','제품 코드')}</th><th>{tr('产品名称','제품명')}</th><th>{tr('规格','규격')}</th><th>{tr('销量','판매 수량')}</th><th>{tr('赠品','증정품')}</th><th>{tr('销售净额','순매출액')}</th></tr></thead><tbody>{ranked.map(r=><tr key={r.code}><td>{r.code}</td><td>{productNameFor(r.code,r.name,lang)}</td><td>{r.spec||'—'}</td><td>{count(r.qty)}</td><td>{count(r.gifts)}</td><td className="strong-cell">¥{money(r.amount)}</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">{tr('暂无产品明细','제품 상세 데이터가 없습니다.')}</div>}
   </section>
   <p className="online-view-note">{tr('金额均为含税口径。线上平台数据仅用于渠道运营分析，不叠加到金蝶公司销售收入。规则处理记录包括按既定规则排除的非商品订单、非商品调整及未匹配记录，不等同于错误数量；未覆盖的日期也不会自动视为零销售。','금액은 모두 세금 포함 기준입니다. 온라인 플랫폼 데이터는 채널 운영 분석용이며 Kingdee 회사 매출에 합산하지 않습니다. 규칙 처리 기록에는 기존 규칙에 따른 비상품 주문 제외, 비상품 조정 및 미매핑 기록이 포함되며 오류 건수와 동일하지 않습니다. 데이터가 없는 날짜를 자동으로 매출 0으로 처리하지 않습니다.')}</p>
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
  const [kingdeeExport,setKingdeeExport]=useState(null);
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
      setPreview({batch,headers:parsed.headers,sheetName:parsed.sheet_name,result,comparison,archivedPeriod:{start:batch.period_start,end:batch.period_end}});
    }catch(ex){setPreviewErr((batch.file_name||batch.batch_name)+' 分析失败: '+(ex.message||String(ex)));}
    finally{setPreviewBusy('');}
  }
  async function commitPreview(){
    if(!preview||!canUpload||commitBusy)return;
    const {batch,result}=preview;
    if(!result.dailySnapshots?.length){setPreviewErr('没有可正式反映的有效日期数据。');return;}
    const confirmed=window.confirm(
      '将正式更新 '+platformNames[batch.source_platform]+' '+result.period_start+' 至 '+result.period_end+' 的日数据。\\n'+
      '该日期范围内同平台旧快照会被替换，不会与旧批次重复相加；周报、月报、年报和产品排名将自动刷新。\\n\\n是否继续？'
    );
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
      // 相同文件允许重新上传；正式确认时由 commit_platform_daily_snapshots 按平台+日期范围原子替换旧快照。
      const parsed=await parsePlatformFile(file,platform);
      const sheetName=parsed.sheet_name;
      const fields=suggestFields(platform,parsed.headers);
      const rows=parsed.rows;
      const dates=rows.map(row=>dateKey(row[fields.date])||null);
      const validDates=dates.filter(Boolean).sort();
      const dateExceptions=rows.map((row,index)=>({row,date:dates[index],index})).filter(x=>!x.date&&Object.values(x.row).some(v=>String(v??'').trim())).map(x=>({source_row_number:Number(x.row.__source_row)||x.index+2,reason:fields.date?'date_parse_failed':'date_column_missing',value:fields.date?String(x.row[fields.date]??'').slice(0,80):null}));
      const dateInfo={header:fields.date||'',header_found:Boolean(fields.date),dates,period_start:validDates[0]||null,period_end:validDates[validDates.length-1]||null,valid_count:validDates.length,exception_count:dateExceptions.length,exceptions:dateExceptions.slice(0,200)};
      const clean=rows.map((r)=>Object.fromEntries(Object.entries(r).map(([k,v])=>[String(k).replace(/^\uFEFF/,'').trim(),v instanceof Date?v.toISOString():v])));
      const path='raw/'+session.user.id+'/'+crypto.randomUUID()+'.'+sha+'.v4.'+ext;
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
      const {data:mappingRows,error:mappingError}=await supabase.from('platform_mappings').select('platform,external_key,mapping_json').limit(5000);
      if(mappingError)throw mappingError;
      const previewResult=previewPlatformImport(platform,parsed.rows,parsed.headers,buildMappingOverrides(mappingRows||[]));
      if(!previewResult.ok)throw new Error('原始数据已归档，但金蝶明细生成失败：'+(previewResult.error||'字段识别失败')+'。请在待处理批次中检查。');
      // 同一张金蝶销售明细中分行列示销售、退款、赠品，避免把赠品数量混入销售单价。
      // import-engine 已按平台规则把京东/小红书/抖音退款数量计为负数；
      // 天猫目前仅有已确认的退款金额字段，不臆造退款数量。
      const salesRows=[];
      for(const x of (previewResult.sales||[])){
        const grossQty=Number(x.grossQty??Math.max(Number(x.qty||0),0));
        const refundQty=Number(x.qty||0)-grossQty;
        const amount=Number(x.amount||0);
        const refundAmount=Math.abs(Number(x.refund||0));
        if(grossQty!==0||amount!==0){
          salesRows.push({'商品编码':x.code,'商品名称':x.name,'规格型号':x.spec,'数量':grossQty,'销售单价':grossQty?Number((amount/grossQty).toFixed(6)):0,'销售金额（含税）':Number(amount.toFixed(2))});
        }
        if(refundQty<0||refundAmount>0){
          const refundLineAmount=-refundAmount;
          salesRows.push({'商品编码':x.code,'商品名称':x.name,'规格型号':x.spec,'数量':refundQty,'销售单价':refundQty?Number((refundLineAmount/refundQty).toFixed(6)):0,'销售金额（含税）':Number(refundLineAmount.toFixed(2))});
        }
      }
      for(const x of (previewResult.gifts||[])){
        const qty=Number(x.qty||0);
        if(qty!==0)salesRows.push({'商品编码':x.code,'商品名称':x.name,'规格型号':x.spec,'数量':qty,'销售单价':0,'销售金额（含税）':0});
      }
      const exceptionRows=(previewResult.exceptions||[]).map(x=>({'异常类型':x.severity,'原因':x.reason,'原始外部编码':x.raw?.__external_key||'','原始行号':x.raw?.__source_row||'','原始商品名称':x.raw?.商品名称||x.raw?.商品标题||''}));
      const wb=XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(salesRows),'金蝶销售明细');
      XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(exceptionRows),'异常记录');
      const exportBlob=new Blob([XLSX.write(wb,{bookType:'xlsx',type:'array'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
      const exportUrl=URL.createObjectURL(exportBlob);
      setKingdeeExport({url:exportUrl,name:'CIRACLE_金蝶销售明细_'+platform+'_'+(dateInfo.period_start||'')+'_'+(dateInfo.period_end||'')+'.xlsx',salesCount:salesRows.length,giftCount:(previewResult.gifts||[]).length,exceptionCount:exceptionRows.length,periodStart:dateInfo.period_start,periodEnd:dateInfo.period_end});
      setMessage('上传成功：已归档 '+clean.length.toLocaleString('zh-CN')+' 行原始数据，并按平台原始含税金额生成金蝶产品明细（税额由金蝶自动计算）。金蝶明细已分行列示销售、退款和赠品，共 '+salesRows.length+' 行，异常 '+exceptionRows.length+' 项。该批次尚未进入销售报表，需在下方预览确认后正式反映。');
      setFile(null);
      e.target.reset();
      await loadRecent();
    }catch(ex){setErr(ex.message||'上传失败，请检查文件格式和数据权限。');}
    finally{setBusy(false);}
  }
  return <section className="panel upload-panel">
    <div className="panel-head"><div><h2>平台销售数据导入</h2><p>上传天猫、京东、抖音及小红书原始销售数据</p></div><span className="tag">原始数据归档</span></div>
    {!canUpload && <div className="error">当前账户无法上传。</div>}
    <form onSubmit={doUpload} className="upload-form">
      <div className="upload-grid upload-grid-single">
        <label>销售平台<select value={platform} onChange={e=>setPlatform(e.target.value)}><option value="tmall">天猫（账期）</option><option value="jd">京东（结算时间）</option><option value="douyin">抖音（结算时间）</option><option value="xhs">小红书（结算时间）</option></select></label>
      </div>
      <label className="file-pick">选择 Excel / CSV 文件<input type="file" accept=".xlsx,.xls,.csv" onChange={e=>setFile(e.target.files?.[0]||null)} required/><small>{file?file.name+' · '+(file.size/1024/1024).toFixed(2)+' MB':'支持 XLSX、XLS、CSV，最大 50MB；读取首个工作表并自动识别平台日期'}</small></label>
      <div className="upload-note"><b>数据覆盖规则</b><span>允许重复上传（包括内容完全相同的文件）。同一平台再次导入相同日期范围并在下方确认后，将按「平台＋日期」替换旧日快照，不与旧数据重复累加；统计日期自动读取天猫「账期」或其他平台「结算时间」，无法识别的日期记录为异常。</span></div>
      <button type="submit" disabled={busy||!canUpload}>{busy?'正在上传并归档…':'上传并保存原始数据'}</button>
    </form>
    {message&&<div className="success">{message}</div>}{err&&<div className="error">{err}</div>}
    {kingdeeExport&&<div className="success kingdee-export-ready"><b>金蝶导入明细已生成（平台原始含税金额）</b><span>{kingdeeExport.periodStart} 至 {kingdeeExport.periodEnd} · 销售/退款/赠品 {kingdeeExport.salesCount} 行 · 异常 {kingdeeExport.exceptionCount} 项</span><a className="download-link" href={kingdeeExport.url} download={kingdeeExport.name}>下载金蝶销售明细 Excel</a></div>}
    <div className="recent-head"><h3>最近上传记录</h3><button type="button" className="secondary" onClick={loadRecent}>刷新</button></div>
    {recent.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>文件名</th><th>平台</th><th>统计期间</th><th>状态</th><th>上传时间</th><th>操作</th></tr></thead><tbody>{recent.map(r=><tr key={r.id}><td>{r.file_name}</td><td>{platformNames[r.source_platform]||r.source_platform}</td><td>{r.reporting_period_start||'-'} 至 {r.reporting_period_end||'-'}</td><td>{r.status}{r.batch_status?' / '+r.batch_status:''}</td><td>{new Date(r.uploaded_at).toLocaleString('zh-CN')}</td><td>{canDelete&&r.batch_id&&['pending','failed'].includes(r.batch_status)?<button type="button" className="danger-button" disabled={Boolean(deletingId)} onClick={()=>deleteUpload(r)}>{deletingId===r.batch_id?'删除中…':'删除'}</button>:<span className="muted">{r.batch_status==='committed'?'已正式反映，不可删除':'—'}</span>}</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">暂无上传记录</div>}
    <section className="pending-review">
      <div className="recent-head"><div><h3>待处理原始批次</h3><small>按已完成的周报系统同一套列识别、商品映射及交易分类规则进行数据预览；此操作不会修改原始记录或确认报表。</small></div><button type="button" className="secondary" onClick={loadPending}>刷新</button></div>
      {pending.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>原始文件</th><th>平台</th><th>归档期间</th><th>行数</th><th>操作</th></tr></thead><tbody>{pending.map(batch=><tr key={batch.id}><td>{batch.file_name||batch.batch_name}</td><td>{platformNames[batch.source_platform]||batch.source_platform}</td><td>{batch.period_start||'未识别'} 至 {batch.period_end||'未识别'}</td><td>{count(batch.row_count)}</td><td><div className="row-actions"><button type="button" className="secondary" disabled={Boolean(previewBusy)||Boolean(deletingId)} onClick={()=>previewBatch(batch)}>{previewBusy===batch.id?'正在分析…':'旧系统规则预览'}</button>{canDelete&&<button type="button" className="danger-button" disabled={Boolean(deletingId)} onClick={()=>deleteUpload(batch)}>{deletingId===batch.id?'删除中…':'删除'}</button>}</div></td></tr>)}</tbody></table></div>:<div className="empty-panel compact">当前没有待处理的原始批次。</div>}
      {previewErr&&<div className="error">{previewErr}</div>}
      {preview&&<div className="preview-result"><div className="recent-head"><div><h3>分析预览 · {platformNames[preview.batch.source_platform]}</h3><small>{preview.batch.file_name||preview.batch.batch_name} · 工作表：{preview.sheetName} · {preview.result.period_start} 至 {preview.result.period_end}</small></div><span className="tag">数据预览</span></div><div className="metrics"><Metric label="商品销售额" value={'¥'+money(preview.result.totals.amount)} hint="原始销售金额"/><Metric label="退款金额" value={'¥'+money(preview.result.totals.refunds)} hint="按平台规则识别"/><Metric label="销售净额" value={'¥'+money(preview.result.totals.adjusted)} hint="销售额扣除退款"/><Metric label="商品数量" value={count(preview.result.totals.qty)} hint="按组件系数换算"/></div><div className="metrics secondary-metrics"><Metric label="赠品数量" value={count(preview.result.totals.gifts)} hint="单独统计，不计入商品销量"/><Metric label="其他结算调整" value={'¥'+money(preview.result.totals.adjustments)} hint="不并入商品销售"/><Metric label="有效日期行" value={count(preview.result.valid_date_rows)} hint={'日期异常 '+count(preview.result.date_exception_count)+' 行'}/><Metric label="待核查记录" value={count(preview.result.exceptions.length)} hint={Object.entries(preview.result.exception_counts).map(([k,v])=>k+' '+v).join(' · ')||'无异常'}/></div><div className="upload-note"><b>识别字段</b><span>{Object.entries(preview.result.fields).map(([k,v])=>k+'：'+(v||'未识别')).join(' ｜ ')}</span></div>{preview.comparison&&<div className="comparison-warning"><b>该期间已有历史月报。本次正式反映后，将以当前原始文件替换对应平台和日期范围的日快照，不会重复累加旧批次。</b><p>历史月报：{preview.comparison.report.id} · {preview.comparison.report.week_start} 至 {preview.comparison.report.week_end}；正式反映后月报及年度累计自动重算。</p><div className="table-wrap"><table className="sales-table"><thead><tr><th>指标</th><th>当前确认月报</th><th>本次原始文件</th><th>差异</th></tr></thead><tbody>{[['amount','商品销售额'],['refunds','退款金额'],['adjusted','销售净额'],['qty','商品数量'],['gifts','赠品数量']].map(([k,label])=><tr key={k}><td>{label}</td><td>{k==='qty'||k==='gifts'?count(preview.comparison.existing[k]):'¥'+money(preview.comparison.existing[k])}</td><td>{k==='qty'||k==='gifts'?count(preview.result.totals[k]):'¥'+money(preview.result.totals[k])}</td><td>{k==='qty'||k==='gifts'?count(preview.comparison.difference[k]):'¥'+money(preview.comparison.difference[k])}</td></tr>)}</tbody></table></div></div>}{preview.archivedPeriod.start&&preview.result.period_start!==preview.archivedPeriod.start&&<div className="error">归档期间与原始交易日期不一致：归档 {preview.archivedPeriod.start} 至 {preview.archivedPeriod.end}；实际 {preview.result.period_start} 至 {preview.result.period_end}。请以原始交易日期为准。</div>}{preview.result.exceptions.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>类型</th><th>处理说明</th><th>原始行 / 外部编码</th></tr></thead><tbody>{preview.result.exceptions.slice(0,30).map((x,i)=><tr key={i}><td>{x.severity}</td><td>{x.reason}</td><td>{x.raw?.__source_row||x.raw?.__external_key||'-'}</td></tr>)}</tbody></table>{preview.result.exceptions.length>30&&<small>前 30 条 / 共 {preview.result.exceptions.length} 条</small>}</div>:<div className="success">没有发现待核查记录。</div>}<div className="upload-note"><b>正式反映规则</b><span>同一平台、同一自然日只保留一份数据；本次文件覆盖其实际日期范围，历史重叠批次不再重复相加。</span></div>{commitMessage&&<div className="success">{commitMessage}</div>}{canUpload&&<div className="preview-actions">{(preview.result.exceptions.length>0||preview.result.date_exception_count>0)&&<div className={preview.result.date_exception_count>0||blockingPreviewIssues.length>0?'error':'upload-note'}>{preview.result.date_exception_count>0?'存在 '+preview.result.date_exception_count+' 行日期异常，需先修正日期后才能正式反映。':'存在 '+preview.result.exceptions.length+' 条规则处理/待核查记录。未映射商品将暂不计入销售额和销量，但已识别的商品销售与赠品可以先正式反映；异常明细会保留，后续补充映射后可重新上传更新。'}</div>}<button type="button" disabled={commitBusy||!preview.result.dailySnapshots.length||blockingPreviewIssues.length>0||preview.result.date_exception_count>0} onClick={commitPreview}>{commitBusy?'正在正式反映…':'确认并更新正式报表'}</button></div>}</div>}
    </section>
  </section>;
}






function FinanceRawUpload({supabase,session,canEdit,onUploaded}) {
 const [file,setFile]=useState(null),[docType,setDocType]=useState('profit_statement');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const types={profit_statement:'金蝶销售利润表',inventory_balance:'商品库存余额表'};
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
  if(!['profit_statement','inventory_balance'].includes(docType)){setError('销售明细表和科目余额表已停用；请使用金蝶销售利润表。');return;}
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
   if(docType==='inventory_balance'&&managementParsed?.as_of_date){detectedStart=managementParsed.as_of_date;detectedEnd=managementParsed.as_of_date;}

   const path='finance-raw/'+session.user.id+'/'+sha+'.v1.'+ext;
   const {error:storageError}=await supabase.storage.from('ciracle-private-files').upload(path,file,{contentType:file.type||'application/octet-stream',upsert:false});
   if(storageError)throw storageError;
   const {data:source,error:sourceError}=await supabase.from('source_files').insert({
    file_name:file.name,storage_path:path,source_platform:null,reporting_period_start:detectedStart,reporting_period_end:detectedEnd,
    uploaded_by:session.user.id,status:'uploaded',
    metadata:{sha256:sha,parser_version:2,source_kind:'finance',finance_document_type:docType,finance_document_label:types[docType],detected_period_start:detectedStart,detected_period_end:detectedEnd,detected_months:detectedMonths,detected_date_count:detectedDays.length,file_size:file.size,sheet_names:workbook.SheetNames,sheet_row_counts:sheetRows.map(x=>({sheet:x.name,row_count:x.rows.length})),source_row_count:totalRows,period_detection:'source_data_only',upload_stage:'raw_archive'}
   }).select('id,uploaded_at').single();
   if(sourceError)throw sourceError;
   const insertVersionedFinanceItems=async({items,sourceType,months,sourceId,sourceUploadedAt,refPrefix})=>{
    const monthList=[...new Set(months||[])];
    const {data:existing,error:existingError}=await supabase.from('finance_monthly_items').select('month_start,source_file_id').in('month_start',monthList).eq('source_type',sourceType).like('source_row_ref',refPrefix+'%').neq('record_status','excluded');
    if(existingError)throw existingError;
    const existingFileIds=[...new Set((existing||[]).map(x=>x.source_file_id).filter(Boolean))];
    let fileVersions=[];
    if(existingFileIds.length){
     const {data,error}=await supabase.from('source_files').select('id,uploaded_at').in('id',existingFileIds);
     if(error)throw error;
     fileVersions=data||[];
    }
    const versionById=new Map(fileVersions.map(x=>[x.id,Date.parse(x.uploaded_at||'')||0]));
    const incomingVersion=Date.parse(sourceUploadedAt||'')||0;
    const newerMonths=new Set((existing||[]).filter(x=>x.source_file_id&&((versionById.get(x.source_file_id)||0)>incomingVersion)).map(x=>x.month_start));
    const prepared=items.map(x=>({...x,record_status:newerMonths.has(x.month_start)?'superseded':'unreviewed'}));
    const {error:insertError}=await supabase.from('finance_monthly_items').insert(prepared);
    if(insertError)throw insertError;
    for(const monthStart of monthList){
     if(newerMonths.has(monthStart))continue;
     const {error:updateError}=await supabase.from('finance_monthly_items').update({record_status:'superseded'}).eq('month_start',monthStart).eq('source_type',sourceType).like('source_row_ref',refPrefix+'%').neq('source_file_id',sourceId).neq('record_status','excluded');
     if(updateError)throw updateError;
    }
    return {newerMonths:[...newerMonths]};
   };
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
    const versioning=await insertVersionedFinanceItems({items:financeItems,sourceType:'official_statement',months:parsedMonths,sourceId:source.id,sourceUploadedAt:source.uploaded_at,refPrefix:'official_statement|'});
    await supabase.from('import_batches').update({status:'committed',period_start:parsedMonths[0],period_end:endOfMonth(parsedMonths[parsedMonths.length-1]),accepted_count:financeItems.length,rejected_count:parsed.issues.length,validation_report:{stage:'official_statement_parsed',detected_period:parsed.period,parsed_months:parsedMonths,parsed_items:financeItems.length,checks:parsed.checks,account_totals:parsed.accountTotals,account_ytd_totals:parsed.accountYtdTotals,comparisons:parsed.comparisons,issues:parsed.issues,note:'会计期间从科目余额表表头读取；本期发生额按借方减贷方归属该期；本年累计发生额另存为年初至该期的累计参考，不重复计入月度损益。'}}).eq('id',batch.id);
    setMessage('已归档并解析科目余额表：自动识别会计期间 '+parsed.period+'，提取 '+financeItems.length+' 条确认金额数据。');
   }else{
    const parsed=managementParsed;
    if(docType==='inventory_balance'){
     if(!parsed.as_of_date||!parsed.inventoryRows?.length)throw new Error('库存原始文件已归档，但未识别到有效盘点日期或商品明细。'+(parsed.issues.length?' '+parsed.issues.join('；'):''));
     const inventoryItems=parsed.inventoryRows.map(item=>({
      as_of_date:parsed.as_of_date,product_code:item.product_code,product_name:item.product_name,
      closing_qty:item.closing_qty,unit_cost:item.unit_cost,inventory_value:item.inventory_value,
      source_file_name:file.name,source_file_id:source.id,uploaded_by:session.user.id
     }));
     const {error:inventoryError}=await supabase.from('inventory_balances').upsert(inventoryItems,{onConflict:'as_of_date,product_code_normalized'});
     if(inventoryError)throw inventoryError;
     await supabase.from('source_files').update({reporting_period_start:parsed.as_of_date,reporting_period_end:parsed.as_of_date}).eq('id',source.id);
     await supabase.from('import_batches').update({
      status:'committed',period_start:parsed.as_of_date,period_end:parsed.as_of_date,
      accepted_count:inventoryItems.length,rejected_count:parsed.issues.length,
      validation_report:{stage:'inventory_snapshot_committed',document_type:docType,as_of_date:parsed.as_of_date,parsed_items:inventoryItems.length,issues:parsed.issues,note:'库存快照已写入 inventory_balances；不计入当月损益。'}
     }).eq('id',batch.id);
     setMessage('商品库存余额表已归档并写入库存分析：盘点日 '+parsed.as_of_date+'，商品/物料 '+inventoryItems.length+' 项。库存余额不计入当月损益。'+(parsed.issues.length?' 待检查：'+parsed.issues.join('；'):''));
    }else{
     if(!parsed.items.length)throw new Error('原始文件已归档，但未能从销售日期/单据日期识别有效经营数据。'+(parsed.issues.length?' '+parsed.issues.join('；'):''));
     const sourceType='raw_data';
     const financeItems=parsed.items.map(item=>({month_start:item.month_start,category:item.category,item_name:item.item_name,amount:item.amount,amount_basis:item.amount_basis,source_type:sourceType,source_file_id:source.id,source_row_ref:'finance|'+docType+'|'+item.source_row_ref,source_period_start:item.source_period_start,source_period_end:item.source_period_end,record_status:'unreviewed',notes:'依据原始单据日期自动归属月份；不使用手动月份或文件名。文件类型：'+docType,created_by:session.user.id}));
     const versioning=await insertVersionedFinanceItems({items:financeItems,sourceType,months:parsed.months,sourceId:source.id,sourceUploadedAt:source.uploaded_at,refPrefix:'finance|'+docType+'|'});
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
  <div className="panel-head"><div><h2>财务经营资料导入</h2><p>上传金蝶销售利润表及商品库存余额表，系统自动识别单据日期与所属期间。</p></div><span className="tag">原始资料归档</span></div>
  <form className="upload-form" onSubmit={upload}>
   <div className="upload-grid finance-upload-grid">
    <label>资料类型<select value={docType} onChange={e=>setDocType(e.target.value)}>{Object.entries(types).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
   </div>
   <label className="file-pick">选择财务 Excel / CSV 文件<input type="file" accept=".xlsx,.xls,.csv" onChange={e=>setFile(e.target.files?.[0]||null)} required/><small>{file?file.name+' · '+(file.size/1024/1024).toFixed(2)+' MB':'支持多工作表 XLSX、XLS、CSV，最大 50MB'}</small></label>
   <div className="upload-note"><b>自动识别规则</b><span>销售利润表逐行读取单据日期，跨月文件自动拆分；库存表仅在原始数据含日期时归属期间。相同月份如已存在上传时间更新的文件，较早文件只归档、不覆盖最新数据。无法识别的期间会提示，不根据文件名或上传时间猜测。</span></div>
   <button type="submit" disabled={busy||!canEdit}>{busy?'正在归档并识别期间…':'上传并解析经营数据'}</button>
   {!canEdit&&<small>当前账户无法上传财务资料。</small>}
  </form>
  {message&&<div className="success">{message}</div>}{error&&<div className="error">{error}</div>}
 </section>;
}

function calculateManagementPnl(rows) {
 const active=(rows||[]).filter(x=>['raw_data','official_statement','manual_statement'].includes(x.source_type)&&x.record_status!=='excluded'&&x.record_status!=='superseded');
 const docType=x=>String(x.source_row_ref||'').split('|')[1]||'';
 const rawRows=active.filter(x=>x.source_type==='raw_data');
 const docs=new Set(rawRows.map(docType));
 const sumRaw=(category,basis,types)=>rawRows.filter(x=>x.category===category&&x.amount_basis===basis&&(!types||types.includes(docType(x)))).reduce((n,x)=>n+Number(x.amount||0),0);
 const sumAccount=(category)=>active.filter(x=>x.source_type==='official_statement'&&x.category===category&&x.amount_basis==='official_ex_vat'&&String(x.source_row_ref||'').endsWith('|period_total')).reduce((n,x)=>n+Number(x.amount||0),0);
 const revenue=sumRaw('internal_check_revenue','ex_vat',['profit_statement']);
 const cogs=sumRaw('product_cost','ex_vat',['profit_statement']);
 const salesExpense=sumAccount('sales_expense_total');
 const adminExpense=sumAccount('admin_expense_total');
 const financeCost=sumAccount('finance_cost_total');
 const manualExpenseMode=false;
 const manualExpenseTotal=0;
 const operatingExpenses=salesExpense+adminExpense+financeCost;
 const salesVat=null;
 const hasRevenue=docs.has('profit_statement')&&rawRows.some(x=>x.category==='internal_check_revenue'&&docType(x)==='profit_statement');
 const hasCogs=docs.has('profit_statement')&&rawRows.some(x=>x.category==='product_cost'&&docType(x)==='profit_statement');
 const officialParentRows=active.filter(x=>x.source_type==='official_statement'&&String(x.source_row_ref||'').endsWith('|period_total'));
 const hasSalesExpense=officialParentRows.some(x=>x.category==='sales_expense_total');
 const hasAdminExpense=officialParentRows.some(x=>x.category==='admin_expense_total');
 const hasFinanceCost=officialParentRows.some(x=>x.category==='finance_cost_total');
 const hasExpenses=hasSalesExpense&&hasAdminExpense&&hasFinanceCost;
 const missing=[];
 if(!hasRevenue) missing.push('金蝶销售利润表（销售收入）');
 if(!hasCogs) missing.push('金蝶销售利润表（产品成本）');
 if(!hasExpenses) missing.push('已确认的月度费用总额');
 const complete=hasRevenue&&hasCogs&&hasExpenses;
 const grossProfit=hasRevenue&&hasCogs?revenue-cogs:null;
 const operatingProfit=complete?revenue-cogs-salesExpense-adminExpense-financeCost:null;
 const profitBeforeTax=null;
 const netProfit=null;
 return {revenue,cogs,expenseBreakdown:{sales_expense_total:salesExpense,admin_expense_total:adminExpense,finance_cost_total:financeCost},operatingExpenses,salesExpense,adminExpense,financeCost,manualExpenseMode,manualExpenseTotal,incomeTax:null,salesVat,grossProfit,operatingProfitBeforeFinance:null,operatingProfit,profitBeforeTax,netProfit,complete,missing,months:[...new Set(active.map(x=>x.month_start))].sort(),docs:[...docs]};
}

function PlatformCostsDashboard({supabase}) {
 const [rows,setRows]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [selectedYear,setSelectedYear]=useState('2026');
 async function load(){
  setLoading(true);setError('');
  const {data,error}=await supabase.rpc('get_platform_expense_items');
  if(error)setError(error.message);else setRows(data||[]);
  setLoading(false);
 }
 useEffect(()=>{load();},[]);
 const platformOf=(row)=>row.platform||'';
 const classify=(row)=>row.expense_type||'其他平台费用';
 const platforms=['天猫','京东','小红书','抖音'];
 const years=[...new Set(rows.map(x=>String(x.month_start||'').slice(0,4)).filter(y=>/^20\d{2}$/.test(y)))].sort();
 const visibleRows=rows.filter(x=>platforms.includes(platformOf(x))&&String(x.month_start||'').slice(0,4)===selectedYear);
 const categories=[...new Set(visibleRows.map(x=>x.expense_type||'其他平台费用'))].sort();
 const total=visibleRows.reduce((n,x)=>n+Number(x.amount||0),0);
 const months=[...new Set(visibleRows.map(x=>x.month_start))].sort();
 const pending=visibleRows.filter(x=>x.record_status==='unreviewed').length;
 const platformSummary=platforms.map(platform=>{
  const list=visibleRows.filter(x=>platformOf(x)===platform);
  const byCategory=Object.fromEntries(categories.map(category=>[category,list.filter(x=>classify(x)===category).reduce((n,x)=>n+Number(x.amount||0),0)]));
  return {platform,total:list.reduce((n,x)=>n+Number(x.amount||0),0),count:list.length,...byCategory};
 }).filter(x=>x.count>0);
 const monthlyPlatform=months.map(month=>{
  const list=visibleRows.filter(x=>x.month_start===month);
  return {month,...Object.fromEntries(platforms.map(platform=>[platform,list.filter(x=>platformOf(x)===platform).reduce((n,x)=>n+Number(x.amount||0),0)])),total:list.reduce((n,x)=>n+Number(x.amount||0),0)};
 });
 return <div className="finance-dashboard">
  <div className="section-head"><div><h2>平台费用明细</h2><p>统一读取平台费用数据视图，按年度及平台分类展示，不包含未分配平台。</p></div><div className="section-actions"><select value={selectedYear} onChange={e=>setSelectedYear(e.target.value)} aria-label="选择年度">{years.map(y=><option key={y} value={y}>{y}年</option>)}{!years.includes(selectedYear)&&<option value={selectedYear}>{selectedYear}年</option>}</select><button className="secondary" type="button" onClick={load}>刷新数据</button></div></div>
  {error&&<div className="error">{error}</div>}
  {loading?<div className="empty-panel compact">正在读取平台费用…</div>:<>
   <div className="metrics">
    <Metric label="已录入费用明细（不含税）" value={'¥'+money(total)} hint="统一口径：平台自动扣款 + 广告投入 + 达人费用，已去除重复项目"/>
    <Metric label="覆盖月份" value={months.length+' 个月'} hint={months.length?months[0].slice(0,7)+' 至 '+months[months.length-1].slice(0,7)+' · '+selectedYear+'年度':'暂无数据'}/>
    <Metric label="待核对明细" value={count(pending)} hint="核对完成前不标记为最终确认"/>
   </div>
   <section className="panel"><div className="panel-head"><div><h2>四个平台费用汇总</h2><p>费用分类直接采用统一视图字段；广告、自动扣款、服务费、达人佣金及退款调整分开呈现。</p></div></div>
    {platformSummary.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>平台</th>{categories.map(c=><th key={c}>{c}</th>)}<th>合计</th><th>明细数</th></tr></thead><tbody>
     {platformSummary.map(p=><tr key={p.platform}><td>{p.platform}</td>{categories.map(c=><td key={c}>{p[c]?'¥'+money(p[c]):'—'}</td>)}<td className="strong-cell">¥{money(p.total)}</td><td>{count(p.count)}</td></tr>)}
    </tbody><tfoot><tr><th>合计</th>{categories.map(c=><th key={c}>¥{money(platformSummary.reduce((n,p)=>n+Number(p[c]||0),0))}</th>)}<th>¥{money(total)}</th><th>{count(visibleRows.length)}</th></tr></tfoot></table></div>:<div className="empty-panel compact">暂无平台费用明细。</div>}
    <div className="upload-note"><b>分类说明</b><span>平台自动扣款按平台结算/账户流水记录；广告投入及达人合作按单独投放表；已在自动流水中出现的达人佣金、千帆及聚光费用不重复累计。</span></div>
   </section>
   <section className="panel"><div className="panel-head"><div><h2>月度平台费用趋势</h2><p>单位：RMB，不含税。空白表示该月未录入，不代表金额为零。</p></div></div>
    {monthlyPlatform.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>月份</th>{platforms.map(p=><th key={p}>{p}</th>)}<th>合计</th></tr></thead><tbody>{monthlyPlatform.map(row=><tr key={row.month}><td>{row.month.slice(0,7)}</td>{platforms.map(p=><td key={p}>{row[p]?'¥'+money(row[p]):'—'}</td>)}<td className="strong-cell">¥{money(row.total)}</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">暂无月度数据。</div>}
   </section>
   <section className="panel"><div className="panel-head"><div><h2>费用明细及核对状态</h2><p>保留原项目名称，并显示所属平台与费用类别。</p></div></div>
    <div className="table-wrap"><table className="sales-table"><thead><tr><th>月份</th><th>平台</th><th>费用项目</th><th>分类</th><th>金额（不含税）</th><th>状态</th></tr></thead><tbody>
     {visibleRows.map((row,i)=><tr key={row.source_row_ref+'|'+row.month_start+'|'+i}><td>{row.month_start.slice(0,7)}</td><td>{platformOf(row)}</td><td>{row.item_name}</td><td>{classify(row)}</td><td>¥{money(row.amount)}</td><td><span className="tag">{row.record_status==='reconciled'?'已核对':row.record_status==='unreviewed'?'待核对':row.record_status}</span></td></tr>)}
    </tbody></table></div>
   </section>
   <section className="panel"><div className="panel-head"><div><h2>自动扣款与重复排除规则</h2><p>自动扣款已纳入同一费用视图，不再作为待接入项目。</p></div></div>
    <div className="upload-note"><b>统一口径</b><span>天猫按账单月份扣费合计；京东按结算月份及结算项目汇总，退款/退回保留负数调整；抖音按结算时间的支出合计组成项汇总（达人佣金已包含）；小红书只计消费扣款，不计充值。人工投放表中与自动流水重复的项目已标记为新版替代，不再累计。</span></div>
   </section>
   <section className="panel"><div className="panel-head"><div><h2>统计口径</h2><p>平台费用与公司损益分开呈现，避免重复扣减。</p></div></div>
    <div className="upload-note"><b>金额处理</b><span>一般平台费用按已确认的6%税率换算为不含税；天猫与抖音客服按每个平台每月不含税¥1,000统一计入，不再二次扣税；缺少当月人工记录时由统一视图自动补齐。当前明细仅作平台费用分析，不重复计入公司损益费用合计。</span></div>
   </section>
  </>}
 </div>;
}
function FinanceDashboard({supabase,session,membership}) {
 const [items,setItems]=useState([]),[checks,setChecks]=useState([]),[monthly,setMonthly]=useState([]),[sources,setSources]=useState([]),[platformCostItems,setPlatformCostItems]=useState([]);
 const [month,setMonth]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[loading,setLoading]=useState(true),[reprocessing,setReprocessing]=useState('');
 const canEdit=['admin','editor'].includes(membership?.role);
 const categoryNames={revenue:'销售收入',product_cost:'产品成本',logistics:'物流费用',marketing:'营销费用',sales_service:'销售服务费',other_sales:'样品及其他销售费用',reimbursement:'报销费用',testing_filing:'检测及备案',payroll_insurance:'工资与社保',other:'其他费用',sales_expense_total:'销售费用合计',admin_expense_total:'管理费用合计',finance_cost_total:'财务费用合计',tax:'税费',sales_vat:'销项增值税（不作为费用扣减）',tax_surcharge:'税金及附加',income_tax:'所得税',tax_liability:'应交税费余额（非损益）',finance_cost:'财务费用',internal_check_revenue:'销售利润表收入核对值',inventory_balance:'库存余额（资产存量）',adjustment:'调整项',official_check_product_cost:'财务报表核对·产品成本',official_check_tax:'财务报表核对·税金及附加',official_check_sales_expense_total:'财务报表核对·销售费用合计',official_check_admin_expense_total:'财务报表核对·管理费用合计',official_check_finance_cost_total:'财务报表核对·财务费用合计',official_check_operating_profit:'财务报表核对·营业利润',official_check_profit_before_tax:'财务报表核对·利润总额',official_check_income_tax:'财务报表核对·所得税',official_check_net_profit:'财务报表核对·净利润'};
 const sourceNames={raw_data:'内部原始数据',manual_statement:'费用手动汇总表（已启用）',official_statement:'财务报表数据',derived:'系统计算'};
 const statusNames={unreviewed:'待核对',reconciled:'已核对',superseded:'已被新版替代',excluded:'已排除'};
 const checkNames={pending:'待核对',matched:'一致',raw_selected:'采用原始数据',manual_selected:'采用手动值',needs_review:'需复核'};
 async function load(){
  setLoading(true);setError('');
  const [i,c,m,s,pc]=await Promise.all([
   supabase.from('finance_monthly_items').select('id,month_start,category,item_name,amount,amount_basis,source_type,source_file_id,source_row_ref,source_period_start,source_period_end,record_status,notes,created_at').order('month_start',{ascending:false}).limit(10000),
   supabase.from('finance_reconciliations').select('id,month_start,metric_key,metric_label,raw_value,manual_value,selected_value,selected_source,difference,reconciliation_status,explanation,raw_source_file_id,manual_source_file_id').order('month_start',{ascending:false}).limit(5000),
   supabase.from('finance_monthly').select('month_start,revenue_ex_vat,product_cogs,marketing_expense,payroll_expense,logistics_expense,other_expense,operating_profit,status,source_file_name,notes').order('month_start',{ascending:false}).limit(120),
   supabase.from('source_files').select('id,file_name,storage_path,source_platform,reporting_period_start,reporting_period_end,status,uploaded_at,metadata').neq('status','archived').order('uploaded_at',{ascending:false}).limit(100),
   supabase.rpc('get_platform_expense_items')
  ]);
  const failed=[i.error,c.error,m.error,s.error,pc.error].filter(Boolean);
  if(failed.length){setError(failed.map(x=>x.message).join(' · '));setLoading(false);return;}
  const nextItems=i.data||[],nextChecks=c.data||[],nextMonthly=m.data||[],nextSources=s.data||[];
  setItems(nextItems);setChecks(nextChecks);setMonthly(nextMonthly);setSources(nextSources);setPlatformCostItems(pc.data||[]);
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
   if(source.status!=='processed'||docType!=='profit_statement')throw new Error('仅可重新解析已处理的金蝶销售利润表；旧销售明细表及科目余额表已停用。');
   const {data:blob,error:downloadError}=await supabase.storage.from('ciracle-private-files').download(source.storage_path);
   if(downloadError)throw downloadError;
   const bytes=await blob.arrayBuffer();
   const workbook=XLSX.read(bytes,{type:'array',cellDates:true});
   const rawSheets=workbook.SheetNames.map(name=>({name,rows:XLSX.utils.sheet_to_json(workbook.Sheets[name],{header:1,defval:null,raw:true})}));
   const {data:batch,error:batchError}=await supabase.from('import_batches').select('id').eq('source_file_id',source.id).maybeSingle();
   if(batchError)throw batchError;
   const parsed=parseManagementFinanceWorkbook(rawSheets,'profit_statement',period);
   const sourceType='raw_data';
   if(docType==='inventory_balance'){
    if(batch?.id)await supabase.from('import_batches').update({status:'committed',validation_report:{stage:'archived_non_pnl_source',document_type:docType,period_month:period,issues:parsed.issues,note:'库存余额仅作为成本核对依据，不直接计入损益。'}}).eq('id',batch.id);
    await supabase.from('source_files').update({status:'processed'}).eq('id',source.id);
    setNotice('库存余额表已重新检查并保留为资产存量参考，未计入损益。');
    await load();return;
   }
   if(!parsed.items?.length)throw new Error('原始文件已读取，但没有提取到可反映的财务项目。'+(parsed.issues?.length?' '+parsed.issues.join('；'):''));
   const months=parsed.months?.length?parsed.months:[...new Set(parsed.items.map(x=>x.month_start).filter(Boolean))].sort();
   const financeItems=parsed.items.map(item=>({month_start:item.month_start||period+'-01',category:item.category,item_name:item.item_name,amount:item.amount,amount_basis:item.amount_basis,source_type:sourceType,source_file_id:source.id,source_row_ref:'finance|profit_statement|'+item.source_row_ref,source_period_start:item.source_period_start||item.month_start||period+'-01',source_period_end:item.source_period_end||source.reporting_period_end,record_status:'unreviewed',notes:'金蝶销售利润表；按单据日期归属月份。',created_by:session.user.id}));
   const existingQuery=await supabase.from('finance_monthly_items').select('month_start,source_file_id').in('month_start',months).eq('source_type','raw_data').like('source_row_ref','finance|profit_statement|%').neq('record_status','excluded');
   if(existingQuery.error)throw existingQuery.error;
   const existingFileIds=[...new Set((existingQuery.data||[]).map(x=>x.source_file_id).filter(id=>id&&id!==source.id))];
   let existingVersions=[];
   if(existingFileIds.length){
    const versions=await supabase.from('source_files').select('id,uploaded_at').in('id',existingFileIds);
    if(versions.error)throw versions.error;
    existingVersions=versions.data||[];
   }
   const versionById=new Map(existingVersions.map(x=>[x.id,Date.parse(x.uploaded_at||'')||0]));
   const incomingVersion=Date.parse(source.uploaded_at||'')||0;
   const newerMonths=new Set((existingQuery.data||[]).filter(x=>x.source_file_id&&x.source_file_id!==source.id&&(versionById.get(x.source_file_id)||0)>incomingVersion).map(x=>x.month_start));
   const preparedItems=financeItems.map(x=>({...x,record_status:newerMonths.has(x.month_start)?'superseded':'unreviewed'}));
   const {data:insertedItems,error:insertError}=await supabase.from('finance_monthly_items').insert(preparedItems).select('id');
   if(insertError)throw insertError;
   const insertedIds=(insertedItems||[]).map(x=>x.id);
   if(!insertedIds.length)throw new Error('财务明细写入后未返回记录编号，无法安全替换旧版本。');
   const {error:oldSameFileError}=await supabase.from('finance_monthly_items').update({record_status:'superseded'}).eq('source_file_id',source.id).not('id','in','('+insertedIds.join(',')+')').neq('record_status','excluded');
   if(oldSameFileError)throw oldSameFileError;
   for(const monthStart of months){
    if(newerMonths.has(monthStart))continue;
    const {error:supersedeError}=await supabase.from('finance_monthly_items').update({record_status:'superseded'}).eq('month_start',monthStart).eq('source_type','raw_data').like('source_row_ref','finance|profit_statement|%').neq('source_file_id',source.id).neq('record_status','excluded');
    if(supersedeError)throw supersedeError;
   }
   const firstMonth=months[0],lastMonth=months[months.length-1];
   const lastMonthEnd=new Date(Date.UTC(Number(lastMonth.slice(0,4)),Number(lastMonth.slice(5,7)),0)).toISOString().slice(0,10);
   await supabase.from('source_files').update({status:'processed',reporting_period_start:firstMonth,reporting_period_end:lastMonthEnd}).eq('id',source.id);
   if(batch?.id)await supabase.from('import_batches').update({status:'committed',period_start:firstMonth,period_end:lastMonthEnd,accepted_count:financeItems.length,rejected_count:parsed.issues?.length||0,validation_report:{stage:'reprocessed_from_archive',document_type:docType,parsed_months:months,parsed_items:financeItems.length,protected_newer_months:[...newerMonths],checks:parsed.checks,issues:parsed.issues||[]}}).eq('id',batch.id);
   setNotice('重新解析完成：'+source.file_name+'；归属月份 '+months.map(x=>x.slice(0,7)).join('、')+'；写入 '+financeItems.length+' 条记录。');
   await load();
  }catch(ex){setError('重新解析失败：'+(ex.message||'请检查原始文件及权限。'));}
  finally{setReprocessing('');}
 }
 const monthItems=items.filter(x=>x.month_start===month&&x.record_status!=='excluded'&&x.record_status!=='superseded');
 const monthChecks=checks.filter(x=>x.month_start===month);
 const monthSummary=monthly.find(x=>x.month_start===month);
 const monthPnl=calculateManagementPnl(monthItems);
 const manualExpenseCategories=['logistics','marketing','reimbursement','testing_filing','payroll_insurance','other'];
 const manualExpenseRows=monthItems.filter(x=>x.source_type==='manual_statement'&&manualExpenseCategories.includes(x.category));
 const manualExpenseTotal=manualExpenseRows.reduce((n,x)=>n+Number(x.amount||0),0);
 const yearManualExpenseTotal=items.filter(x=>String(x.month_start||'').startsWith(String(month||'').slice(0,4))&&String(x.month_start||'')<=String(month||'')&&x.source_type==='manual_statement'&&manualExpenseCategories.includes(x.category)&&x.record_status!=='excluded'&&x.record_status!=='superseded').reduce((n,x)=>n+Number(x.amount||0),0);
 const yearManualExpenseByCategory=manualExpenseCategories.map(category=>({category,label:categoryNames[category]||category,total:items.filter(x=>String(x.month_start||'').startsWith(String(month||'').slice(0,4))&&String(x.month_start||'')<=String(month||'')&&x.source_type==='manual_statement'&&x.category===category&&x.record_status!=='excluded'&&x.record_status!=='superseded').reduce((n,x)=>n+Number(x.amount||0),0)})).filter(x=>x.total!==0||items.some(r=>String(r.month_start||'').startsWith(String(month||'').slice(0,4))&&String(r.month_start||'')<=String(month||'')&&r.source_type==='manual_statement'&&r.category===x.category&&r.record_status!=='excluded'&&r.record_status!=='superseded'));
 const yearRows=items.filter(x=>String(x.month_start||'').startsWith(String(month||'').slice(0,4))&&String(x.month_start||'')<=String(month||'')&&['raw_data','official_statement','manual_statement'].includes(x.source_type)&&x.record_status!=='excluded'&&x.record_status!=='superseded');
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
 const rawRevenue=totals.internal_check_revenue?.raw;
 const confirmedRevenue=monthPnl.docs.includes('profit_statement')?monthPnl.revenue:(revenueCheck?.selected_value!==null&&revenueCheck?.selected_value!==undefined?Number(revenueCheck.selected_value):rawRevenue!==undefined&&totals.internal_check_revenue?.rawCount?rawRevenue:null);
 const operatingCheck=selected('operating_profit');
 const operatingValue=monthPnl.complete?monthPnl.operatingProfit:null;
 const margin=confirmedRevenue&&operatingValue!==null?operatingValue/confirmedRevenue*100:null;
 const pendingChecks=monthChecks.filter(x=>['pending','needs_review'].includes(x.reconciliation_status)).length;
 const missingCore=monthPnl.complete?[]:monthPnl.missing;
 const basisText=(g)=>g?[...g.basis].map(x=>({ex_vat:'不含税',incl_vat:'含税',vat:'税额',official_ex_vat:'财务报表不含税',tax:'税费金额',balance:'期末余额（非损益）',unknown:'口径未定'}[x]||x)).join(' / '):'—';
 const sumSource=(sourceType,category,basis,docType)=>monthItems.filter(x=>x.source_type===sourceType&&x.category===category&&x.amount_basis===basis&&(!docType||String(x.source_row_ref||'').split('|')[1]===docType)&&x.record_status!=='excluded'&&x.record_status!=='superseded').reduce((n,x)=>n+Number(x.amount||0),0);
 const officialAmount=(category)=>sumSource('official_statement',category,'official_ex_vat')+sumSource('official_statement',category,'tax');
 const comparisonRows=[
  {key:'revenue',label:'销售收入（不含税）',internal:sumSource('raw_data','internal_check_revenue','ex_vat','profit_statement'),official:sumSource('official_statement','revenue','official_ex_vat'),internalReady:monthItems.some(x=>x.source_type==='raw_data'&&x.category==='internal_check_revenue'&&String(x.source_row_ref||'').split('|')[1]==='profit_statement')},
  {key:'product_cost',label:'产品销售成本',internal:sumSource('raw_data','product_cost','ex_vat','profit_statement'),official:sumSource('official_statement','product_cost','official_ex_vat')+sumSource('official_statement','official_check_product_cost','official_ex_vat'),internalReady:monthItems.some(x=>x.source_type==='raw_data'&&x.category==='product_cost'&&String(x.source_row_ref||'').split('|')[1]==='profit_statement')},

 ];
 return <div className="finance-dashboard">
  <div className="section-head"><div><h2>月度财务与利润管理</h2><p>销售收入与产品成本统一采用金蝶销售利润表；费用采用已确认的月度费用总额；未提供的费用不按零推定。</p></div><div className="finance-month-tools"><select value={month} onChange={e=>setMonth(e.target.value)}><option value="">选择月份</option>{[...new Set([...items.map(x=>x.month_start),...checks.map(x=>x.month_start),...monthly.map(x=>x.month_start),...sources.map(x=>x.reporting_period_start?.slice(0,7)+'-01')].filter(x=>x&&x!=='undefined-01'))].sort().reverse().map(x=><option key={x} value={x}>{x.slice(0,7)}</option>)}</select><button className="secondary" type="button" onClick={load}>刷新数据</button></div></div>
  {error&&<div className="error">{error}</div>}{notice&&<div className="success">{notice}</div>}
  
  {loading?<div className="empty-panel compact">正在读取财务数据…</div>:!month?<div className="empty-panel">尚无月度财务数据。先建立统一报表结构，后续上传文件后自动显示。</div>:<>
   <div className="metrics">
    <Metric label="销售收入（不含税）" value={confirmedRevenue===null?'—':'¥'+money(confirmedRevenue)} hint={revenueCheck?.selected_source==='raw_data'?'按对账选定的原始数据':'仅显示可确认的原始数据'}/>
    <Metric label="营业利润（参考）" value={operatingValue===null?'—':'¥'+money(operatingValue)} hint={monthPnl.complete?'收入－产品成本－销售费用－管理费用－财务费用（参考）':monthSummary?.status==='confirmed'?'月度汇总已确认':operatingCheck?'按对账结果':'等待完整费用及利润核对'}/>
    <Metric label="营业利润率（参考）" value={margin===null?'—':margin.toFixed(2)+'%'} hint="营业利润（参考） ÷ 不含税销售收入"/>
    <Metric label="待核对项目" value={count(pendingChecks)} hint={'缺少核心原始类别 '+missingCore.length+' 项'}/>
   </div>
   <section className="panel"><div className="panel-head"><div><h2>内部经营损益自动计算</h2><p>销售收入和产品成本采用金蝶销售利润表；营业利润（参考）按销售收入－产品成本－销售费用－管理费用－财务费用计算。1-10月费用手动汇总表已启用用于费用明细及趋势分析；平台广告明细独立展示，不重复计入费用合计。销项增值税单独列示，不作为费用扣减。</p></div><span className="tag">{monthPnl.complete?'资料齐全，待审核':'资料待补齐'}</span></div>
    <div className="table-wrap"><table className="sales-table"><thead><tr><th>内部损益项目</th><th>本月金额（RMB）</th><th>说明</th></tr></thead><tbody>
     <tr><td>销售收入（不含税）</td><td>{monthPnl.docs.includes('profit_statement')?'¥'+money(monthPnl.revenue):'—'}</td><td>金蝶销售利润表</td></tr>
     <tr><td>产品销售成本</td><td>{monthPnl.docs.includes('profit_statement')?'¥'+money(monthPnl.cogs):'—'}</td><td>金蝶销售利润表</td></tr>
     <tr><td>销售毛利</td><td>{monthPnl.grossProfit===null?'—':'¥'+money(monthPnl.grossProfit)}</td><td>销售收入－产品销售成本</td></tr>
     <tr><td>销售费用</td><td>{monthPnl.complete?'¥'+money(monthPnl.salesExpense):'—'}</td><td>用户确认的月度损益表金额</td></tr><tr><td>管理费用</td><td>{monthPnl.complete?'¥'+money(monthPnl.adminExpense):'—'}</td><td>用户确认的月度损益表金额</td></tr>
     <tr><td>财务费用</td><td>{monthPnl.financeCost===null?'未单独提供':'¥'+money(monthPnl.financeCost)}</td><td>用户确认的月度损益表金额</td></tr>
     <tr><td>费用合计</td><td>{monthPnl.complete?'¥'+money(monthPnl.operatingExpenses):'—'}</td><td>销售费用＋管理费用＋财务费用</td></tr>
     <tr><td>营业利润（参考）</td><td className="strong-cell">{monthPnl.operatingProfit===null?'待资料完整':'¥'+money(monthPnl.operatingProfit)}</td><td>销售收入－产品成本－销售费用－管理费用－财务费用</td></tr>
     <tr><td>所得税 / 净利润</td><td>待税额数据</td><td>当前费用口径未单独导入所得税，不自动推算净利润</td></tr>
     <tr><td>销项增值税（参考）</td><td>—</td><td>金蝶销售利润表当前统计口径为不含税收入，不从旧销售明细表补取税额</td></tr>
    </tbody></table></div>
    {!monthPnl.complete&&<div className="upload-note"><b>本月营业利润（参考）暂无法计算</b><span>尚缺：{monthPnl.missing.join('、')}。含税、未税口径不明的金额不会自动混入不含税损益。</span></div>}
    <div className="finance-ytd"><b>{String(month||'').slice(0,4)} 年累计（仅累计资料完整月份）</b><span>已完整计算 {completeYearPnl.length} / {yearMonthKeys.length} 个月</span><div className="table-wrap"><table className="sales-table"><thead><tr><th>指标</th><th>年累计金额</th></tr></thead><tbody><tr><td>销售收入</td><td>{completeYearPnl.length?'¥'+money(ytdPnl.revenue):'—'}</td></tr><tr><td>产品成本</td><td>{completeYearPnl.length?'¥'+money(ytdPnl.cogs):'—'}</td></tr><tr><td>费用合计</td><td>{completeYearPnl.length?'¥'+money(ytdPnl.operatingExpenses):'—'}</td></tr><tr><td>营业利润（参考）</td><td>{completeYearPnl.length?'¥'+money(ytdPnl.operatingProfit):'—'}</td></tr></tbody></table></div></div>
   </section>
   <section className="panel"><div className="panel-head"><div><h2>{month.slice(0,7)} · 费用与收入分类</h2><p>损益计算采用用户确认的销售费用、管理费用及财务费用月度金额；平台费用另行展示，不重复计入。</p></div><span className="tag">{monthItems.length} 条记录</span></div>
    {Object.keys(totals).length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>项目</th><th>内部原始数据</th><th>人工补录数据</th><th>财务报表客观凭证</th><th>系统计算</th><th>口径</th><th>未核对</th></tr></thead><tbody>{Object.entries(totals).sort((a,b)=>(Object.keys(categoryNames).indexOf(a[0])-Object.keys(categoryNames).indexOf(b[0]))).map(([key,g])=><tr key={key}><td>{categoryNames[key]||key}</td><td>{g.rawCount?Object.entries(g.rawBreakdown).map(([k,v])=><div key={k}>{k.replace('|',' · ')}: ¥{money(v)}</div>):'—'}</td><td>{g.manualCount?'¥'+money(g.manual):'—'}</td><td>{g.officialCount?'¥'+money(g.official):'—'}</td><td>{g.derived?'¥'+money(g.derived):'—'}</td><td>{basisText(g)}</td><td>{g.unreviewed?count(g.unreviewed):'0'}</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">本月尚无财务明细记录。</div>}
   </section>
   <section className="panel"><div className="panel-head"><div><h2>{month.slice(0,7)} · 平台费用统一视图</h2><p>与周例会、平台费用明细共用 v_platform_expense_items；已排除重复项，按平台和费用分类显示。</p></div><span className="tag">不含税 RMB</span></div>{(()=>{const rows=platformCostItems.filter(x=>x.month_start===month);const grouped=['天猫','京东','小红书','抖音'].map(platform=>({platform,rows:rows.filter(x=>x.platform===platform),amount:rows.filter(x=>x.platform===platform).reduce((n,x)=>n+Number(x.amount||0),0)}));const cats=[...new Set(rows.map(x=>x.expense_type))].sort();return <><div className="table-wrap"><table className="sales-table"><thead><tr><th>平台</th><th>费用金额（不含税）</th><th>明细数</th></tr></thead><tbody>{grouped.map(x=><tr key={x.platform}><td>{x.platform}</td><td>{x.rows.length?'¥'+money(x.amount):'—'}</td><td>{x.rows.length}</td></tr>)}</tbody><tfoot><tr><th>合计</th><th>¥{money(rows.reduce((n,x)=>n+Number(x.amount||0),0))}</th><th>{rows.length}</th></tr></tfoot></table></div><div className="table-wrap" style={{marginTop:14}}><table className="sales-table"><thead><tr><th>平台</th><th>费用分类</th><th>金额（不含税）</th><th>明细数</th></tr></thead><tbody>{grouped.flatMap(p=>cats.map(c=>{const list=p.rows.filter(x=>x.expense_type===c);return list.length?<tr key={p.platform+'|'+c}><td>{p.platform}</td><td>{c}</td><td>¥{money(list.reduce((n,x)=>n+Number(x.amount||0),0))}</td><td>{list.length}</td></tr>:null;}))}</tbody></table></div></>;})()}</section>
   {monthItems.some(x=>x.source_type==='official_statement')&&<section className="panel"><div className="panel-head"><div><h2>已确认的月度费用总额</h2><p>显示已确认的销售费用、管理费用及财务费用月度合计；科目余额表原始明细已停用。</p></div><span className="tag">{monthItems.filter(x=>x.source_type==='official_statement').length} 条科目</span></div><div className="table-wrap"><table className="sales-table"><thead><tr><th>费用项目</th><th>分类</th><th>金额</th><th>金额口径</th><th>确认依据</th></tr></thead><tbody>{monthItems.filter(x=>x.source_type==='official_statement').map(x=><tr key={x.id}><td>{x.item_name}</td><td>{categoryNames[x.category]||x.category}</td><td>¥{money(x.amount)}</td><td>{basisText({basis:new Set([x.amount_basis])})}</td><td>{x.source_row_ref}</td></tr>)}</tbody></table></div></section>}
   {monthItems.some(x=>x.source_type==='official_statement')&&<section className="panel"><div className="panel-head"><div><h2>经营数据与财务报表核对</h2><p>按相同项目和科目编码分类比较；差异仅提示，不自动调整内部金额。</p></div><span className="tag">对照分析</span></div><div className="table-wrap"><table className="sales-table"><thead><tr><th>指标</th><th>内部经营数据</th><th>财务报表凭证</th><th>差异（内部－财务报表）</th><th>状态</th></tr></thead><tbody>{comparisonRows.map(row=>{const officialReady=row.officialReady??monthItems.some(x=>x.source_type==='official_statement'&&(x.category===row.key||x.category==='official_check_'+row.key||(row.key==='payroll'&&x.category==='payroll_insurance')));const both=row.internalReady&&officialReady&&row.internal!==null&&row.internal!==undefined;const diff=both?Number((Number(row.internal)-Number(row.official)).toFixed(2)):null;return <tr key={row.key}><td>{row.label}</td><td>{row.internalReady&&row.internal!==null?'¥'+money(row.internal):'—'}</td><td>{officialReady?'¥'+money(row.official):'—'}</td><td>{diff===null?'—':'¥'+money(diff)}</td><td>{!row.internalReady?'待内部资料':!officialReady?'待财务报表':Math.abs(diff)<0.01?'一致':'差异待解释'}</td></tr>;})}</tbody></table></div></section>}
   <section className="panel"><div className="panel-head"><div><h2>历史核对记录</h2><p>保留既有核对记录；新月份按当前统一口径计算</p></div><span className="tag">{monthChecks.length} 项核对</span></div>
    {monthChecks.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>指标</th><th>原始数据</th><th>历史手动值</th><th>差异</th><th>采用值</th><th>采用来源</th><th>状态</th></tr></thead><tbody>{monthChecks.map(x=><tr key={x.id}><td>{x.metric_label}</td><td>{x.raw_value===null?'—':'¥'+money(x.raw_value)}</td><td>{x.manual_value===null?'—':'¥'+money(x.manual_value)}</td><td>{x.difference===null?'—':'¥'+money(x.difference)}</td><td className="strong-cell">{x.selected_value===null?'—':'¥'+money(x.selected_value)}</td><td>{{raw_data:'原始数据',manual_statement:'历史手动值',pending:'待决定'}[x.selected_source]||x.selected_source}</td><td>{checkNames[x.reconciliation_status]||x.reconciliation_status}</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">尚未建立本月的逐项对账记录。</div>}
   </section>
   <section className="panel"><div className="panel-head"><div><h2>月度原始文件与资料完整度</h2><p>同一月份可保留多个版本；新版不覆盖旧文件</p></div><span className="tag">{monthSources.length} 个文件</span></div>
    {monthSources.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>文件名</th><th>期间</th><th>类型</th><th>状态</th><th>上传时间</th></tr></thead><tbody>{monthSources.map(x=><tr key={x.id}><td>{x.file_name}</td><td>{x.reporting_period_start} 至 {x.reporting_period_end||'—'}</td><td>{x.source_platform||'财务 / 经营'}</td><td>{x.status}{canEdit&&x.status==='processed'&&x.metadata?.source_kind==='finance'&&x.metadata?.finance_document_type==='profit_statement'&&x.storage_path&&<button className="secondary" type="button" disabled={reprocessing===x.id} onClick={()=>reprocessArchived(x)}>{reprocessing===x.id?'解析中…':'重新解析'}</button>}</td><td>{new Date(x.uploaded_at).toLocaleString('zh-CN')}</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">本月尚未上传财务原始文件。</div>}
   </section>
   <section className="panel"><div className="panel-head"><div><h2>当前月份数据状态</h2><p>以下状态用于防止未完成月份被误当作正式经营结果</p></div></div>
    <div className="finance-completeness"><div><b>内部原始财务明细</b><span>{monthItems.some(x=>x.source_type==='raw_data')?'已导入':'待上传'}</span></div><div><b>财务报表客观凭证</b><span>{monthItems.some(x=>x.source_type==='official_statement')?'已解析':'待上传'}</span></div><div><b>历史手动数据</b><span>{monthItems.some(x=>x.source_type==='manual_statement')?'已导入':'待上传'}</span></div><div><b>逐项差异核对</b><span>{monthChecks.length?pendingChecks?'有待核对项':'已建立核对记录':'待建立'}</span></div><div><b>月报确认状态</b><span>{monthSummary?.status==='confirmed'?'已确认':'未确认 / 草稿'}</span></div></div>
    {missingCore.length>0&&<div className="upload-note"><b>尚缺核心项目</b><span>{missingCore.map(x=>categoryNames[x]||x).join('、')}。缺少的数据不会按 0 元处理，也不会生成营业利润率（参考）。</span></div>}
   </section>
  </>}
 </div>;
}


function KoreaAccountProvisioner({ supabase }) {
  const [initialPassword, setInitialPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const createAccounts = async () => {
    if (initialPassword.length < 10) { setError('초기 비밀번호는 10자 이상이어야 합니다.'); return; }
    setBusy(true); setError(''); setResult('');
    const { data, error: invokeError } = await supabase.functions.invoke('create-korea-viewers', { body: { password: initialPassword } });
    setBusy(false); setInitialPassword('');
    if (invokeError || data?.error) { setError(data?.error || invokeError?.message || '계정 생성에 실패했습니다.'); return; }
    setResult('완료: davidahn, tanosie 계정이 생성되었고 월간 한국회의 조회 권한이 적용되었습니다.');
  };
  return <section className="panel" style={{ maxWidth: 760, padding: 24 }}>
    <h2>월간 한국회의 전용 계정</h2>
    <p>두 계정은 월간 한국회의 화면만 조회할 수 있습니다. 편집, 주간회의, 온라인 매출 및 기타 경영 메뉴에는 접근할 수 없습니다.</p>
    <div style={{ margin: '18px 0', lineHeight: 1.9 }}><div><b>davidahn</b> · David Ahn</div><div><b>tanosie</b> · Tanosie</div></div>
    <label style={{ display: 'block', marginBottom: 8 }}>두 계정에 적용할 초기 비밀번호</label>
    <input type="password" value={initialPassword} onChange={e => setInitialPassword(e.target.value)} autoComplete="new-password" placeholder="초기 비밀번호 입력 (10자 이상)" style={{ width: '100%', maxWidth: 420 }} />
    <p style={{ color: '#667085', fontSize: 13 }}>비밀번호는 전송 후 화면 상태에서 지우며 브라우저에 저장하지 않습니다. 기존 계정이 있으면 해당 비밀번호로 재설정됩니다.</p>
    <button type="button" disabled={busy || Boolean(result) || initialPassword.length < 10} onClick={createAccounts}>{busy ? '계정 설정 중…' : '두 계정 생성 / 비밀번호 적용'}</button>
    {error && <p className="error">{error}</p>}{result && <p style={{ color: '#18794e', fontWeight: 600 }}>{result}</p>}
  </section>;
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
 const expenseCategories=['sales_expense_total','admin_expense_total','finance_cost_total'];
 const expenseMonthKeys=[...new Set(expRows.map(x=>String(x.month_start).slice(0,7)))].filter(m=>expenseCategories.every(cat=>expRows.some(x=>String(x.month_start).slice(0,7)===m&&x.category===cat))).sort();
 const completeExpenseRows=expRows.filter(x=>expenseMonthKeys.includes(String(x.month_start).slice(0,7)));
 const expSum=cat=>sum(completeExpenseRows.filter(x=>x.category===cat),'amount');
 const salesExpense=expSum('sales_expense_total'),adminExpense=expSum('admin_expense_total'),financeCost=expSum('finance_cost_total');
 const totalExpenses=salesExpense+adminExpense+financeCost;
 const hasSalesExpense=completeExpenseRows.some(x=>x.category==='sales_expense_total'),hasAdminExpense=completeExpenseRows.some(x=>x.category==='admin_expense_total'),hasFinanceCost=completeExpenseRows.some(x=>x.category==='finance_cost_total');
 const expenseCoverageComplete=expenseMonthKeys.length>0;
 const expenseSalesRows=sRows.filter(x=>expenseMonthKeys.includes(x.month));
 const expenseProfitRows=pRows.filter(x=>expenseMonthKeys.includes(x.month));
 const expenseProfitCoverageComplete=expenseMonthKeys.every(m=>expenseSalesRows.some(x=>x.month===m)&&expenseProfitRows.some(x=>x.month===m));
 const expenseRevenue=sum(expenseSalesRows,'amount'),expenseCogs=sum(expenseProfitRows,'cost');
 const operatingProfit=expenseProfitCoverageComplete?expenseRevenue-expenseCogs-totalExpenses:null;
 const productMap=new Map(),customerMap=new Map(),channelMap=new Map(),monthMap=new Map();
 for(const r of sRows){
  const p=productMap.get(r.code)||{code:r.code,name:r.name,spec:r.spec,qty:0,amount:0};p.qty+=r.qty;p.amount+=r.amount;productMap.set(r.code,p);
  const customerName=displayCompanyName(r.customer);
  const c=customerMap.get(customerName)||{name:customerName,amount:0,qty:0};c.amount+=r.amount;c.qty+=r.qty;customerMap.set(customerName,c);
  const channelName=displayCompanyName(r.channel);
  const ch=channelMap.get(channelName)||{name:channelName,amount:0,qty:0};ch.amount+=r.amount;ch.qty+=r.qty;channelMap.set(channelName,ch);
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
 for(const r of pRows){const customerName=displayCompanyName(r.customer);const p=profitByCustomer.get(customerName)||{revenue:0,cost:0,gross:0};p.revenue+=r.revenue;p.cost+=r.cost;p.gross+=r.gross||r.revenue-r.cost;profitByCustomer.set(customerName,p);}
 for(const customer of customerMap.values()){const p=profitByCustomer.get(customer.name);customer.profitRevenue=p?.revenue??null;customer.cost=p?.cost??null;customer.gross=p?.gross??null;customer.margin=p&&p.revenue?p.gross/p.revenue*100:null;customer.costCoverage=!!p;}
 const uniqueCustomers=customerMap.size;
 const fmtPct=x=>x===null?'—':x.toFixed(1)+'%';
 const bar=(value,max)=>Math.max(2,Math.min(100,value/max*100));
 return <div className="executive-dashboard">
  <div className="section-head"><div><h2>{tr('2026 年度经营驾驶舱','2026년 경영 대시보드')}</h2><p>{tr('以金蝶销售利润表为核心；线上平台报表保持独立，不重复计入公司收入。','Kingdee 판매이윤표 기준. 온라인 플랫폼 보고서는 별도이며 회사 매출에 중복 합산하지 않습니다.')}</p></div><div className="dashboard-filters"><select value={activeYear} onChange={e=>{setYear(e.target.value);setCutoff('ALL');}}>{years.map(y=><option key={y} value={y}>{y}</option>)}</select><select value={activeMonth} onChange={e=>setCutoff(e.target.value)}><option value="ALL">{tr('全部已导入月份','전체 업로드 월')}</option>{months.map(m=><option key={m} value={m}>{m}</option>)}</select></div></div>
  {error&&<div className="error">{error}</div>}
  {loading?<div className="empty-panel">正在汇总金蝶经营数据…</div>:!sales.length?<div className="empty-panel">尚无可用于经营驾驶舱的金蝶销售利润表。请先上传并解析销售利润表。</div>:<>
   <div className="dashboard-period"><span>{activeYear} {tr('年累计至','年 누계 기준')} {activeMonth||tr('最新月份','최신 월')}</span><span>{tr('销售明细','销售明细')} {sales.filter(x=>x.month.startsWith(activeYear)).length.toLocaleString('zh-CN')} {tr('行 · 交易客户','행 · 거래처')} {uniqueCustomers}</span></div>
   <div className="metrics executive-kpis">
    <Metric label={tr('累计销售收入（不含税）','누적 매출(부가세 제외)')} value={'¥'+money(revenue)} hint={tr('金蝶销售利润表 · 公司口径','Kingdee 판매손익표 · 회사 기준')}/>
    <Metric label={tr('费用合计','비용 합계')} value={expenseCoverageComplete?'¥'+money(totalExpenses):'—'} hint={tr('管理费用 + 销售费用 + 财务费用 · '+expenseMonthKeys.length+'个完整月份','관리비용 + 판매비용 + 재무비용 · 완전 집계 '+expenseMonthKeys.length+'개월')}/>
    <Metric label={tr('累计毛利','누적 매출총이익')} value={profitCoverageComplete?'¥'+money(gross):'—'} hint={tr('销售利润表收入减产品成本','판매이윤표 매출-제품원가')}/>
    <Metric label={tr('毛利率','매출총이익률')} value={fmtPct(grossMargin)} hint={tr('毛利 ÷ 销售收入','매출총이익 ÷ 매출')}/>
   </div>
   <div className="metrics executive-kpis secondary-metrics">
    <Metric label={tr('产品成本率','제품 원가율')} value={fmtPct(costRate)} hint={tr('产品成本 ÷ 销售收入','제품원가 ÷ 매출')}/>
    <Metric label={tr('销售费用（已确认）','판매비용(계정 5601)')} value={hasSalesExpense?'¥'+money(salesExpense):'—'} hint={tr('仅累计已确认月度费用数据月份','확인된 월별 비용 데이터만 누계')}/>
    <Metric label={tr('管理费用（已确认）','관리비용(계정 5602)')} value={hasAdminExpense?'¥'+money(adminExpense):'—'} hint={tr('仅累计已确认月度费用数据月份','확인된 월별 비용 데이터만 누계')}/>
    <Metric label={tr('财务费用','재무비용')} value={hasFinanceCost?'¥'+money(financeCost):'—'} hint={tr('已确认的财务费用合计','확인된 재무비용 합계')}/>
    <Metric label={tr('营业利润（参考）','영업이익(참고)')} value={operatingProfit===null?'—':'¥'+money(operatingProfit)} hint={operatingProfit===null?tr('费用科目数据尚不完整或部分月份未上传','비용 계정 자료 미완성'):tr('完整费用月份：收入 − 产品成本 − 销售费用 − 管理费用 − 财务费用','비용 완결 월 기준: 매출 − 매출원가 − 판매비용 − 관리비용 − 재무비용')}/>
   </div>
   <div className="dashboard-grid">
    <section className="panel"><div className="panel-head"><div><h2>{tr('月度销售趋势','월별 매출 추이')}</h2><p>{tr('不含税销售收入 · 金蝶销售利润表','부가세 제외 매출 · Kingdee 판매손익표')}</p></div><span className="tag">{trend.length} {tr('个月','개월')}</span></div>{trend.length?<div className="bar-chart">{trend.map(x=><div className="bar-col" key={x.month}><b>¥{money(x.amount)}</b><div className="bar-column-track"><div className="bar-column-fill" style={{height:bar(x.amount,maxTrend)+'%'}}/></div><span>{x.month.slice(5)}</span></div>)}</div>:<div className="empty-panel compact">暂无趋势数据</div>}</section>
    <section className="panel"><div className="panel-head"><div><h2>{tr('销售渠道结构','판매 채널 구성')}</h2><p>{tr('按金蝶客户类别汇总','Kingdee 고객 유형 기준')}</p></div></div>{channels.length?<div className="rank-list">{channels.map(x=><div className="rank-row" key={x.name}><div className="rank-label"><b>{x.name}</b><strong>¥{money(x.amount)}</strong></div><div className="bar-track"><div className="bar-fill" style={{width:bar(x.amount,maxChannel)+'%'}}/></div><small>{fmtPct(revenue?x.amount/revenue*100:null)} · {count(x.qty)} {tr('件','개')}</small></div>)}</div>:<div className="empty-panel compact">暂无渠道数据</div>}</section>
    <section className="panel"><div className="panel-head"><div><h2>{tr('产品销售排名','제품 매출 순위')}</h2><p>{tr('按产品编码汇总销售额、数量及销售利润表中的产品成本与毛利率','제품 코드별 매출·수량 합계. 제품별 원가는 임의 배분하지 않음')}</p></div></div>{topProducts.length?<div className="rank-list">{topProducts.map((x,i)=><div className="rank-row" key={x.code}><div className="rank-label"><b>{i+1}. {x.code} · {x.name}</b><strong>¥{money(x.amount)}</strong></div><div className="bar-track"><div className="bar-fill" style={{width:bar(x.amount,maxProduct)+'%'}}/></div><small>{count(x.qty)} {tr('件','개')} · {fmtPct(revenue?x.amount/revenue*100:null)} {tr('销售占比','매출 비중')} · {tr('产品毛利率','제품 매출총이익률')} {fmtPct(x.margin)}</small></div>)}</div>:<div className="empty-panel compact">暂无产品数据</div>}</section>
    <section className="panel"><div className="panel-head"><div><h2>{tr('客户经营与毛利分析','거래처별 매출 및 마진 분석')}</h2><p>{tr('按客户汇总销售收入、产品成本及毛利；成本缺失时不计算毛利率','거래처별 매출·제품원가·매출총이익 집계. 원가 자료가 없으면 마진율을 계산하지 않습니다.')}</p></div><span className="tag">{uniqueCustomers} {tr('家客户','개 거래처')}</span></div>{topCustomers.length?<div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse',fontSize:'13px',textAlign:'right'}}><thead><tr style={{borderBottom:'1px solid #e5e7eb',color:'#667085'}}><th style={{padding:'10px',textAlign:'left'}}># / {tr('客户','거래처')}</th><th style={{padding:'10px'}}>{tr('销售收入','매출액')}</th><th style={{padding:'10px'}}>{tr('产品成本','제품원가')}</th><th style={{padding:'10px'}}>{tr('毛利','매출총이익')}</th><th style={{padding:'10px'}}>{tr('毛利率','마진율')}</th><th style={{padding:'10px'}}>{tr('销售占比','매출 비중')}</th></tr></thead><tbody>{topCustomers.map((x,i)=><tr key={x.name} style={{borderBottom:'1px solid #f0f1f3'}}><td style={{padding:'11px 10px',textAlign:'left',fontWeight:600}}>{i+1}. {x.name}{String(x.name||'').trim()==='上海萧臣生物科技有限公司'&&<small style={{display:'block',fontWeight:400,color:'#667085',marginTop:3}}>{tr('备注：罐装成本','비고: 충진(罐装) 원가')}</small>}</td><td style={{padding:'11px 10px'}}>¥{money(x.amount)}</td><td style={{padding:'11px 10px'}}>{x.costCoverage?'¥'+money(x.cost):'—'}</td><td style={{padding:'11px 10px'}}>{x.costCoverage?'¥'+money(x.gross):'—'}</td><td style={{padding:'11px 10px',fontWeight:700,color:x.margin===null?'#98a2b3':x.margin<30?'#b42318':'#344054'}}>{fmtPct(x.margin)}</td><td style={{padding:'11px 10px'}}>{fmtPct(revenue?x.amount/revenue*100:null)}</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">暂无客户数据</div>}</section>
   </div>
   <section className="panel"><div className="panel-head"><div><h2>{tr('费用与利润概览','비용 및 이익 요약')}</h2><p>{tr('费用只累计已确认的月度费用金额；不把平台广告费重复加进销售费用。','비용은 확인된 월별 비용 데이터만 합산. 플랫폼 광고비를 판매비용에 중복 추가하지 않습니다.')}</p></div></div><div className="expense-grid"><div><span>{tr('产品成本','제품 원가')}</span><b>{profitCoverageComplete?'¥'+money(cogs):'—'}</b><small>{fmtPct(costRate)}</small></div><div><span>{tr('销售费用','판매비용')}</span><b>{expRows.some(x=>x.category==='sales_expense_total')?'¥'+money(salesExpense):'—'}</b><small>{fmtPct(expenseCoverageComplete&&revenue?salesExpense/revenue*100:null)}</small></div><div><span>{tr('管理费用','관리비용')}</span><b>{expRows.some(x=>x.category==='admin_expense_total')?'¥'+money(adminExpense):'—'}</b><small>{fmtPct(expenseCoverageComplete&&revenue?adminExpense/revenue*100:null)}</small></div><div><span>{tr('财务费用','금융비용')}</span><b>{hasFinanceCost?'¥'+money(financeCost):'—'}</b><small>{fmtPct(expenseCoverageComplete&&revenue?financeCost/revenue*100:null)}</small></div></div></section>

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
  {page==='overview'&&<section className="panel"><div className="panel-head"><div><h2>金蝶经营数据总览</h2><p>公司月度、年度销售收入以金蝶上传的《销售利润表》为唯一销售汇总来源；线上平台数据不在此重复累计。</p></div><span className="tag">等待金蝶数据接入</span></div><div className="finance-source-grid"><div><b>销售收入 / 销售数量</b><span>读取金蝶《销售利润表》</span><small>待建立导入与校验</small></div><div><b>销售成本 / 销售毛利</b><span>读取金蝶《销售利润表》</span><small>待建立导入与校验</small></div><div><b>库存余额</b><span>读取金蝶《商品库存余额表》</span><small>待建立导入与校验</small></div></div><div className="upload-note" style={{marginTop:16}}><b>统计原则</b><span>金蝶销售利润表已包含手动映射后的线上平台销售。月度及年度经营报表直接使用金蝶全量数据，不再额外叠加四个平台原始数据。</span></div></section>}
  {page==='platform'&&<section className="panel"><div className="panel-head"><div><h2>平台销售表现</h2><p>最新月 · 原始数据映射后商品销售、退款、净额及赠品</p></div></div>{platformRows.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>平台</th><th>商品销售额</th><th>退款金额</th><th>销售净额</th><th>销量</th><th>赠品</th></tr></thead><tbody>{platformRows.map(x=><tr key={x.platform}><td>{platformNames[x.platform]||x.platform}</td><td>¥{money(x.amount)}</td><td>¥{money(x.refunds)}</td><td className="strong-cell">¥{money(x.adjusted)}</td><td>{count(x.qty)}</td><td>{count(x.gifts)}</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">当前没有平台明细</div>}</section>}
  {page==='platform'&&<section className="panel"><div className="panel-head"><div><h2>产品销售排名</h2><p>按最新月份销售净额排序；赠品单独统计</p></div></div>{products.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>产品编码</th><th>产品名称</th><th>规格</th><th>销量</th><th>赠品</th><th>销售净额</th></tr></thead><tbody>{products.map(x=><tr key={x.code}><td>{x.code}</td><td>{x.name||'—'}</td><td>{x.spec||'—'}</td><td>{count(x.qty)}</td><td>{count(x.gifts)}</td><td className="strong-cell">¥{money(x.amount)}</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">暂无产品明细</div>}</section>}
  <section className="panel"><div className="panel-head"><div><h2>重点工作与待决事项</h2><p>记录工作进展、下一步、责任及需决策内容</p></div><span className="tag">{notes.filter(n=>n.status!=='done').length} 项待办</span></div>
   {filteredNotes.length?<div className="note-list">{filteredNotes.slice(0,12).map(n=><div className="note-item" key={n.id}><div><span className="note-meta">{n.note_date} · {n.category} · {n.status}</span><b>{n.title}</b>{n.content&&<p>{n.content}</p>}</div>{n.status!=='done'&&canEdit&&<button className="secondary" onClick={()=>setDone(n.id)}>完成</button>}</div>)}</div>:<div className="empty-panel compact">暂无管理事项记录</div>}
  </section>
  {canEdit&&<section className="panel"><div className="panel-head"><div><h2>新增管理事项</h2><p>销售、财务、人事、运营及产品事项统一登记</p></div></div><form className="note-form" onSubmit={addNote}><select value={category} onChange={e=>setCategory(e.target.value)}><option value="sales">销售</option><option value="finance">财务</option><option value="hr">人事</option><option value="operations">运营</option><option value="product">产品</option><option value="marketing">市场</option></select><input value={title} onChange={e=>setTitle(e.target.value)} placeholder="事项标题" required/><textarea value={content} onChange={e=>setContent(e.target.value)} placeholder="进展、下一步、负责人或决策要求"/><button disabled={busy}>{busy?'保存中…':'保存事项'}</button></form></section>}
 </div>;
}

// Executive weekly view: current-month sales and year-to-date sales/expense with matched-period ratios.
function WeeklyReport({supabase,session,membership,lang}) {
 const tr=(zh,ko)=>lang==='ko'?ko:zh;
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai'}).format(new Date());
 const year=today.slice(0,4),month=today.slice(0,7),yearStart=year+'-01-01',monthStart=month+'-01';
 const weekStart=(()=>{const d=new Date(today+'T00:00:00Z');const day=d.getUTCDay()||7;d.setUTCDate(d.getUTCDate()-day+1);return d.toISOString().slice(0,10);})();
 const weekEnd=(()=>{const d=new Date(weekStart+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+6);return d.toISOString().slice(0,10);})();
 const empty={onlineAds:{tmall:'',jd:'',xhs:'',douyin:''},thisWeekPlan:'',priority:'',xiaoxue:'',zhouXiaoqin:'',zhangDongdong:'',staffTasks:''};
 const [salesRows,setSalesRows]=useState([]),[salesLoading,setSalesLoading]=useState(true),[salesError,setSalesError]=useState('');
 const [platformExpenseRows,setPlatformExpenseRows]=useState([]),[platformExpenseLoading,setPlatformExpenseLoading]=useState(true),[platformExpenseError,setPlatformExpenseError]=useState('');
 const [meeting,setMeeting]=useState(empty),[meetingLoading,setMeetingLoading]=useState(true);
 const [saving,setSaving]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const [events,setEvents]=useState([]),[eventDate,setEventDate]=useState(today),[eventTitle,setEventTitle]=useState(''),[eventNote,setEventNote]=useState(''),[eventSaving,setEventSaving]=useState(false);
 const canEdit=['admin','editor'].includes(membership?.role);
 const canViewPlatformCosts=canEdit||membership?.can_view_management===true;
 const platforms=[{key:'tmall',name:'天猫',match:'天猫'},{key:'jd',name:'京东',match:'京东'},{key:'douyin',name:'抖音',match:'抖音'},{key:'xhs',name:'小红书',match:'小红书'}];
 const sum=(rows,key)=>rows.reduce((n,x)=>n+Number(x[key]||0),0);
 const moneyText=v=>'¥'+money(v);
 const classifyExpense=row=>{
  // The database expense_type is authoritative. Do not let keywords in item_name
  // (e.g. 千帆 in a settlement deduction) override a confirmed fee classification.
  const type=String(row.expense_type||'').trim();
  if(/佣金|手续费|平台服务费|短信服务/.test(type))return 'fees';
  if(/广告投放|广告及服务费/.test(type))return 'ads';
  if(type&&type!=='其他平台费用')return 'other';
  const name=String(row.item_name||'').toLowerCase();
  if(/广告|推广|千牛|聚光|直通车|信息流|投放|投流/.test(name))return 'ads';
  if(/佣金|手续费|服务费|服务|扣点|平台费|技术服务/.test(name))return 'fees';
  return 'other';
 };
 const summarizeExpense=rows=>({
  ads:sum(rows.filter(x=>classifyExpense(x)==='ads'),'amount'),
  fees:sum(rows.filter(x=>classifyExpense(x)==='fees'),'amount'),
  other:sum(rows.filter(x=>classifyExpense(x)==='other'),'amount'),
  total:sum(rows,'amount')
 });
 useEffect(()=>{let alive=true;(async()=>{
  setSalesLoading(true);
  const {data,error}=await supabase.rpc('get_weekly_meeting_sales_data');
  if(!alive)return;
  if(error){setSalesError(error.message);setSalesRows([]);}
  else setSalesRows((data?.sales||[]).map(x=>({...x,sale_date:String(x.sale_date||'').slice(0,10),amount:Number(x.amount||0),qty:Number(x.qty||0)})));
  setSalesLoading(false);
 })();return()=>{alive=false;};},[supabase]);
 useEffect(()=>{if(!canViewPlatformCosts){setPlatformExpenseRows([]);setPlatformExpenseLoading(false);return;}let alive=true;(async()=>{
  setPlatformExpenseLoading(true);
  const {data,error}=await supabase.rpc('get_platform_expense_items');
  if(!alive)return;
  if(error){setPlatformExpenseError(error.message);setPlatformExpenseRows([]);}
  else{setPlatformExpenseRows(data||[]);setPlatformExpenseError('');}
  setPlatformExpenseLoading(false);
 })();return()=>{alive=false;};},[supabase,canViewPlatformCosts]);
 useEffect(()=>{let alive=true;(async()=>{
  setMeetingLoading(true);setMessage('');setError('');
  const {data,error}=await supabase.from('weekly_meetings').select('content').eq('week_start',weekStart).maybeSingle();
  if(!alive)return;
  if(error){setError(error.message);setMeeting(empty);}
  else setMeeting({...empty,...(data?.content||{}),onlineAds:{...empty.onlineAds,...(data?.content?.onlineAds||{})}});
  setMeetingLoading(false);
 })();return()=>{alive=false;};},[supabase,weekStart]);
 const monthEnd=new Date(Date.UTC(Number(year),Number(today.slice(5,7)),0)).toISOString().slice(0,10);
 async function loadEvents(){
  const {data,error}=await supabase.from('weekly_meeting_events').select('id,event_date,title,note').gte('event_date',monthStart).lte('event_date',monthEnd).order('event_date').order('created_at');
  if(error)setError(error.message);else setEvents(data||[]);
 }
 useEffect(()=>{loadEvents();},[supabase,monthStart,monthEnd]);
 const monthRows=salesRows.filter(x=>x.sale_date>=monthStart&&x.sale_date<=today);
 const yearRows=salesRows.filter(x=>x.sale_date>=yearStart&&x.sale_date<=today);
 const lastSaleDate=monthRows.map(x=>x.sale_date).sort().slice(-1)[0]||'—';
 const coveredDays=new Set(monthRows.map(x=>x.sale_date)).size;
 const totalMonthSales=sum(monthRows,'amount'),totalYearSales=sum(yearRows,'amount');
 const monthPlatformSummary=platforms.map(p=>{
  const sales=monthRows.filter(x=>String(x.channel||'')===p.name);
  const expenses=platformExpenseRows.filter(x=>String(x.month_start||'').slice(0,7)===month&&x.platform===p.name);
  const cost=summarizeExpense(expenses);
  return {...p,sales:sum(sales,'amount'),qty:sum(sales,'qty'),...cost,hasExpense:expenses.length>0,expenseLines:expenses.length};
 });
 const yearExpenseRows=platformExpenseRows.filter(x=>String(x.month_start||'').startsWith(year)&&String(x.month_start||'').slice(0,7)<=month);
 const yearExpenseMonths=[...new Set(yearExpenseRows.map(x=>String(x.month_start||'').slice(0,7)).filter(Boolean))].sort();
 const latestExpenseMonth=yearExpenseMonths[yearExpenseMonths.length-1]||'';
 const matchedYearSales=latestExpenseMonth?yearRows.filter(x=>String(x.sale_date||'').slice(0,7)<=latestExpenseMonth):[];
 const yearPlatformSummary=platforms.map(p=>{
  const sales=yearRows.filter(x=>String(x.channel||'')===p.name);
  const matchedSales=matchedYearSales.filter(x=>String(x.channel||'')===p.name);
  const expenses=yearExpenseRows.filter(x=>x.platform===p.name);
  const cost=summarizeExpense(expenses);
  return {...p,sales:sum(sales,'amount'),matchedSales:sum(matchedSales,'amount'),qty:sum(sales,'qty'),...cost,hasExpense:expenses.length>0,expenseLines:expenses.length};
 });
 const monthOnlineSales=sum(monthPlatformSummary,'sales');
 const yearOnlineSales=sum(yearPlatformSummary,'sales');
 const yearMatchedPlatformSales=sum(yearPlatformSummary,'matchedSales');
 const monthExpenseTotal=sum(monthPlatformSummary,'total');
 const yearExpenseTotal=sum(yearPlatformSummary,'total');
 const monthExpenseReady=monthPlatformSummary.some(x=>x.hasExpense);
 const yearExpenseReady=yearPlatformSummary.some(x=>x.hasExpense);
 const monthExpenseRate=monthExpenseReady&&monthOnlineSales?monthExpenseTotal/monthOnlineSales*100:null;
 const yearExpenseRate=yearExpenseReady&&yearMatchedPlatformSales?yearExpenseTotal/yearMatchedPlatformSales*100:null;
 const setField=(k,v)=>setMeeting(p=>({...p,[k]:v}));
 async function save(){
  if(!canEdit||saving)return;
  setSaving(true);setError('');setMessage('');
  const {error}=await supabase.from('weekly_meetings').upsert({week_start:weekStart,week_end:weekEnd,content:meeting,updated_by:session?.user?.id,updated_at:new Date().toISOString()},{onConflict:'week_start'});
  if(error)setError(error.message);else setMessage(tr('本周会议内容已保存','이번 주 회의 내용이 저장되었습니다.'));
  setSaving(false);
 }
 async function addEvent(e){
  e.preventDefault();if(!canEdit||!eventTitle.trim())return;
  setEventSaving(true);setError('');
  const {error}=await supabase.from('weekly_meeting_events').insert({event_date:eventDate,title:eventTitle.trim(),note:eventNote.trim(),created_by:session.user.id});
  if(error)setError(error.message);else{setEventTitle('');setEventNote('');await loadEvents();}
  setEventSaving(false);
 }
 async function deleteEvent(id){if(!canEdit)return;const {error}=await supabase.from('weekly_meeting_events').delete().eq('id',id);if(error)setError(error.message);else await loadEvents();}
 const textArea=(key,placeholder,rows=3)=><textarea value={meeting[key]||''} onChange={e=>setField(key,e.target.value)} onInput={e=>{e.currentTarget.style.height='auto';e.currentTarget.style.height=e.currentTarget.scrollHeight+'px';}} placeholder={placeholder} rows={Math.max(rows,Math.min(20,(meeting[key]||'').split('\n').length+1))} disabled={!canEdit}/>;
 const daysInMonth=new Date(Number(year),Number(today.slice(5,7)),0).getDate();
 const firstWeekday=new Date(Number(year),Number(today.slice(5,7))-1,1).getDay();
 const calendarCells=[...Array(firstWeekday).fill(null),...Array.from({length:daysInMonth},(_,i)=>i+1)];
 const eventsByDate=events.reduce((a,x)=>{(a[x.event_date]??=[]).push(x);return a;},{});
 const renderPeriodTable=(rows,period)=>{
  const isYear=period==='year';
  const hasData=isYear?yearExpenseReady:monthExpenseReady;
  const totalSales=isYear?yearOnlineSales:monthOnlineSales;
  const totalCost=isYear?yearExpenseTotal:monthExpenseTotal;
  const rate=isYear?yearExpenseRate:monthExpenseRate;
  const expenseLabel=isYear?(latestExpenseMonth?tr('费用覆盖：1月至','비용 반영 기간: 1월~')+latestExpenseMonth.slice(5)+'月':tr('暂无费用数据','비용 자료 없음')):month;
  return <div className="weekly-platform-table-wrap">
   <table className="weekly-platform-table"><thead><tr>
    <th>{tr('平台','플랫폼')}</th><th>{tr('平台销售额','플랫폼 매출')}</th><th>{tr('广告','광고')}</th><th>{tr('佣金/手续费','수수료')}</th><th>{tr('其他','기타')}</th><th>{tr('平台支出合计','플랫폼 지출 합계')}</th><th>{tr('支出/销售','지출/매출')}</th>
   </tr></thead><tbody>{rows.map(p=><tr key={p.key}>
    <td><b>{p.name}</b></td><td>{moneyText(p.sales)}</td>
    <td>{hasData&&p.hasExpense?moneyText(p.ads):'—'}</td><td>{hasData&&p.hasExpense?moneyText(p.fees):'—'}</td><td>{hasData&&p.hasExpense?moneyText(p.other):'—'}</td>
    <td className="weekly-table-total">{hasData&&p.hasExpense?moneyText(p.total):'—'}</td>
    <td>{hasData&&p.hasExpense&&(isYear?p.matchedSales:p.sales)?((p.total/(isYear?p.matchedSales:p.sales))*100).toFixed(2)+'%':'—'}</td>
   </tr>)}</tbody><tfoot><tr><th>{tr('合计','합계')}</th><th>{moneyText(totalSales)}</th><th>{hasData?moneyText(sum(rows,'ads')):'—'}</th><th>{hasData?moneyText(sum(rows,'fees')):'—'}</th><th>{hasData?moneyText(sum(rows,'other')):'—'}</th><th>{hasData?moneyText(totalCost):'—'}</th><th>{rate===null?'—':rate.toFixed(2)+'%'}</th></tr></tfoot></table>
   {!hasData&&<div className="weekly-data-warning">{isYear?tr('平台费用尚未导入。年度费用和费用率不会按零计算。','플랫폼 비용 자료가 아직 반영되지 않아 연간 비용·비중은 0으로 처리하지 않았습니다.'):tr('本月平台费用尚未导入；销售数据正常显示，费用栏暂不显示为零。','당월 플랫폼 비용 자료가 아직 반영되지 않았습니다. 매출은 표시하고 비용은 0원이 아닌 미반영으로 표시합니다.')}</div>}
   {hasData&&<div className="weekly-table-footnote">{isYear?tr('年度销售额截至','연간 매출 기준일')+' '+today+' · '+expenseLabel+tr('费用与同期间销售额匹配计算投入率',' 비용과 동일 기간 매출을 맞춰 투입률 계산'):tr('销售统计截至','매출 집계 기준일')+' '+lastSaleDate+' · '+tr('金额不含税','금액은 부가세 제외')}</div>}
  </div>;
 };
 return <div className="management-dashboard weekly-clean-dashboard">
  <div className="section-head weekly-clean-head"><div><h2>{tr('周例会经营速览','주간 회의 경영 요약')}</h2><p>{tr('先看本月，再看全年；销售以金蝶销售利润表为准，平台费用按统一费用明细汇总。','이번 달 현황을 먼저 보고 연간 누계를 이어서 확인합니다. 매출은 金蝶 판매손익표, 플랫폼 지출은 통합 비용 명세 기준입니다.')}</p></div><span className="tag">{today} · {tr('管理层摘要','경영진 요약')}</span></div>
  {salesError&&<div className="error">{tr('金蝶销售数据读取失败：','金蝶 매출 데이터 읽기 실패: ')}{salesError}</div>}
  {platformExpenseError&&canViewPlatformCosts&&<div className="error">{tr('平台费用读取失败：','플랫폼 비용 읽기 실패: ')}{platformExpenseError}</div>}
  {error&&<div className="error">{tr('保存或读取失败：','저장 또는 읽기 실패: ')}{error}</div>}
  {salesLoading?<div className="empty-panel">{tr('正在读取经营数据…','경영 데이터를 불러오는 중…')}</div>:<>
   <section className="weekly-period-section">
    <div className="weekly-period-heading"><div><span className="weekly-period-kicker">{tr('MONTH TO DATE','당월 누계')}</span><h2>{tr('当月累计','당월 누계')}</h2><p>{month} · {tr('截至','기준일')} {lastSaleDate} · {tr('已覆盖','반영')} {coveredDays} {tr('个销售日期','개 판매일')}</p></div><span className="weekly-period-stamp">{tr('本月经营状态','이번 달 상태')}</span></div>
    <div className="weekly-summary-grid">
     <div className="weekly-summary-card"><small>{tr('公司销售额','회사 매출')}</small><strong>{moneyText(totalMonthSales)}</strong><span>{tr('金蝶 · 不含税','金蝶 · 부가세 제외')}</span></div>
     <div className="weekly-summary-card"><small>{tr('四个平台销售额','4개 플랫폼 매출')}</small><strong>{moneyText(monthOnlineSales)}</strong><span>{tr('天猫 / 京东 / 小红书 / 抖音','天猫 / 京东 / 小红书 / 抖音')}</span></div>
     {canViewPlatformCosts&&<div className="weekly-summary-card"><small>{tr('平台支出合计','플랫폼 지출 합계')}</small><strong>{platformExpenseLoading?'…':monthExpenseReady?moneyText(monthExpenseTotal):'—'}</strong><span>{monthExpenseReady?tr('广告 + 佣金手续费 + 其他','광고 + 수수료 + 기타'):tr('本月费用数据待导入','당월 비용 자료 미반영')}</span></div>}
     {canViewPlatformCosts&&<div className="weekly-summary-card weekly-summary-card-accent"><small>{tr('平台支出 / 平台销售额','플랫폼 지출 / 플랫폼 매출')}</small><strong>{platformExpenseLoading?'…':monthExpenseRate===null?'—':monthExpenseRate.toFixed(2)+'%'}</strong><span>{tr('只按已导入费用计算，不将缺失月份视为零','업로드된 비용만 계산, 미반영 월은 0으로 간주하지 않음')}</span></div>}
    </div>
    {canViewPlatformCosts&&<div className="weekly-period-detail"><div className="weekly-subheading"><div><h3>{tr('平台经营结构','플랫폼별 운영 구조')}</h3><p>{tr('销售收入与广告、佣金手续费、其他支出并列查看','매출과 광고·수수료·기타 지출을 플랫폼별로 비교')}</p></div></div>{platformExpenseLoading?<div className="empty-panel compact">{tr('正在读取平台费用…','플랫폼 비용을 불러오는 중…')}</div>:renderPeriodTable(monthPlatformSummary,'month')}</div>}
   </section>
   <section className="weekly-period-section weekly-year-section">
    <div className="weekly-period-heading"><div><span className="weekly-period-kicker">{tr('YEAR TO DATE','연간 누계')}</span><h2>{tr('年度累计','연간 누계')}</h2><p>{yearStart} ~ {today} · {tr('销售按已导入日期累计','업로드된 매출 날짜 기준 누계')}</p></div><span className="weekly-period-stamp">{tr('全年经营状态','연간 상태')}</span></div>
    <div className="weekly-summary-grid">
     <div className="weekly-summary-card"><small>{tr('公司年度销售额','회사 연간 매출')}</small><strong>{moneyText(totalYearSales)}</strong><span>{tr('金蝶 · 不含税','金蝶 · 부가세 제외')}</span></div>
     <div className="weekly-summary-card"><small>{tr('四个平台年度销售额','4개 플랫폼 연간 매출')}</small><strong>{moneyText(yearOnlineSales)}</strong><span>{tr('截至','기준일')} {today}</span></div>
     {canViewPlatformCosts&&<div className="weekly-summary-card"><small>{tr('平台年度支出','플랫폼 연간 지출')}</small><strong>{platformExpenseLoading?'…':yearExpenseReady?moneyText(yearExpenseTotal):'—'}</strong><span>{latestExpenseMonth?tr('费用数据截至','비용 자료 기준')+' '+latestExpenseMonth:tr('费用数据待导入','비용 자료 미반영')}</span></div>}
     {canViewPlatformCosts&&<div className="weekly-summary-card weekly-summary-card-accent"><small>{tr('平台支出 / 同期平台销售额','플랫폼 지출 / 동일 기간 매출')}</small><strong>{platformExpenseLoading?'…':yearExpenseRate===null?'—':yearExpenseRate.toFixed(2)+'%'}</strong><span>{latestExpenseMonth?tr('按费用覆盖月份匹配销售额','비용 반영 월과 동일한 매출로 계산'):tr('暂无可匹配费用期间','비용 비교 기간 없음')}</span></div>}
    </div>
    {canViewPlatformCosts&&<div className="weekly-period-detail"><div className="weekly-subheading"><div><h3>{tr('年度平台累计结构','연간 플랫폼 누계 구조')}</h3><p>{tr('平台销售额累计至今日；费用率按费用已覆盖月份匹配，避免跨期间比较。','플랫폼 매출은 오늘까지 누계. 비용 비중은 비용이 반영된 월과 동일한 기간의 매출로 계산해 기간 차이를 방지합니다.')}</p></div></div>{platformExpenseLoading?<div className="empty-panel compact">{tr('正在读取平台费用…','플랫폼 비용을 불러오는 중…')}</div>:renderPeriodTable(yearPlatformSummary,'year')}</div>}
   </section>
  </>}
  <details className="weekly-edit-details"><summary>{tr('展开：本周执行计划与负责人汇报','펼치기: 주간 실행계획 및 담당자 보고')}</summary>
   <section className="panel weekly-work-panel"><div className="panel-head"><div><h2>{tr('本周工作安排','금주 업무')}</h2><p>{tr('记录本周执行事项、需要管理层决策的内容及负责人进度','금주 실행 업무, 경영진 결정사항, 담당자별 진행상황 기록')}</p></div><span className="tag">{weekStart} ~ {weekEnd}</span></div>
    {meetingLoading?<div className="empty-panel compact">{tr('正在读取会议记录…','회의 기록을 읽는 중…')}</div>:<>
     <div className="weekly-edit-grid">
      <div className="weekly-edit-box"><label>{tr('本周主要工作','금주 주요업무')}</label>{textArea('thisWeekPlan',tr('按产品供应、市场渠道、品牌与数据、运营管理分类填写…','제품·생산, 마케팅·채널, 브랜드·데이터, 운영관리 순으로 정리…'),5)}</div>
      <div className="weekly-edit-box weekly-edit-priority"><label>{tr('本周重点及决策事项','금주 중점 및 의사결정 사항')}</label>{textArea('priority',tr('填写本周优先推进、需要协调或由管理层决定的事项…','이번 주 우선 추진·조율 또는 경영진 결정이 필요한 사항…'),5)}</div>
     </div>
     <div className="weekly-owner-grid"><div className="weekly-edit-box"><label>赵冬雪</label>{textArea('xiaoxue',tr('供应链、供应商排产、工厂生产、出货及进口跟进…','공급망, 협력사 생산계획, 공장 생산, 출고 및 수입 진행사항…'),4)}</div><div className="weekly-edit-box"><label>周晓琴</label>{textArea('zhouXiaoqin',tr('填写本人负责事项、当前进度、交付内容及完成时间…','담당 업무, 현재 진행상황, 결과물 및 완료 예정일…'),4)}</div><div className="weekly-edit-box"><label>张冬冬</label>{textArea('zhangDongdong',tr('填写本人负责事项、当前进度、交付内容及完成时间…','담당 업무, 현재 진행상황, 결과물 및 완료 예정일…'),4)}</div></div>
    </>}
    {canEdit&&<div className="weekly-save-row"><button onClick={save} disabled={saving||meetingLoading}>{saving?tr('保存中…','저장 중…'):tr('保存本周会议内容','이번 주 회의 내용 저장')}</button>{message&&<span>{message}</span>}</div>}
   </section>
  </details>
  <details className="weekly-edit-details"><summary>{tr('展开：本月重要日程','펼치기: 이번 달 중요 일정')}</summary>
   <section className="panel"><div className="panel-head"><div><h2>{tr(month.slice(5)+'月重要日程',Number(month.slice(5))+'월 중요 일정')}</h2><p>{tr('管理员登记日期、事项与说明，保存后全体员工共享查看','관리자가 날짜·일정·설명을 등록하면 전 직원에게 공유됩니다.')}</p></div><span className="tag">{month}</span></div>
    {canEdit&&<form onSubmit={addEvent} className="weekly-event-form"><input type="date" value={eventDate} min={monthStart} max={monthEnd} onChange={e=>setEventDate(e.target.value)} required/><input value={eventTitle} onChange={e=>setEventTitle(e.target.value)} placeholder={tr('重要日程 / 会议 / 截止事项','중요 일정 / 회의 / 마감 업무')} required/><input value={eventNote} onChange={e=>setEventNote(e.target.value)} placeholder={tr('说明（可选）','설명(선택)')}/><button type="submit" disabled={eventSaving}>{eventSaving?tr('保存中…','저장 중…'):tr('添加日程','일정 추가')}</button></form>}
    <div className="weekly-calendar-grid">{['日','一','二','三','四','五','六'].map(d=><div className="weekly-calendar-day-name" key={d}>{d}</div>)}{calendarCells.map((day,i)=>{const date=day?month+'-'+String(day).padStart(2,'0'):null;const dayEvents=date?(eventsByDate[date]||[]):[];return <div className={'weekly-calendar-cell'+(date===today?' is-today':'')} key={i}>{day&&<><b>{day}</b>{dayEvents.map(ev=><div className="weekly-calendar-event" key={ev.id} title={ev.note||ev.title}>{ev.title}{canEdit&&<button type="button" onClick={()=>deleteEvent(ev.id)}>×</button>}</div>)}</>}</div>})}</div>
    {events.length===0&&<div className="empty-panel compact">{tr('本月尚无已登记的重要日程','이번 달 등록된 중요 일정이 없습니다.')}</div>}
   </section>
  </details>
 </div>;
}
function AnnualReport({supabase}) {
 const [rows,setRows]=useState([]),[annual,setAnnual]=useState([]),[error,setError]=useState('');
 useEffect(()=>{
  Promise.all([
   supabase.from('v_sales_period_total').select('period_start,period_end,sales_qty,gross_amount,refund_amount,net_amount,gift_qty,platform_count').eq('period_type','monthly').order('period_start',{ascending:false}).limit(60),
   supabase.from('v_sales_period_total').select('period_start,period_end,sales_qty,gross_amount,refund_amount,net_amount,gift_qty,platform_count').eq('period_type','annual').order('period_start',{ascending:false})
  ]).then(([m,a])=>{if(m.error||a.error)setError(m.error?.message||a.error?.message);else{setRows(m.data||[]);setAnnual(a.data||[]);}});
 },[]);
 return <section className="panel"><div className="panel-head"><div><h2>四平台年度销售汇总</h2><p>仅汇总四个平台原始数据，用于金蝶导入及平台销售核对；不作为公司财务收入，缺少日快照的月份使用原有确认月报</p></div><span className="tag">{rows.length} 个月度期间</span></div>{error&&<div className="error">{error}</div>}
 {annual.length?<div className="metrics">{annual.map(y=><Metric key={y.period_start} label={y.period_start.slice(0,4)+' 年销售净额'} value={'¥'+money(y.net_amount)} hint={'销量 '+count(y.sales_qty)+' · 赠品 '+count(y.gift_qty)}/>)}</div>:<div className="empty-panel compact">暂无年度数据</div>}
 {rows.length?<div className="table-wrap" style={{marginTop:18}}><table className="sales-table"><thead><tr><th>月份</th><th>商品销售额</th><th>退款金额</th><th>销售净额</th><th>销量</th><th>赠品</th><th>平台覆盖</th></tr></thead><tbody>{[...rows].reverse().map(r=><tr key={r.period_start}><td>{r.period_start?.slice(0,7)}</td><td>¥{money(r.gross_amount)}</td><td>¥{money(r.refund_amount)}</td><td className="strong-cell">¥{money(r.net_amount)}</td><td>{count(r.sales_qty)}</td><td>{count(r.gift_qty)}</td><td>{r.platform_count}/4</td></tr>)}</tbody></table></div>:null}
 </section>;
}

function ManagementExtra({page}) {
 return <div>
 {page==='finance'&&<><section className="panel"><div className="panel-head"><div><h2>财务与利润管理</h2><p>金额统一采用不含税口径；未导入的数据不显示推算值</p></div><span className="tag">资料待导入</span></div><div className="metrics"><Metric label="产品成本率" value="—" hint="等待库存余额表"/><Metric label="营销费用率" value="—" hint="等待营销费用明细"/><Metric label="人工费用率" value="—" hint="等待工资及社保数据"/><Metric label="营业利润率（参考）" value="—" hint="等待完整利润表"/></div></section><section className="panel"><div className="panel-head"><div><h2>月度财务数据来源</h2><p>资料齐全后自动形成月报、季度及年度趋势</p></div></div><div className="finance-source-grid"><div><b>销售收入</b><span>平台已确认销售净额</span><small>已接入</small></div><div><b>产品成本</b><span>库存余额表、出库成本</span><small>待上传</small></div><div><b>营销费用</b><span>平台推广、达人、活动费用</span><small>待上传</small></div><div><b>人工与社保</b><span>工资、社保及福利</span><small>待上传</small></div><div><b>其他费用</b><span>物流、租金、办公及服务费</span><small>待上传</small></div><div><b>库存周转</b><span>期初、入库、出库、期末</span><small>待上传</small></div></div></section><section className="panel"><div className="panel-head"><div><h2>利润指标计算口径</h2></div></div><div className="rules"><div><b>产品成本率</b><span>产品销售成本 ÷ 不含税销售收入</span></div><div><b>营销费用率</b><span>营销推广费用 ÷ 不含税销售收入</span></div><div><b>人工费用率</b><span>工资、社保及福利 ÷ 不含税销售收入</span></div><div><b>营业利润率（参考）</b><span>营业利润（参考） ÷ 不含税销售收入；扣除产品成本、销售费用、管理费用及财务费用</span></div></div></section></>}
 {page==='people'&&<><section className="panel"><div className="panel-head"><div><h2>组织与人事管理</h2><p>当前尚未导入人员、薪酬及绩效数据</p></div><span className="tag">资料待建立</span></div><div className="finance-source-grid"><div><b>人员编制</b><span>部门、岗位、在岗人数</span><small>待建立</small></div><div><b>人工成本</b><span>工资、奖金、社保及福利</span><small>待建立</small></div><div><b>招聘与离职</b><span>岗位需求、到岗及离职情况</span><small>待建立</small></div><div><b>绩效与目标</b><span>部门目标、负责人及完成率</span><small>待建立</small></div></div></section><section className="panel"><div className="panel-head"><div><h2>重点工作管理</h2><p>后续统一记录负责人、截止时间、进度及决策要求</p></div></div><div className="empty-panel compact">管理事项录入区待连接；不会虚构工作进度。</div></section></>}
 </div>;
}

function MappingManager({supabase,membership}) {
  const [rows,setRows]=useState([]),[platform,setPlatform]=useState('all'),[search,setSearch]=useState('');
  const [editing,setEditing]=useState(''),[draft,setDraft]=useState([]),[error,setError]=useState(''),[message,setMessage]=useState('');
  const [newPlatform,setNewPlatform]=useState('tmall'),[newExternal,setNewExternal]=useState('');
  const [newParts,setNewParts]=useState([{code:'C-69',kind:'sales',factor:1,share:1}]);
  const canEdit=['admin','editor'].includes(membership?.role);
  const productOptions=Object.keys(PRODUCTS).sort();
  const platformMeta={tmall:'sku',jd:'itemNo',douyin:'productId',xhs:'specId'};
  async function load(){
    const {data,error}=await supabase.from('platform_mappings').select('platform,external_key,mapping_json,updated_at').order('platform').order('external_key').limit(5000);
    if(error)setError(error.message);else{setRows(data||[]);setError('');}
  }
  useEffect(()=>{load();},[]);
  const visible=rows.filter(r=>(platform==='all'||r.platform===platform)&&((r.external_key+' '+JSON.stringify(r.mapping_json||[])).toLowerCase().includes(search.toLowerCase())));
  function externalKey(p,value){
    const v=String(value||'').trim();
    if(!v)return '';
    if(/^(sku|itemId|itemNo|productId|specId):/i.test(v))return v;
    return platformMeta[p]+':'+v;
  }
  function beginEdit(row){
    const parts=Array.isArray(row.mapping_json)?row.mapping_json:[];
    setDraft(parts.map(x=>({code:x.kind==='exclude'?'':String(x.code||''),kind:x.kind||'sales',factor:Number(x.factor??1),share:Number(x.share??0)})));
    setEditing(row.platform+'|'+row.external_key);setError('');setMessage('');
  }
  function partEditor(parts,setter){
    return <div className="mapping-edit-list">{parts.map((part,index)=><div className="mapping-edit-row" key={index}>
      <select aria-label="产品" value={part.code} disabled={part.kind==='exclude'} onChange={e=>setter(prev=>prev.map((x,i)=>i===index?{...x,code:e.target.value}:x))}>
        <option value="">选择产品</option>{productOptions.map(code=><option key={code} value={code}>{code} · {PRODUCTS[code].name}（{PRODUCTS[code].spec}）</option>)}
      </select>
      <select aria-label="类型" value={part.kind} onChange={e=>setter(prev=>prev.map((x,i)=>i===index?{...x,kind:e.target.value,share:e.target.value==='sales'?(x.share||1):0}:x))}>
        <option value="sales">销售商品</option><option value="gift">赠品</option><option value="exclude">非商品排除</option>
      </select>
      <label>数量<input type="number" min="0" step="1" value={part.factor} onChange={e=>setter(prev=>prev.map((x,i)=>i===index?{...x,factor:Number(e.target.value)}:x))}/></label>
      <label>销售分配 %<input type="number" min="0" step="0.01" value={Number(part.share||0)*100} disabled={part.kind!=='sales'} onChange={e=>setter(prev=>prev.map((x,i)=>i===index?{...x,share:Number(e.target.value)/100}:x))}/></label>
      <button type="button" className="danger secondary" onClick={()=>setter(prev=>prev.filter((_,i)=>i!==index))}>移除</button>
    </div>)}
    <button type="button" className="secondary" onClick={()=>setter(prev=>[...prev,{code:'C-69',kind:'sales',factor:1,share:1}])}>＋ 添加产品 / 赠品</button>
    </div>;
  }
  async function save(row){
    setError('');setMessage('');
    if(!draft.length){setError('至少保留一条产品规则；若要删除整条映射，请使用删除按钮。');return;}
    if(draft.some(x=>x.kind!=='exclude'&&(!x.code||!PRODUCTS[x.code]))){setError('请选择有效的 Ciracle 产品。');return;}
    if(draft.some(x=>!Number.isFinite(Number(x.factor))||Number(x.factor)<0||!Number.isFinite(Number(x.share))||Number(x.share)<0)){setError('数量和销售分配比例不能为负数。');return;}
    const lookup=row.external_key.split(':')[0],externalCode=row.external_key.slice(row.external_key.indexOf(':')+1);
    const mapping=draft.map(x=>({code:x.kind==='exclude'?'__EXCLUDE__':x.code,kind:x.kind,factor:Number(x.factor),share:x.kind==='sales'?Number(x.share):0,lookup,platform:row.platform,externalCode}));
    const {error}=await supabase.from('platform_mappings').update({mapping_json:mapping,updated_at:new Date().toISOString()}).eq('platform',row.platform).eq('external_key',row.external_key);
    if(error)setError(error.message);else{setMessage('매핑을 저장했습니다. 이후 새 업로드 미리보기부터 적용됩니다.');setEditing('');await load();}
  }
  async function addMapping(e){
    e.preventDefault();setError('');setMessage('');
    const key=externalKey(newPlatform,newExternal);
    if(!key){setError('플랫폼 상품 코드를 입력하세요.');return;}
    if(rows.some(r=>r.platform===newPlatform&&r.external_key===key)){setError('이미 등록된 외부 코드입니다. 아래 목록에서 수정하세요.');return;}
    if(!newParts.length||newParts.some(x=>x.kind!=='exclude'&&(!x.code||!PRODUCTS[x.code]))){setError('제품을 선택하거나 비상품 제외 규칙을 설정하세요.');return;}
    const lookup=key.split(':')[0],externalCode=key.slice(key.indexOf(':')+1);
    const mapping=newParts.map(x=>({code:x.kind==='exclude'?'':x.code,kind:x.kind,factor:Number(x.factor),share:x.kind==='sales'?Number(x.share):0,lookup,platform:newPlatform,externalCode}));
    const {error}=await supabase.from('platform_mappings').insert({platform:newPlatform,external_key:key,mapping_json:mapping,updated_at:new Date().toISOString()});
    if(error)setError(error.message);else{setMessage('새 매핑을 추가했습니다.');setNewExternal('');setNewParts([{code:'C-69',kind:'sales',factor:1,share:1}]);await load();}
  }
  async function removeMapping(row){
    if(!canEdit)return;
    if(!window.confirm('삭제할까요? '+platformNames[row.platform]+' · '+row.external_key+' 매핑 전체가 삭제됩니다.'))return;
    const {error}=await supabase.from('platform_mappings').delete().eq('platform',row.platform).eq('external_key',row.external_key);
    if(error)setError(error.message);else{setMessage('매핑을 삭제했습니다. 기존 확정 매출 데이터는 변경되지 않습니다.');setEditing('');await load();}
  }
  const describePart=x=>x.kind==='exclude'?'비상품 제외':(x.kind==='gift'?'증정':'판매')+' · '+(x.code||'—')+' × '+(x.factor??1)+(x.kind==='sales'?' · 매출배분 '+(Number(x.share||0)*100).toFixed(2)+'%':'');
  return <section className="panel">
    <div className="panel-head"><div><h2>产品编码映射</h2><p>플랫폼 상품코드에 CIRACLE 제품을 선택하고 수량을 지정합니다. JSON/코드 직접 편집은 사용하지 않습니다.</p></div><span className="tag">{rows.length} 条规则</span></div>
    <div className="metrics mapping-stats">{['tmall','jd','douyin','xhs'].map(p=><Metric key={p} label={platformNames[p]} value={count(rows.filter(r=>r.platform===p).length)} hint="已登记外部编码键"/>)}</div>
    {canEdit&&<div className="panel mapping-maintenance">
      <div className="panel-head"><div><h3>新增商品映射</h3><p>选择平台、输入平台商品编码，再选择对应的销售产品或赠品及数量。</p></div></div>
      <form className="upload-form" onSubmit={addMapping}>
        <div className="upload-grid">
          <label>平台<select value={newPlatform} onChange={e=>setNewPlatform(e.target.value)}><option value="tmall">天猫</option><option value="jd">京东</option><option value="douyin">抖音</option><option value="xhs">小红书</option></select></label>
          <label>平台商品编码<input value={newExternal} onChange={e=>setNewExternal(e.target.value)} placeholder={newPlatform==='tmall'?'SKU / 商品ID':newPlatform==='jd'?'商品编号':newPlatform==='xhs'?'规格ID':'商品ID'} required/></label>
        </div>
        {partEditor(newParts,setNewParts)}
        <button type="submit">保存新增映射</button>
      </form>
    </div>}
    <div className="mapping-toolbar"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="搜索外部商品编码或内部产品代码"/><select value={platform} onChange={e=>setPlatform(e.target.value)}><option value="all">全部平台</option><option value="tmall">天猫</option><option value="jd">京东</option><option value="douyin">抖音</option><option value="xhs">小红书</option></select><button className="secondary" onClick={load}>刷新</button></div>
    {message&&<div className="success">{message}</div>}{error&&<div className="error">{error}</div>}
    {visible.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>平台</th><th>外部编码键</th><th>映射产品与数量</th><th>操作</th></tr></thead><tbody>{visible.map(row=>{const k=row.platform+'|'+row.external_key,parts=Array.isArray(row.mapping_json)?row.mapping_json:[];return <tr key={k}><td>{platformNames[row.platform]||row.platform}</td><td><code>{row.external_key}</code></td><td>{editing===k?partEditor(draft,setDraft):<div className="mapping-parts">{parts.map((x,i)=><span key={i} className={x.kind==='gift'?'gift-chip':x.kind==='exclude'?'exclude-chip':'sales-chip'}>{describePart(x)}</span>)}</div>}</td><td>{editing===k?<><button type="button" onClick={()=>save(row)}>保存</button><button type="button" className="secondary" onClick={()=>setEditing('')}>取消</button></>:<><button type="button" className="secondary" disabled={!canEdit} onClick={()=>beginEdit(row)}>编辑</button><button type="button" className="danger" disabled={!canEdit} onClick={()=>removeMapping(row)}>删除</button></>}</td></tr>})}</tbody></table></div>:<div className="empty-panel compact">没有符合条件的映射规则</div>}
    <div className="upload-note"><b>规则口径</b><span>销售商品按分配比例拆分金额，赠品只计数量，非商品排除；删除或修改映射不会自动改写历史已确认数据。</span></div>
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

function Brand(){return <div className="brand"><img className="brand-logo" src={`${import.meta.env.BASE_URL}ciracle-logo.svg`} alt="Ciracle 稀拉克儿"/></div>}
function Metric({label,value,hint}){return <article className="metric"><span>{label}</span><strong>{value}</strong><small>{hint}</small></article>}

createRoot(document.getElementById('root')).render(<App/>);
