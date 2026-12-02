import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import * as XLSX from 'xlsx';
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
  const [activePage, setActivePage] = useState('overview');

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
    <aside className="sidebar"><Brand/><div className="nav-label">经营分析</div><div className={"nav-item "+(activePage==='overview'?'active':'')} onClick={()=>setActivePage('overview')}>经营总览</div><div className="nav-item" onClick={()=>setActivePage('platform')}>平台销售分析</div><div className="nav-label">数据管理</div><div className={"nav-item "+(activePage==='upload'?'active':'')} onClick={()=>setActivePage('upload')}>Excel 数据导入</div><div className="nav-item" onClick={()=>setActivePage('mapping')}>产品编码映射</div><div className="nav-item" onClick={()=>setActivePage('history')}>导入版本记录</div><div className="sidebar-foot">上海稀拉克儿生物科技有限公司<br/>CIRACLE · 管理驾驶舱</div></aside>
    <main className="main"><header className="topbar"><div><div className="eyebrow">CIRACLE · MANAGEMENT REPORT</div><h1>经营总览</h1><p>线上渠道销售数据分析</p></div><div className="user-area"><span>{membership?.display_name || session.user.email} · {membership?.role}</span><button className="logout" onClick={signOut}>退出</button></div></header>
      <section className="status"><span className="dot ok"></span><div><b>数据库已连接 · 已验证成员权限</b><p>仅显示已确认的月度报表；历史原始上传记录保持不变。</p></div></section>
      {activePage==='upload' ? <UploadPanel supabase={supabase} session={session} membership={membership}/> : activePage==='overview' || activePage==='platform' ? <><section className="section-head"><div><h2>最新确认月报</h2><p>{report ? report.week_start + ' 至 ' + report.week_end : '尚无可显示的月度报表'}</p></div><span className="tag">{report?.id || (reportState === 'loading' ? '读取中' : '等待数据')}</span></section>
      {report ? <><div className="metrics"><Metric label="商品销售额" value={'¥' + money(totals.amount)} hint="原始销售金额"/><Metric label="退款金额" value={'¥' + money(totals.refunds)} hint="退款及退货金额"/><Metric label="销售净额" value={'¥' + money(totals.adjusted)} hint="销售额扣除退款及调整"/><Metric label="商品销量" value={count(totals.qty)} hint="商品销售件数"/></div><div className="metrics secondary-metrics"><Metric label="赠品数量" value={count(totals.gifts)} hint="独立统计，不计入商品销量"/><Metric label="其他调整" value={'¥' + money(totals.adjustments)} hint="按已确认报表记录"/></div></> : <div className="empty-panel">{reportState === 'loading' ? '正在读取已确认的月度报表…' : reportState === 'error' ? '报表读取异常，请检查数据权限。' : '数据库中暂无已确认的月度报表。'}</div>}
      <section className="panel"><div className="panel-head"><div><h2>平台销售表现</h2><p>仅统计当前确认月报对应批次的原始商品明细</p></div><span className="tag">{platformRows.length ? '批次明细' : '暂无明细'}</span></div>{platformRows.length ? <div className="table-wrap"><table className="sales-table"><thead><tr><th>平台</th><th>商品销售额</th><th>退款金额</th><th>销售净额</th><th>销量</th><th>赠品</th></tr></thead><tbody>{platformRows.map(row=><tr key={row.platform}><td>{platformNames[row.platform] || row.platform}</td><td>¥{money(row.amount)}</td><td>¥{money(row.refunds)}</td><td className="strong-cell">¥{money(row.adjusted)}</td><td>{count(row.qty)}</td><td>{count(row.gifts)}</td></tr>)}</tbody></table></div> : <div className="empty-panel compact">当前月报批次没有可读取的平台明细。</div>}</section>
      <section className="panel"><div className="panel-head"><div><h2>统一数据规则</h2><p>经营报表统计原则</p></div></div><div className="rules"><div><b>重复数据</b><span>同一来源、同一期间仅选一个有效版本，原始上传记录保留。</span></div><div><b>非商品收入</b><span>952765037457 归类为会员注册收入，不计入商品销售额、销量及赠品。</span></div><div><b>产品编码</b><span>英文编码不区分大小写，f-31 与 F-31 视为同一产品。</span></div><div><b>期间汇总</b><span>周、月、年报表基于原始订单明细重算，不叠加重叠快照。</span></div></div></section>
      {error && <div className="error inline-error">{error}</div>}{activePage==='platform' && <section className="panel"><div className="panel-head"><div><h2>平台销售明细</h2><p>当前最新确认月报 · 按平台汇总</p></div></div>{platformRows.length ? <div className="table-wrap"><table className="sales-table"><thead><tr><th>平台</th><th>商品销售额</th><th>退款金额</th><th>销售净额</th><th>销量</th><th>赠品</th></tr></thead><tbody>{platformRows.map(row=><tr key={row.platform}><td>{platformNames[row.platform] || row.platform}</td><td>¥{money(row.amount)}</td><td>¥{money(row.refunds)}</td><td className="strong-cell">¥{money(row.adjusted)}</td><td>{count(row.qty)}</td><td>{count(row.gifts)}</td></tr>)}</tbody></table></div> : <div className="empty-panel compact">暂无平台明细</div>}</section>} </> : activePage==='mapping' ? <section className="panel"><h2>产品编码映射</h2><p>此模块将在原始文件导入及字段识别验证完成后启用。英文代码统一按小写标准化，f-31 与 F-31 视为同一编码。</p></section> : <UploadHistory supabase={supabase}/>}<footer>内部经营管理报表 · CIRACLE</footer>
    </main>
  </div>;
}


function UploadPanel({supabase,session,membership}) {
  const [platform,setPlatform]=useState('tmall');
  const [periodStart,setPeriodStart]=useState('');
  const [periodEnd,setPeriodEnd]=useState('');
  const [file,setFile]=useState(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [err,setErr]=useState('');
  const [recent,setRecent]=useState([]);
  const canUpload=['admin','editor'].includes(membership?.role);
  async function loadRecent(){
    const {data,error}=await supabase.from('source_files').select('id,file_name,source_platform,reporting_period_start,reporting_period_end,status,uploaded_at,metadata').order('uploaded_at',{ascending:false}).limit(8);
    if(!error) setRecent(data||[]);
  }
  useEffect(()=>{loadRecent()},[]);
  async function doUpload(e){
    e.preventDefault(); setErr('');setMessage('');
    if(!canUpload){setErr('当前账户只有查看权限，不能上传文件。');return;}
    if(!file||!periodStart||!periodEnd){setErr('请选择文件并填写完整的统计期间。');return;}
    if(periodEnd<periodStart){setErr('统计期间结束日期不能早于开始日期。');return;}
    const ext=(file.name.split('.').pop()||'').toLowerCase();
    if(!['xlsx','xls','csv'].includes(ext)){setErr('目前支持 .xlsx、.xls、.csv 文件。');return;}
    if(file.size>50*1024*1024){setErr('文件不能超过 50MB。');return;}
    setBusy(true);
    try{
      const bytes=await file.arrayBuffer();
      const digest=await crypto.subtle.digest('SHA-256',bytes);
      const sha=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');
      const {data:dup,error:dupErr}=await supabase.from('source_files').select('id,file_name').contains('metadata',{sha256:sha,parser_version:2}).limit(1);
      if(dupErr) throw dupErr;
      if(dup?.length){throw new Error('检测到完全相同的文件已上传（'+dup[0].file_name+'），为避免重复统计，本次未重复保存。');}
      let workbook;
      let sheetName;
      let rows;
      if(ext==='csv'){
        const hasUtf8Bom=bytes.length>=3 && bytes[0]===0xef && bytes[1]===0xbb && bytes[2]===0xbf;
        let csvText='';
        if(hasUtf8Bom){
          csvText=new TextDecoder('utf-8').decode(bytes);
        }else{
          try{csvText=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
          catch{csvText=new TextDecoder('gb18030').decode(bytes);}
        }
        const firstLine=csvText.split(/\r?\n/,1)[0]||'';
        const tabs=(firstLine.match(/\t/g)||[]).length;
        const commas=(firstLine.match(/,/g)||[]).length;
        const delimiter=tabs>commas?'\t':',';
        workbook=XLSX.read(csvText,{type:'string',FS:delimiter,cellDates:true});
        sheetName=workbook.SheetNames[0];
        if(!sheetName) throw new Error('CSV 文件中没有可读取的数据。');
        const sheet=workbook.Sheets[sheetName];
        rows=XLSX.utils.sheet_to_json(sheet,{defval:null,raw:false});
        rows=rows.map(row=>Object.fromEntries(Object.entries(row).filter(([key])=>key.trim()!=='')));
      }else{
        workbook=XLSX.read(bytes,{type:'array',cellDates:true});
        sheetName=workbook.SheetNames[0];
        if(!sheetName) throw new Error('文件中没有可读取的工作表。');
        const sheet=workbook.Sheets[sheetName];
        rows=XLSX.utils.sheet_to_json(sheet,{defval:null,raw:false});
      }
      if(!rows.length) throw new Error('首个工作表没有可读取的数据行。');
      const clean=rows.map((r)=>Object.fromEntries(Object.entries(r).map(([k,v])=>[String(k),v instanceof Date?v.toISOString():v])));
      const path='raw/'+session.user.id+'/'+sha+'.v2.'+ext;
      const {error:storageErr}=await supabase.storage.from('ciracle-private-files').upload(path,file,{contentType:file.type||'application/octet-stream',upsert:false});
      if(storageErr) throw storageErr;
      const {data:source,error:sourceErr}=await supabase.from('source_files').insert({
        file_name:file.name,storage_path:path,source_platform:platform,
        reporting_period_start:periodStart,reporting_period_end:periodEnd,
        uploaded_by:session.user.id,status:'uploaded',
        metadata:{sha256:sha,parser_version:2,file_size:file.size,sheet_name:sheetName,source_row_count:clean.length,upload_stage:'raw_archive'}
      }).select('id').single();
      if(sourceErr) throw sourceErr;
      const {data:batch,error:batchErr}=await supabase.from('import_batches').insert({
        source_file_id:source.id,batch_name:platform+'_'+periodStart+'_'+periodEnd+'_'+file.name,
        source_platform:platform,period_start:periodStart,period_end:periodEnd,status:'pending',
        row_count:clean.length,accepted_count:0,rejected_count:0,created_by:session.user.id,
        validation_report:{stage:'raw_archive',note:'原始行已保存，尚未进行字段映射及销售口径确认。',sheet_name:sheetName}
      }).select('id').single();
      if(batchErr) throw batchErr;
      const codeHeaders=['商品编码','商品代码','产品编码','产品代码','货品编码','sku','商品id','产品id','商家编码','编码'];
      const findCode=(obj)=>{const key=Object.keys(obj).find(k=>codeHeaders.some(h=>k.trim().toLowerCase()===h.toLowerCase())||/商品编码|产品编码|货品编码|商家编码/i.test(k));return key?String(obj[key]??'').trim()||null:null;};
      for(let i=0;i<clean.length;i+=500){
        const chunk=clean.slice(i,i+500).map((row,j)=>({
          batch_id:batch.id,source_row_number:i+j+2,platform,record_date:null,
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
      setMessage('上传成功：已安全保存原始文件及 '+clean.length.toLocaleString('zh-CN')+' 行原始数据。该批次尚未进入销售报表，等待字段映射与核验。');
      setFile(null);
      e.target.reset();
      await loadRecent();
    }catch(ex){setErr(ex.message||'上传失败，请检查文件格式和数据权限。');}
    finally{setBusy(false);}
  }
  return <section className="panel upload-panel">
    <div className="panel-head"><div><h2>Excel 数据导入</h2><p>保存原始文件与原始行，不直接覆盖已确认报表</p></div><span className="tag">原始数据归档</span></div>
    {!canUpload && <div className="error">当前账户为只读角色，无法上传。</div>}
    <form onSubmit={doUpload} className="upload-form">
      <div className="upload-grid">
        <label>销售平台<select value={platform} onChange={e=>setPlatform(e.target.value)}><option value="tmall">天猫</option><option value="jd">京东</option><option value="douyin">抖音</option><option value="xhs">小红书</option></select></label>
        <label>统计开始日期<input type="date" value={periodStart} onChange={e=>setPeriodStart(e.target.value)} required/></label>
        <label>统计结束日期<input type="date" value={periodEnd} onChange={e=>setPeriodEnd(e.target.value)} required/></label>
      </div>
      <label className="file-pick">选择 Excel / CSV 文件<input type="file" accept=".xlsx,.xls,.csv" onChange={e=>setFile(e.target.files?.[0]||null)} required/><small>{file?file.name+' · '+(file.size/1024/1024).toFixed(2)+' MB':'支持 XLSX、XLS、CSV，最大 50MB；读取首个工作表'}</small></label>
      <div className="upload-note"><b>导入保护规则</b><span>文件 SHA-256 完全相同则拒绝重复上传；原文件存入私有空间；原始行单独归档；本阶段不改动旧批次、不生成正式销售金额。</span></div>
      <button type="submit" disabled={busy||!canUpload}>{busy?'正在上传并归档…':'上传并保存原始数据'}</button>
    </form>
    {message&&<div className="success">{message}</div>}{err&&<div className="error">{err}</div>}
    <div className="recent-head"><h3>最近上传记录</h3><button type="button" className="secondary" onClick={loadRecent}>刷新</button></div>
    <UploadRows rows={recent}/>
  </section>;
}
function UploadRows({rows}) {
  return rows.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>文件名</th><th>平台</th><th>统计期间</th><th>状态</th><th>上传时间</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{r.file_name}</td><td>{{tmall:'天猫',jd:'京东',douyin:'抖音',xhs:'小红书'}[r.source_platform]||r.source_platform}</td><td>{r.reporting_period_start||'-'} 至 {r.reporting_period_end||'-'}</td><td>{r.status}</td><td>{new Date(r.uploaded_at).toLocaleString('zh-CN')}</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">暂无上传记录</div>;
}
function UploadHistory({supabase}) {
 const [rows,setRows]=useState([]); const [error,setError]=useState('');
 useEffect(()=>{supabase.from('import_batches').select('id,batch_name,source_platform,period_start,period_end,status,row_count,accepted_count,rejected_count,created_at').order('created_at',{ascending:false}).limit(30).then(({data,error})=>{if(error)setError(error.message);else setRows(data||[]);});},[]);
 return <section className="panel"><div className="panel-head"><div><h2>导入版本记录</h2><p>所有原始导入批次均保留，不覆盖历史记录</p></div></div>{error?<div className="error">{error}</div>:<UploadRows rows={rows.map(r=>({...r,file_name:r.batch_name,source_platform:r.source_platform,reporting_period_start:r.period_start,reporting_period_end:r.period_end,uploaded_at:r.created_at}))}/>}</section>;
}

function Brand(){return <div className="brand"><span className="mark">C</span><div><b>CIRACLE</b><small>SALES COMPASS</small></div></div>}
function Metric({label,value,hint}){return <article className="metric"><span>{label}</span><strong>{value}</strong><small>{hint}</small></article>}

createRoot(document.getElementById('root')).render(<App/>);
