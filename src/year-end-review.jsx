import React, { useEffect, useMemo, useState } from 'react';

const moneyWan = value => (Number(value || 0) / 10000).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = value => '¥' + Number(value || 0).toLocaleString('zh-CN', { maximumFractionDigits: 0 });
const MONTH_SALES = [22.5976,25.12995,44.61065,30.68195,34.8703,43.247,37.08195,38.36195,40.28195,47.75395,78.72755,53.1249];
const MONTH_NAMES = ['1月','2月','3月','4月','5月','6月','7月','8月','9月','10月','11月','12月'];
const CHANNELS = [
  ['新品（维C）',150,'线上新品，核心增长项目'],
  ['杭州花町',108.13,'重点客户'],
  ['天猫',93.86,'线上自营'],
  ['KKV',64,'新增线下渠道'],
  ['宜宾',27.49,'重点客户'],
  ['其他',13.09,'线下及其他客户'],
  ['抖音（自营）',11.78,'线上自营'],
  ['煜磊',10.87,'经销渠道'],
  ['迅高',10.18,'经销渠道'],
  ['京东',7.07,'线上自营']
];
const SUCCESS = [
  {tag:'品牌基础',title:'官方网站与公司产品介绍',desc:'完成官网建设与内容更新，完善公司手册入口、产品展示及中韩/英文导航，让客户、合作伙伴和展会访客有统一的公司介绍窗口。',state:'已推进'},
  {tag:'经营管理',title:'库存管理与日常运营恢复',desc:'围绕库存程序、库存核对和采购数据重新梳理流程，逐步恢复库存管理的可用性，为采购、生产和发货提供更可靠的数据基础。',state:'已推进'},
  {tag:'产品开发',title:'祛痘贴项目进入实质开发',desc:'推进产品规格、订单、内包装及供应商样品沟通，从市场需求逐步落实到可执行的产品与生产要求。',state:'开发推进中'},
  {tag:'数据管理',title:'金蝶与平台数据管理逐步规范',desc:'持续整理四个平台销售数据、核对金蝶资料，并将月度销售、成本和费用纳入统一的经营分析流程。',state:'体系建设中'},
  {tag:'市场准备',title:'公司介绍资料与展会准备',desc:'整理公司历史、品牌与产品优势，开始为线下渠道开发和2027年展会建立可重复使用的宣传资料。',state:'持续完善'}
];
const CHALLENGES = [
  {title:'卸妆油：样品稳定性未达预期',desc:'样品长期放置后出现颜色变化，横放时有渗漏，且防漏胶材质出现溶解问题。后续必须把稳定性、包装兼容性和运输测试放在量产决策之前。'},
  {title:'2+2组合套装：设计与配套反复调整',desc:'组合结构、花盒尺寸、内托和视觉设计需要多轮确认，说明产品组合开发不能只看外观，还要同步考虑包装工艺、成本、库存和生产可行性。'},
  {title:'花盒供应商：筛选和打样反复',desc:'不同供应商的颜色、结构、尺寸、裁切和样品质量需要反复修订，供应商选择尚需建立统一的打样验收与交付标准。'}
];

function Metric({label,value,sub,accent}) {
  return <div className="yer-metric">
    <span>{label}</span><strong className={accent?'accent':''}>{value}</strong><small>{sub}</small>
  </div>;
}
function Section({number,title,subtitle,children}) {
  return <section className="yer-section">
    <div className="yer-section-head"><div className="yer-number">{number}</div><div><h3>{title}</h3>{subtitle&&<p>{subtitle}</p>}</div></div>
    {children}
  </section>;
}

export default function YearEndReview({supabase,lang='zh'}) {
  const ko=lang==='ko';
  const tr=(zh,kr)=>ko?kr:zh;
  const [actual,setActual]=useState(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [platformSales,setPlatformSales]=useState([]);
  const [platformExpenses,setPlatformExpenses]=useState([]);
  const [platformLoadError,setPlatformLoadError]=useState('');
  const [selectedCustomer,setSelectedCustomer]=useState('');
  const [rankingMode,setRankingMode]=useState('amount');
  useEffect(()=>{
    let alive=true;
    async function load(){
      setLoading(true);setError('');
      const [overviewResult,platformSalesResult,platformExpenseResult]=await Promise.all([
        supabase.rpc('get_management_overview_data'),
        supabase.rpc('get_weekly_meeting_sales_data'),
        supabase.rpc('get_platform_expense_items')
      ]);
      const {data,error:loadError}=overviewResult;
      if(!alive)return;
      if(platformSalesResult.error||platformExpenseResult.error){setPlatformLoadError([platformSalesResult.error?.message,platformExpenseResult.error?.message].filter(Boolean).join('；'));}
      else {setPlatformSales(platformSalesResult.data?.sales||[]);setPlatformExpenses(platformExpenseResult.data||[]);}
      if(loadError){setError(loadError.message||'读取年度经营数据失败');setLoading(false);return;}
      const sales=(data?.sales||[]).filter(x=>String(x.sale_date||'').startsWith('2026-'));
      const profit=(data?.profit||[]).filter(x=>String(x.sale_date||'').startsWith('2026-'));
      const expenses=(data?.expenses||[]).filter(x=>String(x.month_start||'').startsWith('2026-')&&String(x.source_row_ref||'').endsWith('|period_total')&&x.record_status==='reconciled');
      const sum=(rows,key)=>rows.reduce((n,x)=>n+Number(x[key]||0),0);
      const revenue=sum(sales,'amount'),qty=sum(sales,'qty'),cost=sum(profit,'cost');
      const gross=sum(profit,'gross')||sum(profit,'revenue')-cost;
      const cats=['sales_expense_total','admin_expense_total','finance_cost_total'];
      const months=[...new Set(expenses.map(x=>String(x.month_start).slice(0,7)))].filter(m=>cats.every(c=>expenses.filter(x=>String(x.month_start).slice(0,7)===m&&x.category===c).length===1));
      const complete=expenses.filter(x=>months.includes(String(x.month_start).slice(0,7))&&cats.includes(x.category));
      const expenseTotal=sum(complete,'amount');
      const completeSales=sales.filter(x=>months.includes(String(x.sale_date||'').slice(0,7)));
      const completeProfit=profit.filter(x=>months.includes(String(x.sale_date||'').slice(0,7)));
      const coveredRevenue=sum(completeSales,'amount'),coveredCost=sum(completeProfit,'cost');
      setActual({revenue,qty,cost,gross,margin:revenue?gross/revenue*100:null,expenseTotal,expenseMonths:months.length,operatingProfit:months.length?coveredRevenue-coveredCost-expenseTotal:null,salesMonths:new Set(sales.map(x=>String(x.sale_date).slice(0,7))).size,sales,profit});
      setLoading(false);
    }
    load();
    return ()=>{alive=false;};
  },[supabase]);
  const salesRows=actual?.sales||[];
  const profitRows=actual?.profit||[];
  const productMap=new Map();
  salesRows.forEach(r=>{const key=String(r.code||r.name||'未命名产品');const p=productMap.get(key)||{code:r.code||'',name:r.name||r.code||'未命名产品',spec:r.spec||'',qty:0,amount:0};p.qty+=Number(r.qty||0);p.amount+=Number(r.amount||0);productMap.set(key,p);});
  const productProfit=new Map();
  profitRows.forEach(r=>{const key=String(r.code||'');if(!key)return;const p=productProfit.get(key)||{cost:0,gross:0,revenue:0};p.cost+=Number(r.cost||0);p.gross+=Number(r.gross??(Number(r.revenue||0)-Number(r.cost||0)));p.revenue+=Number(r.revenue||0);productProfit.set(key,p);});
  const products=[...productMap.values()].map(p=>{const pr=productProfit.get(String(p.code));return {...p,cost:pr?pr.cost:null,gross:pr?pr.gross:null,margin:pr&&pr.revenue?pr.gross/pr.revenue*100:null};}).sort((a,b)=>b.amount-a.amount);
  const customersMap=new Map();
  salesRows.forEach(r=>{const name=String(r.customer||'未注明交易方').replaceAll('上海哆薇贸易有限公司','上海煜磊国际贸易有限公司');const c=customersMap.get(name)||{name,amount:0,qty:0,products:new Map()};c.amount+=Number(r.amount||0);c.qty+=Number(r.qty||0);const key=String(r.code||r.name||'未命名产品');const p=c.products.get(key)||{name:r.name||r.code||'未命名产品',amount:0,qty:0};p.amount+=Number(r.amount||0);p.qty+=Number(r.qty||0);c.products.set(key,p);customersMap.set(name,c);});
  const customers=[...customersMap.values()].sort((a,b)=>b.amount-a.amount);
  const activeCustomer=customers.find(c=>c.name===selectedCustomer)||customers[0];
  const rankedProducts=[...products].sort((a,b)=>rankingMode==='qty'?b.qty-a.qty:b.amount-a.amount).slice(0,10);
  const platformNames=['天猫','京东','抖音','小红书'];
  const expenseMonths=[...new Set(platformExpenses.filter(r=>String(r.month_start||'').startsWith('2026-')).map(r=>String(r.month_start).slice(0,7)))].sort();
  const latestExpenseMonth=expenseMonths[expenseMonths.length-1]||'';
  const platformSummary=platformNames.map(name=>{
    const s=platformSales.filter(r=>String(r.channel||'')===name&&String(r.sale_date||'').startsWith('2026-')&&(!latestExpenseMonth||String(r.sale_date||'').slice(0,7)<=latestExpenseMonth));
    const e=platformExpenses.filter(r=>String(r.month_start||'').startsWith('2026-')&&(!latestExpenseMonth||String(r.month_start||'').slice(0,7)<=latestExpenseMonth)&&r.platform===name);
    const revenue=s.reduce((n,r)=>n+Number(r.amount||0),0);
    const expense=e.reduce((n,r)=>n+Number(r.amount||0),0);
    const ads=e.filter(r=>/广告|推广|投放|聚光|直通车/.test(String(r.expense_type||'')+' '+String(r.item_name||''))).reduce((n,r)=>n+Number(r.amount||0),0);
    const fees=e.filter(r=>/佣金|手续费|平台服务费|服务费|扣点/.test(String(r.expense_type||'')+' '+String(r.item_name||''))).reduce((n,r)=>n+Number(r.amount||0),0);
    return {name,revenue,expense,ads,fees,hasExpense:e.length>0,rate:revenue&&e.length?expense/revenue*100:null};
  });
  const maxRank=Math.max(1,...rankedProducts.map(p=>rankingMode==='qty'?p.qty:p.amount));
  const maxCustomer=Math.max(1,...customers.slice(0,10).map(c=>c.amount));
  const maxPlatform=Math.max(1,...platformSummary.map(p=>p.expense));
  const maxMonth=Math.max(...MONTH_SALES);
  const budget={
    sales:496.4697,cost:188.5567,gross:307.9133,margin:62.0205,
    admin:113.28,logistics:59.576364,ads:65.677425,platform:26.27097,service:2.4,
    exhibition:3.5,travel:3.6,testing:3.6,finance:2.4,expenses:280.304759,profit:27.608541,
    ownSpend:94.348395,benchmark:74.470455,gap:19.87794,onlineSales:262.7097
  };
  const fmtWan=v=>'¥'+Number(v).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})+'万';
  return <div className="year-end-review">
    <div className="yer-hero">
      <div className="yer-eyebrow">CIRACLE · 2026 YEAR-END REVIEW</div>
      <div className="yer-hero-row">
        <div><h2>{tr('2026年度总结会议','2026년 연말 결산회의')}</h2><p>{tr('复盘这一年，我们做成了什么、学到了什么，以及2027年要共同完成什么。','올해 우리가 이룬 것과 배운 점, 그리고 2027년에 함께 달성할 목표를 공유합니다.')}</p></div>
        <div className="yer-hero-mark">2026<span>→</span>2027</div>
      </div>
      <div className="yer-message">{tr('2026年，我们重建经营基础；2027年，我们要把基础转化为增长与利润。','2026년은 운영 기반을 다시 세운 해였습니다. 2027년은 그 기반을 성장과 이익으로 증명하는 해입니다.')}</div>
    </div>

    <Section number="01" title={tr('2026年经营回顾','2026년 경영 현황')} subtitle={tr('先看经营结果，再看结果背后的管理改善。','실적뿐 아니라 그 실적을 뒷받침한 관리 개선도 함께 봅니다.')}>
      {loading?<div className="yer-loading">{tr('正在读取金蝶年度数据…','金蝶 연간 데이터를 불러오는 중…')}</div>:error?<div className="error">{error}</div>:<div className="yer-metrics">
        <Metric label={tr('2026累计销售额','2026년 누적 매출')} value={fmtWan(moneyWan(actual?.revenue))} sub={tr('金蝶销售利润表 · 已导入期间','金蝶 판매이윤표 · 업로드된 기간')} accent/>
        <Metric label={tr('销售数量','판매 수량')} value={Number(actual?.qty||0).toLocaleString('zh-CN')} sub={tr('按已导入销售明细汇总','업로드된 판매 상세 합계')}/>
        <Metric label={tr('产品成本','제품 원가')} value={fmtWan(moneyWan(actual?.cost))} sub={tr('按金蝶销售利润表汇总','金蝶 판매이윤표 기준')}/>
        <Metric label={tr('毛利率','매출총이익률')} value={actual?.margin==null?'—':actual.margin.toFixed(1)+'%'} sub={tr('销售收入与产品成本覆盖期间','매출·원가 데이터가 확인된 기간')}/>
      </div>}
      <div className="yer-note">{tr('注：此处实际数随金蝶已导入数据动态更新。费用及经营结余仅按销售费用、管理费用、财务费用三项均已核对的月份计算，不以不完整月份推算全年。','참고: 실적은 金蝶 업로드 데이터에 따라 갱신됩니다. 비용과 경영 잔액은 판매비용·관리비용·재무비용이 모두 확인된 월만 계산하며, 미완성 월을 임의로 연간 추정하지 않습니다.')}</div>
      {!loading&&!error&&<div className="yer-actual-foot">
        <span>{tr('销售数据覆盖','매출 데이터 기간')}：{actual?.salesMonths||0}{tr('个月','개월')}</span>
        <span>{tr('费用完整核对','비용 완전 대조')}：{actual?.expenseMonths||0}{tr('个月','개월')}</span>
        <span>{tr('经营结余（参考）','경영 잔액(참고)')}：{actual?.operatingProfit==null?'—':money(actual.operatingProfit)}</span>
      </div>}
    </Section>


    <Section number="01-A" title={tr('产品与客户贡献排名','제품·거래처 매출 TOP')} subtitle={tr('按2026年金蝶销售明细统计，帮助识别真正贡献销售的产品与客户。','2026년 金蝶 판매 상세 기준으로 매출을 견인한 제품과 거래처를 확인합니다.')}>
      <div className="yer-analysis-grid">
        <div className="yer-analysis-panel">
          <div className="yer-analysis-head"><div><h4>{tr('产品销售 TOP 10','제품 매출 TOP 10')}</h4><p>{tr('可切换销售额与销售数量排名','매출액·판매수량 순위 전환')}</p></div><div className="yer-toggle"><button className={rankingMode==='amount'?'active':''} onClick={()=>setRankingMode('amount')}>{tr('销售额','매출액')}</button><button className={rankingMode==='qty'?'active':''} onClick={()=>setRankingMode('qty')}>{tr('数量','수량')}</button></div></div>
          {rankedProducts.length?rankedProducts.map((p,i)=><div className="yer-rank-row" key={p.code||p.name}><div className="yer-rank-num">{String(i+1).padStart(2,'0')}</div><div className="yer-rank-main"><div className="yer-rank-label"><b>{p.name}</b><span>{rankingMode==='qty'?p.qty.toLocaleString('zh-CN')+' 件':money(p.amount)}</span></div><div className="yer-rank-track"><i style={{width:((rankingMode==='qty'?p.qty:p.amount)/maxRank*100)+'%'}}/></div><small>{p.spec||p.code||tr('规格未记录','규격 미기재')} · {tr('毛利率','매출총이익률')} {p.margin==null?'—':p.margin.toFixed(1)+'%'}</small></div></div>):<div className="yer-empty">{tr('暂无可用产品销售明细','제품별 판매 상세 데이터가 없습니다.')}</div>}
        </div>
        <div className="yer-analysis-panel">
          <div className="yer-analysis-head"><div><h4>{tr('交易客户 TOP 10','거래처 매출 TOP 10')}</h4><p>{tr('选择客户查看其主力产品构成','거래처를 선택하면 주력 제품 구성을 확인할 수 있습니다.')}</p></div></div>
          {customers.length?customers.slice(0,10).map((c,i)=><button className={'yer-customer-row '+((activeCustomer?.name===c.name)?'selected':'')} key={c.name} onClick={()=>setSelectedCustomer(c.name)}><span className="yer-rank-num">{String(i+1).padStart(2,'0')}</span><span className="yer-customer-name">{c.name}</span><span className="yer-customer-value">{money(c.amount)}</span><span className="yer-customer-track"><i style={{width:(c.amount/maxCustomer*100)+'%'}}/></span></button>):<div className="yer-empty">{tr('暂无可用客户销售明细','거래처별 판매 상세 데이터가 없습니다.')}</div>}
          {activeCustomer&&<div className="yer-customer-detail"><b>{activeCustomer.name} · {tr('产品 TOP 5','제품 TOP 5')}</b>{[...activeCustomer.products.values()].sort((a,b)=>b.amount-a.amount).slice(0,5).map((p,i)=><div key={p.name}><span>{i+1}. {p.name}</span><strong>{money(p.amount)}</strong></div>)}</div>}
        </div>
      </div>
      <div className="yer-data-foot">{tr('产品和客户排名均使用金蝶销售明细中的实际记录；产品毛利率仅在销售利润表存在对应产品成本时显示。','제품·거래처 순위는 金蝶 판매 상세의 실제 기록 기준이며, 제품 원가 데이터가 연결된 경우에만 매출총이익률을 표시합니다.')}</div>
    </Section>

    <Section number="01-B" title={tr('四个平台投入产出分析','4개 플랫폼 매출 대비 비용 분석')} subtitle={tr('将平台销售额与平台费用按费用已覆盖的相同月份比较；费用明细未录入的平台不显示为零成本。','플랫폼 매출과 비용을 비용이 입력된 동일 기간으로 비교합니다. 비용 데이터가 없는 플랫폼은 비용 0원으로 처리하지 않습니다.')}>
      {platformLoadError&&<div className="yer-data-foot">{tr('平台数据读取提示：','플랫폼 데이터 조회 안내: ')}{platformLoadError}</div>}
      <div className="yer-platform-grid">
        {platformSummary.map((p,i)=><article className="yer-platform-card" key={p.name}>
          <div className="yer-platform-top"><b>{p.name}</b><span>{p.rate==null?'—':p.rate.toFixed(1)+'%'}</span></div>
          <div className="yer-platform-caption">{tr('费用 / 销售额','비용 / 매출')}</div>
          <div className="yer-platform-values"><div><small>{tr('销售额','매출액')}</small><strong>{p.revenue?money(p.revenue):'—'}</strong></div><div><small>{tr('平台费用','플랫폼 비용')}</small><strong>{p.hasExpense?money(p.expense):'—'}</strong></div></div>
          <div className="yer-platform-bar"><i style={{width:(p.rate==null?0:Math.min(100,p.rate))+'%'}}/></div>
          <div className="yer-platform-split"><span>{tr('广告投入','광고비')} {p.hasExpense?money(p.ads):'—'}</span><span>{tr('佣金/服务费','수수료·서비스비')} {p.hasExpense?money(p.fees):'—'}</span></div>
        </article>)}
      </div>
      <div className="yer-platform-chart">
        <div className="yer-analysis-head"><div><h4>{tr('平台销售额与费用对比','플랫폼 매출·비용 비교')}</h4><p>{tr('条形图以平台销售额为基准，费用以叠加条显示。','매출액을 기준으로 비용 비중을 함께 표시합니다.')}</p></div></div>
        <svg viewBox="0 0 760 220" role="img" aria-label="Platform sales and expense comparison">
          {platformSummary.map((p,i)=>{const y=28+i*48;const scale=650/Math.max(1,...platformSummary.map(x=>x.revenue));return <g key={p.name}><text x="8" y={y+12} fontSize="12" fill="#625a62">{p.name}</text><rect x="92" y={y} width={Math.max(1,p.revenue*scale)} height="18" rx="5" fill="#eadde0"/><rect x="92" y={y} width={Math.max(0,p.expense*scale)} height="18" rx="5" fill="#a51f31"/><text x="750" y={y+13} fontSize="10" textAnchor="end" fill="#756d75">{p.revenue?money(p.revenue):'—'} / {p.hasExpense?money(p.expense):'—'}</text></g>})}
        </svg>
        <div className="yer-chart-legend"><span><i className="sales"/> {tr('销售额','매출액')}</span><span><i className="expense"/> {tr('平台费用','플랫폼 비용')}</span></div>
      </div>
      <div className="yer-data-foot">{tr('说明：平台费用来自平台费用明细 RPC，按已录入费用项目合计；当前费用类别按原始分类及项目名称识别，未匹配项目仍计入费用总额，不重复分摊。','설명: 플랫폼 비용은 플랫폼 비용 상세 자료의 입력 항목 합계입니다. 비용 데이터가 있는 마지막 월까지 매출과 비용을 동일 기간으로 맞춰 비용률을 계산합니다. 원래 분류와 항목명을 기준으로 광고·수수료를 구분하며, 미분류 항목도 전체 비용에는 포함하되 임의 배분하지 않습니다.')}</div>
    </Section>

    <Section number="02" title={tr('今年值得肯定的成果','올해 잘한 일')} subtitle={tr('不是只列任务，而是说明公司因此留下了什么能力。','업무 목록이 아니라, 그 결과 회사에 어떤 역량이 남았는지를 보여줍니다.')}>
      <div className="yer-success-grid">{SUCCESS.map((x,i)=><article className="yer-story" key={x.title}><div className="yer-story-top"><span>{x.tag}</span><em>{x.state}</em></div><h4>{x.title}</h4><p>{x.desc}</p></article>)}</div>
      <div className="yer-team">
        <div className="yer-team-head"><span>{tr('团队贡献','팀의 기여')}</span><small>{tr('把解决问题的人和过程讲清楚','문제를 해결한 사람과 과정을 분명히 기록합니다.')}</small></div>
        <div className="yer-team-grid">
          <article><b>小雪</b><h4>{tr('供应链与产品跟进','공급망 및 제품 후속관리')}</h4><p>{tr('持续跟进供应商沟通、祛痘贴订单与规格修订、包装样品、原料辅材和库存核对。面对多家供应商与反复修改，能够持续追踪细节并推动问题向前解决。','공급사 소통, 여드름 패치 주문·규격 수정, 패키지 샘플, 원료·부자재와 재고 대조를 꾸준히 챙겼습니다. 여러 업체와 반복 수정이 필요한 상황에서도 세부 사항을 끝까지 확인하며 해결을 추진했습니다.')}</p></article>
          <article><b>Nancy</b><h4>{tr('金蝶与财务管理基础','金蝶 및 재무관리 기반')}</h4><p>{tr('从基础数据开始逐项检查金蝶资料，持续核对、整理并汇总平台费用数据，让财务数据从零散记录逐步转向可核对、可汇总、可用于经营分析的管理资料。','기초 데이터부터 金蝶 자료를 하나씩 점검하고 플랫폼 비용을 대조·정리했습니다. 흩어진 기록을 확인·집계할 수 있고 경영 분석에 활용할 수 있는 관리 자료로 바꾸는 데 기여했습니다.')}</p></article>
        </div>
      </div>
      <div className="yer-placeholder">{tr('后续补充区：其他员工贡献、客户突破、销售成果、系统上线节点、具体节省的时间或成本。','추가 기록 영역: 다른 직원의 기여, 신규 거래처, 매출 성과, 시스템 가동 시점, 절감한 시간과 비용.')}</div>
    </Section>

    <Section number="03" title={tr('今年遇到的困难与复盘','올해의 어려움과 배운 점')} subtitle={tr('问题不回避，但每一次反复都必须沉淀为下一次的标准。','문제를 숨기지 않습니다. 반복된 시행착오는 다음 업무의 기준으로 남겨야 합니다.')}>
      <div className="yer-challenge-grid">{CHALLENGES.map((x,i)=><article className="yer-challenge" key={x.title}><span>0{i+1}</span><h4>{x.title}</h4><p>{x.desc}</p></article>)}</div>
      <div className="yer-lessons"><b>{tr('管理层复盘意见','경영진 리뷰 의견')}</b><p>{tr('2026年暴露出的核心问题，不只是某个供应商或某个产品没做好，而是新品开发、包装打样、供应商筛选缺少统一的阶段门槛。2027年要建立“需求确认—成本核算—打样验收—稳定性测试—小批试产—量产放行”的流程，避免问题拖到生产或交付阶段才发现。','2026년 드러난 핵심 문제는 특정 공급사나 제품 하나의 실패가 아니라, 신제품 개발·패키지 샘플·공급사 선정에 공통된 단계별 기준이 부족했다는 점입니다. 2027년에는 요구사항 확정→원가 검토→샘플 승인→안정성 테스트→소량 시험생산→양산 승인 절차를 만들어 문제를 생산·납품 단계에서 뒤늦게 발견하지 않도록 해야 합니다.')}</p></div>
      <div className="yer-placeholder">{tr('后续补充区：其他失败案例、原因、实际损失、纠正措施、是否继续投入。','추가 기록 영역: 기타 실패 사례, 원인, 실제 손실, 시정 조치, 추가 투자 여부.')}</div>
    </Section>

    <Section number="04" title={tr('2027年经营目标','2027년 경영 목표')} subtitle={tr('依据最新上传的《2027经营预算_月度报表》；金额单位：万元人民币，不含增值税。','최신 업로드한 2027经营预算 월간 보고서 기준. 금액 단위: 만 위안, 부가세 제외.')}>
      <div className="yer-budget-hero">
        <div><small>{tr('年度销售目标','연간 매출 목표')}</small><strong>{fmtWan(budget.sales)}</strong><span>{tr('以客户与渠道目标汇总','거래처·채널 목표 합계')}</span></div>
        <div><small>{tr('预算毛利','예산 매출총이익')}</small><strong>{fmtWan(budget.gross)}</strong><span>{tr('综合毛利率 62.0%','가중 평균 매출총이익률 62.0%')}</span></div>
        <div><small>{tr('预算税前利润','예산 세전이익')}</small><strong>{fmtWan(budget.profit)}</strong><span>{tr('税前利润率 5.56%','세전이익률 5.56%')}</span></div>
      </div>
      <div className="yer-budget-grid">
        <div className="yer-budget-panel"><h4>{tr('客户及渠道目标','거래처·채널 목표')}</h4>{CHANNELS.map(([name,value,desc])=><div className="yer-channel" key={name}><div><b>{name}</b><small>{desc}</small></div><strong>{fmtWan(value)}</strong><div className="yer-track"><i style={{width:(value/150*100)+'%'}}/></div></div>)}</div>
        <div className="yer-budget-panel"><h4>{tr('月度销售目标节奏','월별 매출 목표 흐름')}</h4><div className="yer-month-bars">{MONTH_SALES.map((v,i)=><div className="yer-month" key={i}><b>{v.toFixed(1)}</b><div className="yer-month-track"><i style={{height:(v/maxMonth*100)+'%'}}/></div><small>{MONTH_NAMES[i]}</small></div>)}</div><p className="yer-chart-note">{tr('1—4月预算税前利润为负，5月起转正；11月为全年销售高峰。必须提前安排上半年现金流、新品上市、备货、营销与渠道活动。','1~4월 예산 세전손익은 적자이고 5월부터 흑자 전환하며, 11월이 연간 매출 최고점입니다. 상반기 현금흐름과 신제품 출시·재고·마케팅·채널 행사를 미리 준비해야 합니다.')}</p></div>
      </div>
      <div className="yer-budget-costs">
        <div><span>{tr('管理费用','관리비용')}</span><b>{fmtWan(budget.admin)}</b></div>
        <div><span>{tr('物流仓储','물류·창고')}</span><b>{fmtWan(budget.logistics)}</b></div>
        <div><span>{tr('线上广告投入','온라인 광고비')}</span><b>{fmtWan(budget.ads)}</b></div>
        <div><span>{tr('平台扣费/服务费','플랫폼 공제·서비스비')}</span><b>{fmtWan(budget.platform)}</b></div>
        <div><span>{tr('展会费用','전시회 비용')}</span><b>{fmtWan(budget.exhibition)}</b></div>
        <div><span>{tr('差旅 / 检测 / 财务','출장·검사·재무')}</span><b>{fmtWan(budget.travel+budget.testing+budget.finance)}</b></div>
      </div>
      <div className="yer-warning"><b>{tr('需要管理层确认的预算重点','경영진 확인이 필요한 예산 핵심')}</b><p>{tr('广告+平台费+第三方客服预算为94.35万元，占总销售额19.0%；按15%基准测算为74.47万元，超出19.88万元（高出26.7%）。建议明确这部分超额投入对应的新增销售目标、投产回收周期和月度止损条件。','광고+플랫폼 비용+제3자 고객서비스 예산은 94.35만 위안으로 총매출의 19.0%입니다. 15% 기준은 74.47만 위안이며 19.88만 위안(26.7%) 초과합니다. 초과 투자분에 대응하는 신규 매출 목표, 투자 회수 기간, 월별 손실 제한 기준을 정해야 합니다.')}</p></div>
      <div className="yer-warning neutral"><b>{tr('目标确认状态','목표 승인 상태')}</b><p>{tr('本页面采用最新预算表的496.47万元目标。Notion较早记录中的250万元为当时讨论值，最终以管理层批准版本为准。','이 화면은 최신 예산표의 496.47만 위안 목표를 반영했습니다. Notion의 이전 기록에 나온 250만 위안은 당시 논의 수치이며, 최종 목표는 경영진 승인본으로 확정해야 합니다.')}</p></div>
    </Section>

    <Section number="05" title={tr('2027年必须打赢的几场仗','2027년에 반드시 해내야 할 과제')} subtitle={tr('把年度目标拆成公司级重点，而不是停留在数字。','연간 목표를 숫자에 그치지 않고 회사 차원의 핵심 과제로 나눕니다.')}>
      <div className="yer-priorities">
        <article><span>01</span><b>{tr('把维C新品做成真实销售','비타민C 신제품을 실제 매출로 연결')}</b><p>{tr('150万元预算目标，需要明确产品定位、上市节奏、渠道、内容和负责人。','150만 위안 목표에 맞춰 제품 포지셔닝, 출시 일정, 채널, 콘텐츠와 담당자를 확정합니다.')}</p></article>
        <article><span>02</span><b>{tr('建立稳定的产品开发与供应商体系','안정적인 제품 개발·공급사 체계 구축')}</b><p>{tr('祛痘贴、卸妆油、2+2组合及包装开发均要有样品验收、成本和交期标准。','여드름 패치, 클렌징 오일, 2+2 세트와 패키지 개발에 샘플 승인·원가·납기 기준을 적용합니다.')}</p></article>
        <article><span>03</span><b>{tr('拓展线下渠道，做实KKV等新增客户','KKV 등 신규 고객과 오프라인 채널 확대')}</b><p>{tr('展会以获得有效客户和后续订单为目标，不能只以参展和曝光作为成果。','전시회는 참가와 노출이 아니라 유효 거래처 확보와 후속 주문을 성과로 봅니다.')}</p></article>
        <article><span>04</span><b>{tr('用数据管理利润，而不只管理销售额','매출액뿐 아니라 이익을 데이터로 관리')}</b><p>{tr('金蝶、库存、平台费用、广告投入形成月度闭环，及时发现费用率和现金流偏差。','金蝶, 재고, 플랫폼 비용, 광고 투입을 월별로 연결해 비용률과 현금흐름의 차이를 조기에 확인합니다.')}</p></article>
      </div>
    </Section>

    <div className="yer-closing"><div>{tr('2027，不是一个人的目标，而是整个团队共同完成的经营结果。','2027년의 목표는 한 사람의 목표가 아니라, 팀 전체가 함께 만들어야 할 경영 성과입니다.')}</div><p>{tr('每个人的细致工作，最终都会成为公司的竞争力。','각자의 꼼꼼한 업무가 모여 회사의 경쟁력이 됩니다.')}</p></div>
  </div>;
}
