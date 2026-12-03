import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import * as XLSX from 'xlsx';
import { suggestFields } from './lib/import-engine.ts';
import { buildMappingOverrides, dateKey, parsePlatformFile, previewPlatformImport } from './lib/import-preview.js';
import './style.css';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

const money = (value) => Number(value || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const count = (value) => Number(value || 0).toLocaleString('zh-CN');
const platformNames = { tmall: '天猫', jd: '京东', douyin: '抖音', xhs: '小红书' };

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
    <aside className="sidebar"><Brand/><div className="nav-label">经营分析</div><div className={"nav-item "+(activePage==='overview'?'active':'')} onClick={()=>setActivePage('overview')}>经营总览</div><div className={"nav-item "+(activePage==='platform'?'active':'')} onClick={()=>setActivePage('platform')}>平台销售分析</div><div className={"nav-item "+(activePage==='annual'?'active':'')} onClick={()=>setActivePage('annual')}>年度经营分析</div><div className={"nav-item "+(activePage==='finance'?'active':'')} onClick={()=>setActivePage('finance')}>财务与利润管理</div><div className={"nav-item "+(activePage==='people'?'active':'')} onClick={()=>setActivePage('people')}>组织与重点事项</div><div className="nav-label">数据管理</div><div className={"nav-item "+(activePage==='upload'?'active':'')} onClick={()=>setActivePage('upload')}>Excel 数据导入</div><div className="nav-item" onClick={()=>setActivePage('mapping')}>产品编码映射</div><div className={"nav-item "+(activePage==='history'?'active':'')} onClick={()=>setActivePage('history')}>导入版本记录</div><div className={"nav-item "+(activePage==='translations'?'active':'')} onClick={()=>setActivePage('translations')}>翻译术语管理 / 번역 용어 관리</div><div className="sidebar-foot">上海稀拉克儿生物科技有限公司<br/>CIRACLE · 管理驾驶舱</div></aside>
    <main className="main"><header className="topbar"><div><div className="eyebrow">CIRACLE · MANAGEMENT REPORT</div><h1>经营总览</h1><p>线上渠道销售数据分析</p></div><div className="user-area"><span>{membership?.display_name || session.user.email} · {membership?.role}</span><button className="logout" onClick={signOut}>退出</button></div></header>
      <section className="status"><span className="dot ok"></span><div><b>数据库已连接 · 已验证成员权限</b><p>仅显示已确认的月度报表；历史原始上传记录保持不变。</p></div></section>
      {activePage==='annual' ? <AnnualReport supabase={supabase}/> : activePage==='finance' ? <FinanceDashboard supabase={supabase} session={session} membership={membership}/> : activePage==='people' ? <><ManagementExtra page={activePage}/><ManagementDashboard supabase={supabase} session={session} membership={membership} page={activePage}/></> : activePage==='upload' ? <UploadPanel supabase={supabase} session={session} membership={membership}/> : activePage==='overview' || activePage==='platform' ? <ManagementDashboard supabase={supabase} session={session} membership={membership} page={activePage}/> : activePage==='mapping' ? <MappingManager supabase={supabase} membership={membership}/> : activePage==='translations' ? <TranslationTerms supabase={supabase} session={session} membership={membership}/> : <UploadHistory supabase={supabase}/>} <footer>内部经营管理报表 · CIRACLE</footer>
    </main>
  </div>;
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
  const canUpload=['admin','editor'].includes(membership?.role);
  async function loadPending(){
    const {data:batches,error}=await supabase.from('import_batches').select('id,batch_name,source_file_id,source_platform,period_start,period_end,row_count,status,created_at').eq('status','pending').order('created_at',{ascending:false}).limit(30);
    if(error){setPreviewErr('대기 배치 목록을 읽지 못했습니다: '+error.message);return;}
    const ids=(batches||[]).map(x=>x.source_file_id).filter(Boolean);
    if(!ids.length){setPending([]);return;}
    const {data:files,error:fileError}=await supabase.from('source_files').select('id,file_name,storage_path').in('id',ids);
    if(fileError){setPreviewErr('원본 파일 정보를 읽지 못했습니다: '+fileError.message);return;}
    const byId=new Map((files||[]).map(x=>[x.id,x]));
    setPending((batches||[]).map(x=>({...x,...(byId.get(x.source_file_id)||{})})).filter(x=>x.storage_path));
  }
  async function loadRecent(){
    const {data,error}=await supabase.from('source_files').select('id,file_name,source_platform,reporting_period_start,reporting_period_end,status,uploaded_at,metadata').order('uploaded_at',{ascending:false}).limit(8);
    if(!error) setRecent(data||[]);
    await loadPending();
  }
  useEffect(()=>{loadRecent()},[]);
  async function previewBatch(batch){
    setPreviewBusy(batch.id);setPreview(null);setPreviewErr('');
    try{
      const {data:blob,error:downloadError}=await supabase.storage.from('ciracle-private-files').download(batch.storage_path);
      if(downloadError)throw downloadError;
      const original=new File([blob],batch.file_name||batch.batch_name,{type:blob.type||'application/octet-stream'});
      const parsed=await parsePlatformFile(original,batch.source_platform);
      const {data:mappings,error:mappingError}=await supabase.from('platform_mappings').select('platform,external_key,mapping_json').limit(5000);
      if(mappingError)throw mappingError;
      const overrides=buildMappingOverrides(mappings||[]);
      const result=previewPlatformImport(batch.source_platform,parsed.rows,parsed.headers,overrides);
      if(!result.ok)throw new Error(result.error||'원본 파일을 분석할 수 없습니다.');
      let comparison=null;
      const start=result.period_start,end=result.period_end;
      if(start&&end&&start.slice(0,7)===end.slice(0,7)){
        const [y,m]=start.split('-').map(Number);
        const monthStart=start.slice(0,7)+'-01';
        const monthEnd=new Date(Date.UTC(y,m,0)).toISOString().slice(0,10);
        if(start===monthStart&&end===monthEnd){
          const {data:confirmed,error:confirmedError}=await supabase.from('weekly_batches').select('id,week_start,week_end,totals_json').eq('period_type','monthly').eq('status','confirmed').eq('week_start',monthStart).eq('week_end',monthEnd).maybeSingle();
          if(confirmedError)throw confirmedError;
          if(confirmed){
            const [{data:lines,error:linesError},{data:gifts,error:giftsError}]=await Promise.all([
              supabase.from('sales_lines').select('quantity,source_amount,refund_amount,adjusted_amount').eq('batch_id',confirmed.id).eq('platform',batch.source_platform),
              supabase.from('gift_lines').select('quantity').eq('batch_id',confirmed.id).eq('platform',batch.source_platform)
            ]);
            if(linesError||giftsError)throw linesError||giftsError;
            const existing={
              amount:(lines||[]).reduce((n,x)=>n+Number(x.source_amount||0),0),
              refunds:(lines||[]).reduce((n,x)=>n+Number(x.refund_amount||0),0),
              adjusted:(lines||[]).reduce((n,x)=>n+Number(x.adjusted_amount||0),0),
              qty:(lines||[]).reduce((n,x)=>n+Number(x.quantity||0),0),
              gifts:(gifts||[]).reduce((n,x)=>n+Number(x.quantity||0),0)
            };
            comparison={report:confirmed,existing,difference:Object.fromEntries(Object.keys(existing).map(k=>[k,Number(result.totals[k]||0)-existing[k]]))};
          }
        }
      }
      setPreview({batch,headers:parsed.headers,sheetName:parsed.sheet_name,result,comparison,archivedPeriod:{start:batch.period_start,end:batch.period_end}});
    }catch(ex){setPreviewErr((batch.file_name||batch.batch_name)+' 分析失败: '+(ex.message||String(ex)));}
    finally{setPreviewBusy('');}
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
      const {data:dup,error:dupErr}=await supabase.from('source_files').select('id,file_name').contains('metadata',{sha256:sha,parser_version:4}).limit(1);
      if(dupErr) throw dupErr;
      if(dup?.length){throw new Error('检测到完全相同的文件已上传（'+dup[0].file_name+'），为避免重复统计，本次未重复保存。');}
      const parsed=await parsePlatformFile(file,platform);
      const sheetName=parsed.sheet_name;
      const fields=suggestFields(platform,parsed.headers);
      const rows=parsed.rows;
      const dates=rows.map(row=>dateKey(row[fields.date])||null);
      const validDates=dates.filter(Boolean).sort();
      const dateExceptions=rows.map((row,index)=>({row,date:dates[index],index})).filter(x=>!x.date&&Object.values(x.row).some(v=>String(v??'').trim())).map(x=>({source_row_number:Number(x.row.__source_row)||x.index+2,reason:fields.date?'date_parse_failed':'date_column_missing',value:fields.date?String(x.row[fields.date]??'').slice(0,80):null}));
      const dateInfo={header:fields.date||'',header_found:Boolean(fields.date),dates,period_start:validDates[0]||null,period_end:validDates[validDates.length-1]||null,valid_count:validDates.length,exception_count:dateExceptions.length,exceptions:dateExceptions.slice(0,200)};
      const clean=rows.map((r)=>Object.fromEntries(Object.entries(r).map(([k,v])=>[String(k).replace(/^\uFEFF/,'').trim(),v instanceof Date?v.toISOString():v])));
      const path='raw/'+session.user.id+'/'+sha+'.v4.'+ext;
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
    {!canUpload && <div className="error">当前账户为只读角色，无法上传。</div>}
    <form onSubmit={doUpload} className="upload-form">
      <div className="upload-grid upload-grid-single">
        <label>销售平台<select value={platform} onChange={e=>setPlatform(e.target.value)}><option value="tmall">天猫（账期）</option><option value="jd">京东（结算时间）</option><option value="douyin">抖音（结算时间）</option><option value="xhs">小红书（结算时间）</option></select></label>
      </div>
      <label className="file-pick">选择 Excel / CSV 文件<input type="file" accept=".xlsx,.xls,.csv" onChange={e=>setFile(e.target.files?.[0]||null)} required/><small>{file?file.name+' · '+(file.size/1024/1024).toFixed(2)+' MB':'支持 XLSX、XLS、CSV，最大 50MB；读取首个工作表并自动识别平台日期'}</small></label>
      <div className="upload-note"><b>导入保护规则</b><span>文件 SHA-256 完全相同则拒绝重复上传；统计日期自动读取天猫「账期」或其他平台「结算时间」；无法识别的日期保留为空并记录异常；原始文件及原始行永久归档。</span></div>
      <button type="submit" disabled={busy||!canUpload}>{busy?'正在上传并归档…':'上传并保存原始数据'}</button>
    </form>
    {message&&<div className="success">{message}</div>}{err&&<div className="error">{err}</div>}
    <div className="recent-head"><h3>最近上传记录</h3><button type="button" className="secondary" onClick={loadRecent}>刷新</button></div>
    <UploadRows rows={recent}/>
    <section className="pending-review">
      <div className="recent-head"><div><h3>待处理原始批次</h3><small>按已完成的周报系统同一套列识别、商品映射及交易分类规则进行只读预览；此操作不会修改原始记录或确认报表。</small></div><button type="button" className="secondary" onClick={loadPending}>刷新</button></div>
      {pending.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>原始文件</th><th>平台</th><th>归档期间</th><th>行数</th><th>操作</th></tr></thead><tbody>{pending.map(batch=><tr key={batch.id}><td>{batch.file_name||batch.batch_name}</td><td>{platformNames[batch.source_platform]||batch.source_platform}</td><td>{batch.period_start||'未识别'} 至 {batch.period_end||'未识别'}</td><td>{count(batch.row_count)}</td><td><button type="button" className="secondary" disabled={Boolean(previewBusy)} onClick={()=>previewBatch(batch)}>{previewBusy===batch.id?'正在分析…':'旧系统规则预览'}</button></td></tr>)}</tbody></table></div>:<div className="empty-panel compact">当前没有待处理的原始批次。</div>}
      {previewErr&&<div className="error">{previewErr}</div>}
      {preview&&<div className="preview-result"><div className="recent-head"><div><h3>分析预览 · {platformNames[preview.batch.source_platform]}</h3><small>{preview.batch.file_name||preview.batch.batch_name} · 工作表：{preview.sheetName} · {preview.result.period_start} 至 {preview.result.period_end}</small></div><span className="tag">只读预览</span></div><div className="metrics"><Metric label="商品销售额" value={'¥'+money(preview.result.totals.amount)} hint="原始销售金额"/><Metric label="退款金额" value={'¥'+money(preview.result.totals.refunds)} hint="按平台规则识别"/><Metric label="销售净额" value={'¥'+money(preview.result.totals.adjusted)} hint="销售额扣除退款"/><Metric label="商品数量" value={count(preview.result.totals.qty)} hint="按组件系数换算"/></div><div className="metrics secondary-metrics"><Metric label="赠品数量" value={count(preview.result.totals.gifts)} hint="单独统计，不计入商品销量"/><Metric label="其他结算调整" value={'¥'+money(preview.result.totals.adjustments)} hint="不并入商品销售"/><Metric label="有效日期行" value={count(preview.result.valid_date_rows)} hint={'日期异常 '+count(preview.result.date_exception_count)+' 行'}/><Metric label="待核查记录" value={count(preview.result.exceptions.length)} hint={Object.entries(preview.result.exception_counts).map(([k,v])=>k+' '+v).join(' · ')||'无异常'}/></div><div className="upload-note"><b>识别字段</b><span>{Object.entries(preview.result.fields).map(([k,v])=>k+'：'+(v||'未识别')).join(' ｜ ')}</span></div>{preview.comparison&&<div className="comparison-warning"><b>该期间已有正式确认月报，当前文件只用于对照，不得重复入账。</b><p>确认报告：{preview.comparison.report.id} · {preview.comparison.report.week_start} 至 {preview.comparison.report.week_end}</p><div className="table-wrap"><table className="sales-table"><thead><tr><th>指标</th><th>当前确认月报</th><th>本次原始文件</th><th>差异</th></tr></thead><tbody>{[['amount','商品销售额'],['refunds','退款金额'],['adjusted','销售净额'],['qty','商品数量'],['gifts','赠品数量']].map(([k,label])=><tr key={k}><td>{label}</td><td>{k==='qty'||k==='gifts'?count(preview.comparison.existing[k]):'¥'+money(preview.comparison.existing[k])}</td><td>{k==='qty'||k==='gifts'?count(preview.result.totals[k]):'¥'+money(preview.result.totals[k])}</td><td>{k==='qty'||k==='gifts'?count(preview.comparison.difference[k]):'¥'+money(preview.comparison.difference[k])}</td></tr>)}</tbody></table></div></div>}{preview.archivedPeriod.start&&preview.result.period_start!==preview.archivedPeriod.start&&<div className="error">归档期间与原始交易日期不一致：归档 {preview.archivedPeriod.start} 至 {preview.archivedPeriod.end}；实际 {preview.result.period_start} 至 {preview.result.period_end}。请以原始交易日期为准。</div>}{preview.result.exceptions.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>类型</th><th>处理说明</th><th>原始行 / 外部编码</th></tr></thead><tbody>{preview.result.exceptions.slice(0,30).map((x,i)=><tr key={i}><td>{x.severity}</td><td>{x.reason}</td><td>{x.raw?.__source_row||x.raw?.__external_key||'-'}</td></tr>)}</tbody></table>{preview.result.exceptions.length>30&&<small>前 30 条 / 共 {preview.result.exceptions.length} 条</small>}</div>:<div className="success">没有发现待核查记录。</div>}</div>}
    </section>
  </section>;
}




function ManagementDashboard({supabase,session,membership,page}) {
 const [months,setMonths]=useState([]),[platformRows,setPlatformRows]=useState([]),[products,setProducts]=useState([]),[notes,setNotes]=useState([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [category,setCategory]=useState('operations'),[title,setTitle]=useState(''),[content,setContent]=useState('');
 const canEdit=['admin','editor'].includes(membership?.role);
 async function load(){
  setError('');
  const {data:monthData,error:monthError}=await supabase.from('weekly_batches').select('id,week_start,week_end,totals_json').eq('period_type','monthly').eq('status','confirmed').order('week_end',{ascending:false}).limit(24);
  if(monthError){setError(monthError.message);return;}
  setMonths(monthData||[]);
  const current=monthData?.[0];
  if(current){
   const [{data:lines,error:lineError},{data:gifts,error:giftError}]=await Promise.all([
    supabase.from('sales_lines').select('platform,product_code,product_name,spec,quantity,source_amount,refund_amount,adjusted_amount').eq('batch_id',current.id).limit(5000),
    supabase.from('gift_lines').select('platform,product_code,product_name,quantity').eq('batch_id',current.id).limit(5000)
   ]);
   if(lineError||giftError){setError(lineError?.message||giftError?.message);return;}
   const groups={};for(const x of lines||[]){const k=x.platform;if(!groups[k])groups[k]={platform:k,amount:0,refunds:0,adjusted:0,qty:0,gifts:0};groups[k].amount+=Number(x.source_amount||0);groups[k].refunds+=Number(x.refund_amount||0);groups[k].adjusted+=Number(x.adjusted_amount||0);groups[k].qty+=Number(x.quantity||0);}
   for(const x of gifts||[]){const k=x.platform;if(!groups[k])groups[k]={platform:k,amount:0,refunds:0,adjusted:0,qty:0,gifts:0};groups[k].gifts+=Number(x.quantity||0);}
   setPlatformRows(Object.values(groups).sort((a,b)=>b.adjusted-a.adjusted));
   const byProduct={};for(const x of lines||[]){const k=String(x.product_code||'').toUpperCase();if(!byProduct[k])byProduct[k]={code:k,name:x.product_name||'',qty:0,amount:0};byProduct[k].qty+=Number(x.quantity||0);byProduct[k].amount+=Number(x.adjusted_amount||0);}
   setProducts(Object.values(byProduct).sort((a,b)=>b.amount-a.amount).slice(0,40));
  } else {setPlatformRows([]);setProducts([]);}
  const {data:noteData,error:noteError}=await supabase.from('management_notes').select('id,note_date,category,title,content,status').neq('status','archived').order('note_date',{ascending:false}).limit(40);
  if(noteError)setError(noteError.message);else setNotes(noteData||[]);
 }
 useEffect(()=>{load();},[]);
 async function addNote(e){
  e.preventDefault();if(!canEdit||!title.trim())return;setBusy(true);
  const {error}=await supabase.from('management_notes').insert({note_date:new Date().toISOString().slice(0,10),category,title:title.trim(),content:content.trim(),status:'open',created_by:session.user.id});
  if(error)setError(error.message);else{setTitle('');setContent('');await load();}
  setBusy(false);
 }
 async function setDone(id){const {error}=await supabase.from('management_notes').update({status:'done',updated_at:new Date().toISOString()}).eq('id',id);if(error)setError(error.message);else await load();}
 const current=months[0],previous=months[1],totals=current?.totals_json||{},previousTotals=previous?.totals_json||{};
 const net=Number(totals.adjusted||0),prevNet=Number(previousTotals.adjusted||0),mom=prevNet?(net-prevNet)/prevNet*100:null;
 const max=Math.max(1,...months.map(x=>Number(x.totals_json?.adjusted||0)));
 const filteredNotes=page==='finance'?notes.filter(n=>n.category==='finance'):page==='people'?notes.filter(n=>n.category==='hr'||n.category==='operations'):notes;
 const headings={overview:'经营总览 / 경영 총괄',platform:'销售经营分析 / 판매 분석',finance:'财务事项 / 재무 관리',people:'组织与重点事项 / 조직·주요 업무'};
 return <div className="management-dashboard">
  <div className="section-head"><div><h2>{headings[page]}</h2><p>{current?current.week_start+' 至 '+current.week_end:'尚无已确认月报'} · 仅采用已确认数据</p></div><span className="tag">{months.length} 份月报</span></div>
  {error&&<div className="error">{error}</div>}
  {page==='overview'&&<>
   <div className="metrics">
    <Metric label="最新月销售净额" value={'¥'+money(net)} hint={current?.week_end?.slice(0,7)||'暂无数据'}/>
    <Metric label="销售净额环比" value={mom===null?'—':(mom>=0?'+':'')+mom.toFixed(1)+'%'} hint={previous?'对比 '+previous.week_end?.slice(0,7):'缺少上月数据'}/>
    <Metric label="年度累计销售净额" value={'¥'+money(months.filter(x=>x.week_end?.slice(0,4)===current?.week_end?.slice(0,4)).reduce((n,x)=>n+Number(x.totals_json?.adjusted||0),0))} hint="已确认月报累计"/>
    <Metric label="商品销量 / 赠品" value={count(totals.qty)+' / '+count(totals.gifts)} hint="分开统计"/>
   </div>
   <div className="management-grid">
    <section className="panel"><div className="panel-head"><div><h2>月度销售趋势</h2><p>按已确认月报，最多显示24个月</p></div></div>{months.length?<div className="trend-list">{[...months].reverse().map(x=><div className="trend-row" key={x.id}><span>{x.week_end?.slice(0,7)}</span><div className="bar-track"><div className="bar-fill" style={{width:Math.max(2,Number(x.totals_json?.adjusted||0)/max*100)+'%'}}/></div><b>¥{money(x.totals_json?.adjusted||0)}</b></div>)}</div>:<div className="empty-panel compact">暂无月度数据</div>}</section>
    <section className="panel"><div className="panel-head"><div><h2>经营数据完整度</h2><p>按已接入数据源标识</p></div></div><div className="completeness-list"><div><b>线上销售（四平台）</b><span className="state-ready">已接入</span></div><div><b>产品编码映射</b><span className="state-ready">99条规则</span></div><div><b>产品成本 / 库存</b><span className="state-pending">待导入库存余额表</span></div><div><b>营销费用</b><span className="state-pending">待导入费用明细</span></div><div><b>人工 / 社保</b><span className="state-pending">待导入人事财务数据</span></div><div><b>经营目标 / 预算</b><span className="state-pending">待确认目标值</span></div></div></section>
   </div>
   <section className="panel"><div className="panel-head"><div><h2>周报数据核验状态 / 주간 매출 검증</h2><p>暂不将未完成核对的周数据纳入正式经营指标</p></div><span className="tag">核验中</span></div><p>历史批次存在统计期间重叠，且部分周批次合计与已确认月报不一致。完成四个平台逐日核对、去重并与月报勾稽前，周销售金额不会自动进入正式报表。</p></section>
  </>}
  {(page==='overview'||page==='platform')&&<section className="panel"><div className="panel-head"><div><h2>平台销售表现</h2><p>最新确认月报 · 商品销售、退款、净额及赠品</p></div></div>{platformRows.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>平台</th><th>商品销售额</th><th>退款金额</th><th>销售净额</th><th>销量</th><th>赠品</th></tr></thead><tbody>{platformRows.map(x=><tr key={x.platform}><td>{platformNames[x.platform]||x.platform}</td><td>¥{money(x.amount)}</td><td>¥{money(x.refunds)}</td><td className="strong-cell">¥{money(x.adjusted)}</td><td>{count(x.qty)}</td><td>{count(x.gifts)}</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">当前没有平台明细</div>}</section>}
  {page==='platform'&&<section className="panel"><div className="panel-head"><div><h2>产品销售排名</h2><p>按最新确认月报销售净额排序</p></div></div>{products.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>产品编码</th><th>产品名称</th><th>销量</th><th>销售净额</th></tr></thead><tbody>{products.map(x=><tr key={x.code}><td>{x.code}</td><td>{x.name||'—'}</td><td>{count(x.qty)}</td><td className="strong-cell">¥{money(x.amount)}</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">暂无产品明细</div>}</section>}
  <section className="panel"><div className="panel-head"><div><h2>重点工作与待决事项</h2><p>记录工作进展、下一步、责任及需决策内容</p></div><span className="tag">{notes.filter(n=>n.status!=='done').length} 项待办</span></div>
   {filteredNotes.length?<div className="note-list">{filteredNotes.slice(0,12).map(n=><div className="note-item" key={n.id}><div><span className="note-meta">{n.note_date} · {n.category} · {n.status}</span><b>{n.title}</b>{n.content&&<p>{n.content}</p>}</div>{n.status!=='done'&&canEdit&&<button className="secondary" onClick={()=>setDone(n.id)}>完成</button>}</div>)}</div>:<div className="empty-panel compact">暂无管理事项记录</div>}
  </section>
  {canEdit&&<section className="panel"><div className="panel-head"><div><h2>新增管理事项</h2><p>销售、财务、人事、运营及产品事项统一登记</p></div></div><form className="note-form" onSubmit={addNote}><select value={category} onChange={e=>setCategory(e.target.value)}><option value="sales">销售</option><option value="finance">财务</option><option value="hr">人事</option><option value="operations">运营</option><option value="product">产品</option><option value="marketing">市场</option></select><input value={title} onChange={e=>setTitle(e.target.value)} placeholder="事项标题" required/><textarea value={content} onChange={e=>setContent(e.target.value)} placeholder="进展、下一步、负责人或决策要求"/><button disabled={busy}>{busy?'保存中…':'保存事项'}</button></form></section>}
 </div>;
}

function AnnualReport({supabase}) {
 const [rows,setRows]=useState([]),[error,setError]=useState('');
 useEffect(()=>{supabase.from('weekly_batches').select('id,week_start,week_end,totals_json').eq('period_type','monthly').eq('status','confirmed').order('week_start',{ascending:false}).limit(60).then(({data,error})=>{if(error)setError(error.message);else setRows(data||[]);});},[]);
 const years={};for(const r of rows){const y=(r.week_end||'').slice(0,4);if(!y)continue;if(!years[y])years[y]={year:y,net:0,qty:0,gifts:0,months:0};years[y].net+=Number(r.totals_json?.adjusted||0);years[y].qty+=Number(r.totals_json?.qty||0);years[y].gifts+=Number(r.totals_json?.gifts||0);years[y].months++;}
 const yearRows=Object.values(years).sort((a,b)=>b.year.localeCompare(a.year));
 return <section className="panel"><div className="panel-head"><div><h2>年度经营分析 / 연간 경영 분석</h2><p>根据已确认月报汇总；未覆盖月份不会自动补估</p></div><span className="tag">{rows.length} 个月报记录</span></div>{error&&<div className="error">{error}</div>}{yearRows.length?<><div className="metrics">{yearRows.map(y=><Metric key={y.year} label={y.year+' 年销售净额'} value={'¥'+money(y.net)} hint={'已确认 '+y.months+' 个月 · 销量 '+count(y.qty)}/>)}</div><div className="table-wrap" style={{marginTop:18}}><table className="sales-table"><thead><tr><th>月份</th><th>商品销售额</th><th>退款金额</th><th>销售净额</th><th>销量</th><th>赠品</th></tr></thead><tbody>{[...rows].reverse().map(r=><tr key={r.id}><td>{r.week_end?.slice(0,7)}</td><td>¥{money(r.totals_json?.amount)}</td><td>¥{money(r.totals_json?.refunds)}</td><td className="strong-cell">¥{money(r.totals_json?.adjusted)}</td><td>{count(r.totals_json?.qty)}</td><td>{count(r.totals_json?.gifts)}</td></tr>)}</tbody></table></div></>:<div className="empty-panel compact">暂无已确认月报</div>}</section>;
}


function FinanceDashboard({supabase,session,membership}) {
 const [finance,setFinance]=useState([]),[inventory,setInventory]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const canEdit=['admin','editor'].includes(membership?.role);
 async function load(){
  const [f,i]=await Promise.all([
   supabase.from('v_finance_monthly_summary').select('*').order('month_start',{ascending:false}).limit(36),
   supabase.from('v_inventory_latest').select('*').order('inventory_value',{ascending:false}).limit(30)
  ]);
  if(f.error||i.error){setError(f.error?.message||i.error?.message);return;}
  setFinance(f.data||[]);setInventory(i.data||[]);setError('');
 }
 useEffect(()=>{load();},[]);
 const latest=finance[0];
 const n=v=>v===null||v===undefined||v===''?null:Number(v);
 function downloadTemplate(kind){
  const wb=XLSX.utils.book_new();
  if(kind==='finance'){
   const rows=[['月份','不含税销售收入','产品销售成本','营销费用','人工及社保','物流费用','其他费用','经营利润','状态','备注'],['2026-12',0,0,0,0,0,0,0,'草稿','所有金额均为不含税金额']];
   XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),'月度损益');
   XLSX.writeFile(wb,'CIRACLE_月度损益表模板.xlsx');
  }else{
   const rows=[['截止日期','商品编码','商品名称','期初数量','本期入库','本期出库','期末数量','单位成本','库存金额'],['2026-12-31','C-05','产品名称',0,0,0,0,0,0]];
   XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),'库存余额');
   XLSX.writeFile(wb,'CIRACLE_库存余额表模板.xlsx');
  }
 }
 async function readRows(file){
  const wb=XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:true});
  const sheet=wb.Sheets[wb.SheetNames[0]];
  if(!sheet)throw new Error('Excel工作表为空');
  return XLSX.utils.sheet_to_json(sheet,{defval:'',raw:true});
 }
 const val=(row,key)=>row[key]===undefined||row[key]===''?null:Number(String(row[key]).replace(/[,，￥¥\s]/g,''));
 async function archiveSource(file,kind,periodStart,periodEnd){
  const bytes=await file.arrayBuffer();
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  const sha=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');
  const {data:existing,error:lookupError}=await supabase.from('source_files').select('id').contains('metadata',{sha256:sha}).limit(1);
  if(lookupError)throw lookupError;
  if(existing?.length)return existing[0].id;
  const ext=(file.name.split('.').pop()||'xlsx').toLowerCase();
  const path='finance/'+session.user.id+'/'+sha+'.'+ext;
  const {error:storageError}=await supabase.storage.from('ciracle-private-files').upload(path,file,{contentType:file.type||'application/octet-stream',upsert:false});
  if(storageError)throw storageError;
  const {data,error}=await supabase.from('source_files').insert({
   file_name:file.name,storage_path:path,source_platform:null,
   reporting_period_start:periodStart||null,reporting_period_end:periodEnd||null,
   uploaded_by:session.user.id,status:'processed',
   metadata:{sha256:sha,parser_version:1,source_type:kind,upload_stage:'finance_inventory_import'}
  }).select('id').single();
  if(error)throw error;
  return data.id;
 }
 async function importFinance(file){
  const rows=await readRows(file);
  if(!rows.length)throw new Error('没有可导入的数据行');
  const required=['月份','不含税销售收入','产品销售成本','营销费用','人工及社保','物流费用','其他费用','经营利润'];
  const missing=required.filter(k=>!(k in rows[0]));
  if(missing.length)throw new Error('损益表缺少列：'+missing.join('、'));
  const payload=rows.map((r,i)=>{
   const m=String(r['月份']||'').trim().slice(0,7);
   if(!/^\d{4}-\d{2}$/.test(m))throw new Error('第 '+(i+2)+' 行月份格式应为 YYYY-MM');
   const start=m+'-01';
   const nums=['不含税销售收入','产品销售成本','营销费用','人工及社保','物流费用','其他费用','经营利润'];
   const values=nums.map(k=>val(r,k));
   return {month_start:start,revenue_ex_vat:values[0],product_cogs:values[1],marketing_expense:values[2],payroll_expense:values[3],logistics_expense:values[4],other_expense:values[5],operating_profit:values[6],source_file_name:file.name,status:String(r['状态']||'').includes('确认')?'confirmed':'draft',notes:String(r['备注']||''),uploaded_by:session.user.id,updated_at:new Date().toISOString()};
  });
  const unique=new Map(payload.map(x=>[x.month_start,x]));
  const months=[...unique.keys()].sort();
  const sourceFileId=await archiveSource(file,'monthly_pnl',months[0],months[months.length-1]);
  for(const row of unique.values())row.source_file_id=sourceFileId;
  const {error}=await supabase.from('finance_monthly').upsert([...unique.values()],{onConflict:'month_start'});
  if(error)throw error;
  setMessage('损益表已导入 '+unique.size+' 个月；未标记“已确认”的月份保持草稿。');
 }
 async function importInventory(file){
  const rows=await readRows(file);
  if(!rows.length)throw new Error('没有可导入的数据行');
  const required=['截止日期','商品编码','期末数量','单位成本','库存金额'];
  const missing=required.filter(k=>!(k in rows[0]));
  if(missing.length)throw new Error('库存表缺少列：'+missing.join('、'));
  const map=new Map();
  for(let i=0;i<rows.length;i++){
   const r=rows[i],date=dateKey(r['截止日期']),code=String(r['商品编码']||'').trim();
   if(!date||!code)throw new Error('第 '+(i+2)+' 行缺少有效截止日期或商品编码');
   const key=date+'|'+code.toUpperCase();
   map.set(key,{as_of_date:date,product_code:code,product_name:String(r['商品名称']||''),opening_qty:val(r,'期初数量'),inbound_qty:val(r,'本期入库'),outbound_qty:val(r,'本期出库'),closing_qty:val(r,'期末数量'),unit_cost:val(r,'单位成本'),inventory_value:val(r,'库存金额'),source_file_name:file.name,uploaded_by:session.user.id});
  }
  const dates=[...new Set([...map.values()].map(x=>x.as_of_date))].sort();
  const sourceFileId=await archiveSource(file,'inventory_balance',dates[0],dates[dates.length-1]);
  for(const row of map.values())row.source_file_id=sourceFileId;
  const {error}=await supabase.from('inventory_balances').upsert([...map.values()],{onConflict:'as_of_date,product_code_normalized'});
  if(error)throw error;
  setMessage('库存余额已导入 '+map.size+' 条商品记录。');
 }
 async function handleFile(file,kind){
  if(!file||!canEdit)return;
  setBusy(true);setError('');setMessage('');
  try{if(kind==='finance')await importFinance(file);else await importInventory(file);await load();}
  catch(e){setError(e.message||'导入失败');}
  finally{setBusy(false);}
 }
 return <div className="management-dashboard">
  <div className="section-head"><div><h2>财务与利润管理 / 재무·손익 관리</h2><p>销售收入、成本及费用均按不含税口径；只显示实际导入数据</p></div><span className="tag">{finance.length} 个月度记录</span></div>
  {error&&<div className="error">{error}</div>}{message&&<div className="success">{message}</div>}
  <div className="metrics">
   <Metric label="最近月份" value={latest?.month_start?.slice(0,7)||'—'} hint={latest?.status==='confirmed'?'已确认损益':'尚无已确认损益'}/>
   <Metric label="不含税销售收入" value={latest?.revenue_ex_vat==null?'—':'¥'+money(latest.revenue_ex_vat)} hint="来自财务损益表"/>
   <Metric label="产品成本率" value={latest?.product_cost_rate==null?'—':latest.product_cost_rate+'%'} hint="产品销售成本 ÷ 不含税销售收入"/>
   <Metric label="经营利润率" value={latest?.operating_margin==null?'—':latest.operating_margin+'%'} hint="经营利润 ÷ 不含税销售收入"/>
  </div>
  <section className="panel"><div className="panel-head"><div><h2>月度损益表 / 월별 손익계산서</h2><p>上传财务月报 Excel；销售平台月报继续作为独立核对口径</p></div></div>
   {canEdit?<div className="upload-grid"><div><button type="button" className="secondary" onClick={()=>downloadTemplate('finance')}>下载损益表模板</button><label className="file-pick">导入损益表 Excel<input type="file" accept=".xlsx,.xls" disabled={busy} onChange={e=>handleFile(e.target.files?.[0],'finance')}/><small>列名按模板填写；状态列写“已确认”才会成为正式财务数据</small></label></div><div><button type="button" className="secondary" onClick={()=>downloadTemplate('inventory')}>下载库存余额模板</button><label className="file-pick">导入库存余额 Excel<input type="file" accept=".xlsx,.xls" disabled={busy} onChange={e=>handleFile(e.target.files?.[0],'inventory')}/><small>按截止日期 + 商品编码覆盖同一快照，不影响其他日期</small></label></div></div>:<small>当前账户只读，不能导入财务或库存资料。</small>}
   {finance.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>月份</th><th>不含税收入</th><th>产品成本</th><th>营销费用</th><th>人工社保</th><th>物流</th><th>其他费用</th><th>经营利润</th><th>成本率</th><th>利润率</th><th>状态</th></tr></thead><tbody>{[...finance].reverse().map(x=><tr key={x.month_start}><td>{x.month_start.slice(0,7)}</td><td>¥{money(x.revenue_ex_vat)}</td><td>¥{money(x.product_cogs)}</td><td>¥{money(x.marketing_expense)}</td><td>¥{money(x.payroll_expense)}</td><td>¥{money(x.logistics_expense)}</td><td>¥{money(x.other_expense)}</td><td>¥{money(x.operating_profit)}</td><td>{x.product_cost_rate==null?'—':x.product_cost_rate+'%'}</td><td>{x.operating_margin==null?'—':x.operating_margin+'%'}</td><td>{x.status==='confirmed'?'已确认':'草稿'}</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">尚未导入财务损益表。可先下载模板，再粘贴 ERP 月度数据。</div>}
  </section>
  <section className="panel"><div className="panel-head"><div><h2>库存余额 / 재고 잔액</h2><p>按最新截止日期展示商品库存及账面金额</p></div><span className="tag">{inventory.length} 个商品</span></div>
   {inventory.length?<><div className="metrics"><Metric label="最新库存日期" value={(inventory.map(x=>x.as_of_date).sort().at(-1)||'—')} hint="最新库存快照"/><Metric label="库存账面金额" value={'¥'+money(inventory.reduce((s,x)=>s+Number(x.inventory_value||0),0))} hint="仅统计最新商品余额"/></div><div className="table-wrap"><table className="sales-table"><thead><tr><th>商品编码</th><th>商品名称</th><th>期初</th><th>入库</th><th>出库</th><th>期末</th><th>单位成本</th><th>库存金额</th></tr></thead><tbody>{inventory.map((x,i)=><tr key={x.product_code+'|'+x.as_of_date}><td>{x.product_code}</td><td>{x.product_name||'—'}</td><td>{count(x.opening_qty)}</td><td>{count(x.inbound_qty)}</td><td>{count(x.outbound_qty)}</td><td>{count(x.closing_qty)}</td><td>¥{money(x.unit_cost)}</td><td>¥{money(x.inventory_value)}</td></tr>)}</tbody></table></div></>:<div className="empty-panel compact">尚未导入库存余额表。</div>}
  </section>
  <section className="panel"><div className="panel-head"><div><h2>利润指标口径</h2></div></div><div className="rules"><div><b>产品成本率</b><span>产品销售成本 ÷ 不含税销售收入</span></div><div><b>营销费用率</b><span>营销费用 ÷ 不含税销售收入</span></div><div><b>人工费用率</b><span>工资及社保 ÷ 不含税销售收入</span></div><div><b>经营利润率</b><span>经营利润 ÷ 不含税销售收入</span></div></div></section>
 </div>;
}

function ManagementExtra({page}) {
 return <div>
 {page==='finance'&&<><section className="panel"><div className="panel-head"><div><h2>财务与利润管理 / 재무·이익 관리</h2><p>金额统一采用不含税口径；未导入的数据不显示推算值</p></div><span className="tag">资料待导入</span></div><div className="metrics"><Metric label="产品成本率" value="—" hint="等待库存余额表"/><Metric label="营销费用率" value="—" hint="等待营销费用明细"/><Metric label="人工费用率" value="—" hint="等待工资及社保数据"/><Metric label="经营利润率" value="—" hint="等待完整利润表"/></div></section><section className="panel"><div className="panel-head"><div><h2>月度财务数据来源</h2><p>资料齐全后自动形成月报、季度及年度趋势</p></div></div><div className="finance-source-grid"><div><b>销售收入</b><span>平台已确认销售净额</span><small>已接入</small></div><div><b>产品成本</b><span>库存余额表、出库成本</span><small>待上传</small></div><div><b>营销费用</b><span>平台推广、达人、活动费用</span><small>待上传</small></div><div><b>人工与社保</b><span>工资、社保及福利</span><small>待上传</small></div><div><b>其他费用</b><span>物流、租金、办公及服务费</span><small>待上传</small></div><div><b>库存周转</b><span>期初、入库、出库、期末</span><small>待上传</small></div></div></section><section className="panel"><div className="panel-head"><div><h2>利润指标计算口径</h2></div></div><div className="rules"><div><b>产品成本率</b><span>产品销售成本 ÷ 不含税销售收入</span></div><div><b>营销费用率</b><span>营销推广费用 ÷ 不含税销售收入</span></div><div><b>人工费用率</b><span>工资、社保及福利 ÷ 不含税销售收入</span></div><div><b>经营利润率</b><span>经营利润 ÷ 不含税销售收入；物流等费用完整计入</span></div></div></section></>}
 {page==='people'&&<><section className="panel"><div className="panel-head"><div><h2>组织与人事管理 / 조직·인사 관리</h2><p>当前尚未导入人员、薪酬及绩效数据</p></div><span className="tag">资料待建立</span></div><div className="finance-source-grid"><div><b>人员编制</b><span>部门、岗位、在岗人数</span><small>待建立</small></div><div><b>人工成本</b><span>工资、奖金、社保及福利</span><small>待建立</small></div><div><b>招聘与离职</b><span>岗位需求、到岗及离职情况</span><small>待建立</small></div><div><b>绩效与目标</b><span>部门目标、负责人及完成率</span><small>待建立</small></div></div></section><section className="panel"><div className="panel-head"><div><h2>重点工作管理</h2><p>后续统一记录负责人、截止时间、进度及决策要求</p></div></div><div className="empty-panel compact">管理事项录入区待连接；不会虚构工作进度。</div></section></>}
 </div>;
}

function MappingManager({supabase,membership}) {
  const [rows,setRows]=useState([]),[platform,setPlatform]=useState('all'),[search,setSearch]=useState(''),[editing,setEditing]=useState(''),[draft,setDraft]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState('');
  const canEdit=['admin','editor'].includes(membership?.role);
  async function load(){const {data,error}=await supabase.from('platform_mappings').select('platform,external_key,mapping_json,updated_at').order('platform').order('external_key').limit(1000);if(error)setError(error.message);else{setRows(data||[]);setError('');}}
  useEffect(()=>{load();},[]);
  const visible=rows.filter(r=>(platform==='all'||r.platform===platform)&&((r.external_key+' '+JSON.stringify(r.mapping_json||[])).toLowerCase().includes(search.toLowerCase())));
  async function save(row){let value;try{value=JSON.parse(draft);}catch{setError('JSON 格式错误');return;}if(!Array.isArray(value)){setError('映射规则必须是数组');return;}for(const x of value){if(!x.code||!['sales','gift','exclude'].includes(x.kind)||!Number.isFinite(Number(x.factor))){setError('每条规则需有 code、kind 和数字 factor');return;}}const {error}=await supabase.from('platform_mappings').update({mapping_json:value,updated_at:new Date().toISOString()}).eq('platform',row.platform).eq('external_key',row.external_key);if(error)setError(error.message);else{setMessage('映射规则已保存；下一次预览将使用新规则。');setEditing('');await load();}}
  return <section className="panel"><div className="panel-head"><div><h2>产品编码映射 / 상품 코드 매핑</h2><p>预览实际读取的规则表 platform_mappings；product_mappings 目前为空，不作为映射来源。</p></div><span className="tag">{rows.length} 条规则</span></div>
  <div className="metrics mapping-stats">{['tmall','jd','douyin','xhs'].map(p=><Metric key={p} label={platformNames[p]} value={count(rows.filter(r=>r.platform===p).length)} hint="已登记映射规则"/>)}</div>
  <div className="mapping-toolbar"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="搜索外部商品编码或内部产品代码"/><select value={platform} onChange={e=>setPlatform(e.target.value)}><option value="all">全部平台</option><option value="tmall">天猫</option><option value="jd">京东</option><option value="douyin">抖音</option><option value="xhs">小红书</option></select><button className="secondary" onClick={load}>刷新</button></div>
  {message&&<div className="success">{message}</div>}{error&&<div className="error">{error}</div>}
  {visible.length?<div className="table-wrap"><table className="sales-table"><thead><tr><th>平台</th><th>外部编码键</th><th>映射规则</th><th>操作</th></tr></thead><tbody>{visible.map(r=>{const k=r.platform+'|'+r.external_key;const parts=Array.isArray(r.mapping_json)?r.mapping_json:[];return <tr key={k}><td>{platformNames[r.platform]||r.platform}</td><td><code>{r.external_key}</code></td><td>{editing===k?<textarea className="mapping-editor" value={draft} onChange={e=>setDraft(e.target.value)}/>:<div className="mapping-parts">{parts.map((x,i)=><span key={i} className={x.kind==='gift'?'gift-chip':x.kind==='exclude'?'exclude-chip':'sales-chip'}>{x.kind==='gift'?'赠品':x.kind==='exclude'?'排除':'销售'} · {String(x.code||'').toUpperCase()} × {x.factor??1}{x.kind==='sales'?' · 分配 '+(Number(x.share||0)*100).toFixed(2)+'%':''}</span>)}</div>}</td><td>{editing===k?<><button onClick={()=>save(r)}>保存</button><button className="secondary" onClick={()=>setEditing('')}>取消</button></>:<button className="secondary" disabled={!canEdit} onClick={()=>{setEditing(k);setDraft(JSON.stringify(parts,null,2));}}>编辑</button>}</td></tr>})}</tbody></table></div>:<div className="empty-panel compact">没有符合条件的映射规则</div>}
  <div className="upload-note"><b>规则口径</b><span>销售按 code、factor、share 分配；赠品单独计数；exclude 排除。产品代码忽略英文大小写。修改只影响后续预览和新批次，不会自动改写已确认月报。</span></div>
  {!canEdit&&<small>当前账户只读，无法修改映射。</small>}</section>;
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
  const categoryName={product:'产品名称 / 제품명',person:'人名 / 인명',brand:'品牌及公司 / 브랜드·회사명',platform:'平台术语 / 플랫폼 용어',business:'经营及财务 / 경영·재무 용어',other:'其他 / 기타'};
  return <section className="panel">
    <div className="panel-head"><div><h2>翻译术语管理 / 번역 용어 관리</h2><p>原始中文不修改；未经确认的译名不进入正式报表。</p></div><span className="tag">官方术语库</span></div>
    <form className="term-form" onSubmit={add}>
      <div className="term-grid">
        <label>中文原文 / 중국어 원문<input value={sourceText} onChange={e=>setSourceText(e.target.value)} required placeholder="输入产品名、人名或业务术语"/></label>
        <label>韩文译名 / 한국어 번역<input value={targetText} onChange={e=>setTargetText(e.target.value)} placeholder="可先留空，待代表确认"/></label>
        <label>分类 / 분류<select value={category} onChange={e=>setCategory(e.target.value)}>{Object.entries(categoryName).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
      </div>
      <label className="term-note">出现位置或备注 / 사용 맥락<textarea value={note} onChange={e=>setNote(e.target.value)} placeholder="例如：天猫商品标题、员工姓名、月报指标"/></label>
      <button disabled={busy||!canEdit}>{busy?'正在保存…':'加入待确认列表 / 검토 목록에 추가'}</button>
      {!canEdit&&<small>当前账户只读，无法新增或审核术语。</small>}
    </form>
    {message&&<div className="success">{message}</div>}{error&&<div className="error">{error}</div>}
    <div className="term-toolbar"><h3>术语审核清单 / 용어 검토 목록</h3><select value={filter} onChange={e=>setFilter(e.target.value)}><option value="pending">待确认 / 미확정</option><option value="approved">已批准 / 승인</option><option value="rejected">暂不采用 / 보류</option><option value="all">全部 / 전체</option></select></div>
    {rows.length?<div className="table-wrap"><table className="sales-table term-table"><thead><tr><th>中文原文</th><th>한국어 공식 번역</th><th>分类</th><th>状态</th><th>审核操作</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td><b>{r.source_text}</b>{r.context_note&&<small className="term-context">{r.context_note}</small>}</td><td><input className="term-translation" defaultValue={r.target_text||''} placeholder="待确认译名" disabled={!canEdit||r.status!=='pending'} onBlur={e=>{if(e.target.value!==(r.target_text||''))editTranslation(r.id,e.target.value);}}/></td><td>{categoryName[r.category]||r.category}</td><td>{({pending:'待确认',approved:'已批准',rejected:'暂不采用'})[r.status]||r.status}</td><td>{r.status==='pending'&&canEdit?<div className="term-actions"><button type="button" onClick={()=>review(r.id,'approved')}>批准</button><button type="button" className="secondary" onClick={()=>review(r.id,'rejected')}>暂不采用</button></div>: '—'}</td></tr>)}</tbody></table></div>:<div className="empty-panel compact">当前筛选条件下没有术语记录 / 해당 항목이 없습니다.</div>}
    <div className="upload-note term-rule"><b>处理原则 / 처리 원칙</b><span>产品名、人名、品牌名等没有官方译名的内容统一收集。审批前保留原文，不自动翻译；批准后进入官方术语库，供韩文与中文经营报告共用。</span></div>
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

function Brand(){return <div className="brand"><span className="mark">C</span><div><b>CIRACLE</b><small>SALES COMPASS</small></div></div>}
function Metric({label,value,hint}){return <article className="metric"><span>{label}</span><strong>{value}</strong><small>{hint}</small></article>}

createRoot(document.getElementById('root')).render(<App/>);
