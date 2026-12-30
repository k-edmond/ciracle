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
  {tag:'品牌建设',title:'官网建设与品牌信息管理体系',desc:'完成官网建设并建立便于快速更新的内容管理方式，通过统一模板维护新产品资料、公司介绍与品牌信息，提升对外展示和日常更新效率。',state:'已落地'},
  {tag:'数据标准化',title:'产品与经营数据标准化',desc:'推进金蝶与酷仓宝的产品、客户及业务编码统一，减少重复核对，提高库存、销售与经营数据的管理效率。',state:'持续完善'},
  {tag:'新品上市',title:'三效祛痘贴上市',desc:'原计划于12月初上市，实际延期约一个月。经过负责人的持续推进及工厂的积极配合，最终顺利完成上市。',state:'已上市'},
  {tag:'经营管理',title:'周度经营数据管理落地',desc:'建立销售与费用的周度跟踪机制，将平台经营表现、费用投入与公司经营数据结合，提升问题发现和经营决策效率。',state:'已落地'}
];
const CHALLENGES = [
  {title:'卸妆油项目未能按计划落地',desc:'原计划采用韩国总部产品，但出口采购成本偏高，转为中国本地开发后，供应商配合与项目推进未达到预期。2027年需重新评估产品定位、成本和开发路径。'},
  {title:'祛痘组合套装未能突破渠道',desc:'曾通过春浓、图雅等渠道推进KKV组合套装，但最终未能形成有效进展。后续应先确认渠道需求、产品结构与商业条件，再投入包装和备货资源。'},
  {title:'花盒及供应商管理反复',desc:'花盒供应商：博阳、衣音等合作过程中，打样、质量和交付稳定性反复出现问题。玖虹项目仍需持续验证，供应商评估必须坚持质量优先。'},
  {title:'产品备案与标签合规效率不足',desc:'对产品标准和标签法规理解不够充分，导致文案多次修改并产生额外备案费用。2027年由管理层与产品负责人从开发阶段共同确认最终文案，减少重复成本。'}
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

export default function YearEndReview({supabase,lang='zh',productSpecFor}) {
  const ko=lang==='ko';
  const tr=(zh,kr)=>ko?kr:zh;
  const [actual,setActual]=useState(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [platformCosts,setPlatformCosts]=useState([]);
  const [platformExpenses,setPlatformExpenses]=useState([]);
  const [platformLoadError,setPlatformLoadError]=useState('');
  const [inventoryRows,setInventoryRows]=useState([]);
  const [inventoryAsOfDate,setInventoryAsOfDate]=useState('');
  const [inventoryLoadError,setInventoryLoadError]=useState('');
  const [selectedCustomer,setSelectedCustomer]=useState('');
  const [selectedProductKey,setSelectedProductKey]=useState('');
  const [rankingMode,setRankingMode]=useState('amount');
  const [platformPeriod,setPlatformPeriod]=useState('ytd');
  const [platformYear,setPlatformYear]=useState('2026');
  const [platformMonth,setPlatformMonth]=useState('2026-11');
  useEffect(()=>{
    let alive=true;
    async function load(){
      setLoading(true);setError('');setPlatformLoadError('');
      const [overviewResult,platformExpenseResult,inventoryResult,platformCostResult]=await Promise.all([
        supabase.rpc('get_management_overview_data'),
        supabase.rpc('get_platform_expense_items'),
        supabase.from('inventory_balances').select('as_of_date,product_code,product_name,closing_qty,unit_cost,inventory_value,source_file_name').lte('as_of_date',new Date().toISOString().slice(0,10)).order('as_of_date',{ascending:false}).limit(1000),
        supabase.rpc('get_management_platform_monthly_product_cost_actual')
      ]);
      const {data,error:loadError}=overviewResult;
      if(!alive)return;
      if(platformExpenseResult.error){setPlatformLoadError(platformExpenseResult.error.message||'平台费用读取失败');setPlatformExpenses([]);}
      else {setPlatformExpenses((platformExpenseResult.data||[]).map(x=>({...x,amount:Number(x.amount||0)})));}
      if(platformCostResult.error){setPlatformLoadError(platformCostResult.error.message||'金蝶平台销售及产品成本读取失败');setPlatformCosts([]);}
      else {setPlatformCosts(platformCostResult.data||[]);}
      if(inventoryResult.error){setInventoryLoadError(inventoryResult.error.message||'库存资料读取失败');setInventoryRows([]);setInventoryAsOfDate('');}
      else {const rows=inventoryResult.data||[];const latest=rows[0]?.as_of_date||'';setInventoryAsOfDate(latest);setInventoryRows(latest?rows.filter(r=>r.as_of_date===latest):[]);}
      if(loadError){setError(loadError.message||'读取年度经营数据失败');setLoading(false);return;}
      const sales=(data?.sales||[]).filter(x=>String(x.sale_date||'').startsWith('2026-')&&String(x.sale_date||'').slice(0,7)<='2026-11');
      const profit=(data?.profit||[]).filter(x=>String(x.sale_date||'').startsWith('2026-')&&String(x.sale_date||'').slice(0,7)<='2026-11');
      const expenses=(data?.expenses||[]).filter(x=>String(x.month_start||'').startsWith('2026-')&&String(x.month_start||'').slice(0,7)<='2026-11'&&String(x.source_row_ref||'').endsWith('|period_total')&&x.record_status==='reconciled');
      const sum=(rows,key)=>rows.reduce((n,x)=>n+Number(x[key]||0),0);
      const cats=['sales_expense_total','admin_expense_total','finance_cost_total'];
      const months=[...new Set(expenses.map(x=>String(x.month_start).slice(0,7)))].filter(m=>cats.every(category=>expenses.filter(x=>String(x.month_start).slice(0,7)===m&&x.category===category).length===1));
      const complete=expenses.filter(x=>months.includes(String(x.month_start).slice(0,7))&&cats.includes(x.category));
      const completeSales=sales.filter(x=>months.includes(String(x.sale_date||'').slice(0,7)));
      const completeProfit=profit.filter(x=>months.includes(String(x.sale_date||'').slice(0,7)));
      const revenue=sum(completeSales,'amount'),qty=sum(completeSales,'qty'),cost=sum(completeProfit,'cost');
      const gross=sum(completeProfit,'gross')||sum(completeProfit,'revenue')-cost;
      const expenseByCategory={
        sales:sum(complete.filter(x=>x.category==='sales_expense_total'),'amount'),
        admin:sum(complete.filter(x=>x.category==='admin_expense_total'),'amount'),
        finance:sum(complete.filter(x=>x.category==='finance_cost_total'),'amount')
      };
      const expenseTotal=expenseByCategory.sales+expenseByCategory.admin+expenseByCategory.finance;
      setActual({revenue,qty,cost,gross,margin:revenue?gross/revenue*100:null,expenseTotal,expenseByCategory,expenseMonths:months.length,operatingProfit:revenue-cost-expenseTotal,salesMonths:new Set(sales.map(x=>String(x.sale_date).slice(0,7))).size,sales,profit});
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
  salesRows.forEach(r=>{const name=String(r.customer||'未注明交易方').replaceAll('上海哆薇贸易有限公司','上海煜磊国际贸易有限公司');const c=customersMap.get(name)||{name,amount:0,qty:0,products:new Map()};c.amount+=Number(r.amount||0);c.qty+=Number(r.qty||0);const key=String(r.code||r.name||'未命名产品');const p=c.products.get(key)||{code:r.code||'',name:r.name||r.code||'未命名产品',spec:r.spec||'',amount:0,qty:0};p.amount+=Number(r.amount||0);p.qty+=Number(r.qty||0);c.products.set(key,p);customersMap.set(name,c);});
  const customers=[...customersMap.values()].sort((a,b)=>b.amount-a.amount||a.name.localeCompare(b.name));
  const activeCustomer=customers.find(c=>c.name===selectedCustomer)||customers[0];
  const rankedProducts=[...products].sort((a,b)=>(rankingMode==='qty'?b.qty-a.qty:b.amount-a.amount)||a.name.localeCompare(b.name)).slice(0,10);
  const productIdentity=p=>String(p.code||'')+'::'+String(p.name||'');
  const selectedProduct=products.find(p=>productIdentity(p)===selectedProductKey)||null;
  const selectedProductMonthly=selectedProduct?MONTH_NAMES.slice(0,11).map((month,index)=>{const ym='2026-'+String(index+1).padStart(2,'0');const rows=salesRows.filter(r=>String(r.sale_date||'').slice(0,7)===ym&&(selectedProduct.code?String(r.code||'')===String(selectedProduct.code)&&String(r.name||'')===selectedProduct.name:String(r.name||'')===selectedProduct.name));return {month,qty:rows.reduce((n,r)=>n+Number(r.qty||0),0),amount:rows.reduce((n,r)=>n+Number(r.amount||0),0)};}):[];
  const selectedProductMaxQty=Math.max(1,...selectedProductMonthly.map(m=>m.qty));
  const platformNames=['天猫','京东','抖音','小红书'];
  const platformYears=[...new Set([...platformCosts.map(r=>String(r.month_start||'').slice(0,4)),...platformExpenses.map(r=>String(r.month_start||'').slice(0,4))].filter(y=>/^20\d{2}$/.test(y)))].sort();
  const platformMonthOptions=Array.from({length:12},(_,i)=>platformYear+'-'+String(i+1).padStart(2,'0'));
  const selectedPlatformMonth=platformMonth.startsWith(platformYear+'-')?platformMonth:platformYear+'-12';
  const platformPeriodEnd=platformPeriod==='month'?selectedPlatformMonth:platformPeriod==='ytd'?selectedPlatformMonth:platformYear+'-12';
  const periodLabel=platformPeriod==='month'?selectedPlatformMonth:platformPeriod==='ytd'?platformYear+'年1—'+Number(platformPeriodEnd.slice(5,7))+'月累计':platformYear+'年全年';
  const inPlatformPeriod=(month)=>month>=platformYear+'-01'&&month<=platformPeriodEnd&&(platformPeriod!=='month'||month===selectedPlatformMonth);
  const platformExpenseDetailRows=platformExpenses.filter(r=>(platformNames.includes(r.platform)||String(r.item_name||'').includes('蒲公英'))&&String(r.month_start||'').startsWith(platformYear+'-')&&inPlatformPeriod(String(r.month_start).slice(0,7))).sort((a,b)=>String(a.month_start).localeCompare(String(b.month_start))||String(a.platform).localeCompare(String(b.platform))||String(a.expense_type).localeCompare(String(b.expense_type))||String(a.item_name).localeCompare(String(b.item_name)));
  const isBrandPromotion=(r)=>{const item=String(r.item_name||''),ref=String(r.source_row_ref||'');return item.includes('蒲公英')||item.includes('水下费用（达人）')||item.includes('水下达人')||ref.includes('xhs_pugongying')||ref.includes('waterunder');};
  const brandPromotionRows=platformExpenseDetailRows.filter(isBrandPromotion);
  const brandPromotionTotal=brandPromotionRows.reduce((n,r)=>n+Number(r.amount||0),0);
  const brandPromotionDetails=[...brandPromotionRows.reduce((map,r)=>{const key=String(r.item_name||'').includes('蒲公英')?'蒲公英':'水下笔记';map.set(key,(map.get(key)||0)+Number(r.amount||0));return map;},new Map())].map(([name,amount])=>({name,amount}));
  const expenseRowsForRatio=platformExpenseDetailRows.filter(r=>!isBrandPromotion(r)&&platformNames.includes(r.platform));
  const expenseClass=(r)=>{
    const type=String(r.expense_type||''),item=String(r.item_name||'');
    if(type==='仓储物流费'||item.includes('仓储物流'))return '仓储物流费';
    if(type==='客服'||item.includes('客服'))return '客服费';
    if(type==='广告投放'||type==='广告账户付款'||item.includes('广告投放')||item.includes('广告账户付款')||item.includes('千牛广告'))return '推广费';
    return '平台费';
  };
  const platformCodeByName={'天猫':'tmall','京东':'jd','抖音':'douyin','小红书':'xhs'};
  const platformSummary=platformNames.map(name=>{
    const platformCode=platformCodeByName[name];
    const c=platformCosts.filter(r=>r.platform===platformCode&&inPlatformPeriod(String(r.month_start||'').slice(0,7)));
    const e=expenseRowsForRatio.filter(r=>r.platform===name);
    const revenue=c.reduce((n,r)=>n+Number(r.sales_revenue||0),0);
    const cogs=c.reduce((n,r)=>n+Number(r.sales_cost||0),0);
    const gross=c.reduce((n,r)=>n+Number(r.sales_gross_profit||0),0);
    const classes=['推广费','平台费','客服费','仓储物流费'];
    const amounts=Object.fromEntries(classes.map(category=>[category,e.filter(r=>expenseClass(r)===category).reduce((n,r)=>n+Number(r.amount||0),0)]));
    const adSpend=amounts['推广费'];
    const platformFee=amounts['平台费'];
    const customerService=amounts['客服费'];
    const logistics=amounts['仓储物流费'];
    const brandPromotion=platformExpenseDetailRows.filter(r=>r.platform===name&&isBrandPromotion(r)).reduce((n,r)=>n+Number(r.amount||0),0);
    const totalSpend=adSpend+platformFee+customerService;
    const roiProfit=revenue-cogs-platformFee-customerService-logistics-adSpend;
    const finalProfit=roiProfit;
    const totalOperatingCost=totalSpend+logistics;
    return {name,revenue,cogs,gross,expense:totalSpend,totalSpend,platformFee,customerService,adSpend,logistics,brandPromotion,roiProfit,finalProfit,totalOperatingCost,adAttributedProfit:roiProfit,platformOperationProfit:finalProfit,...amounts,rate:revenue?totalOperatingCost/revenue*100:null,roi:adSpend?roiProfit/adSpend*100:null,roas:adSpend?revenue/adSpend:null,contributionMargin:revenue?finalProfit/revenue*100:null};
  });
  const platformExpenseTotals=Object.fromEntries(['推广费','平台费','客服费','仓储物流费'].map(category=>[category,platformSummary.reduce((n,p)=>n+Number(p[category]||0),0)]));
  const inventoryMovement=new Map();
  for(const row of profitRows){const m=String(row.sale_date||'').slice(0,7);if(m<'2026-09'||m>'2026-11')continue;const c=String(row.code||'').trim().toUpperCase();if(c)inventoryMovement.set(c,(inventoryMovement.get(c)||0)+Number(row.qty||0));}
  const plannedProduction={'C-69':68000,'C-77':40000,'C-64':3000,'C-13-1':-15000,'C-06':1000};
  const plannedDispatch={'C-901':5000,'C-902':5000,'C-102':3000};
  const inventoryByCode=new Map(inventoryRows.filter(r=>String(r.product_code||'').trim().toUpperCase().startsWith('C-')).map(r=>[String(r.product_code||'').trim().toUpperCase(),r]));
  [...new Set([...Object.keys(plannedProduction),...Object.keys(plannedDispatch)])].forEach(code=>{if(!inventoryByCode.has(code))inventoryByCode.set(code,{product_code:code,product_name:code,closing_qty:0,inventory_value:0});});
  const inventoryProducts=[...inventoryByCode.values()].map(r=>{const code=String(r.product_code||'').trim().toUpperCase();const threeMonthOutflow=inventoryMovement.get(code)||0;const avgMonthlyOutflow=threeMonthOutflow/3;const currentQty=Number(r.closing_qty||0);const production=plannedProduction[code]||0;const dispatch=plannedDispatch[code]||0;const projectedQty=currentQty+production-dispatch;const safetyStock=threeMonthOutflow;const spec=typeof productSpecFor==='function'?productSpecFor(code,'—'):'—';return {...r,code,spec,currentQty,production,dispatch,projectedQty,threeMonthOutflow,avgMonthlyOutflow,safetyStock,safetyGap:Math.max(0,safetyStock-projectedQty),coverageMonths:avgMonthlyOutflow>0?projectedQty/avgMonthlyOutflow:null};}).sort((a,b)=>(a.safetyGap>0?0:1)-(b.safetyGap>0?0:1)||(b.coverageMonths||0)-(a.coverageMonths||0));
  const inventoryTotalValue=inventoryRows.reduce((n,r)=>n+Number(r.inventory_value||0),0);
  const finishedGoodsValue=inventoryRows.filter(r=>String(r.product_code||'').trim().toUpperCase().startsWith('C-')).reduce((n,r)=>n+Number(r.inventory_value||0),0);
  const maxRank=Math.max(1,...rankedProducts.map(p=>rankingMode==='qty'?p.qty:p.amount));
  const maxCustomer=Math.max(1,...customers.slice(0,10).map(c=>c.amount));
  const maxPlatform=Math.max(1,...platformSummary.map(p=>p.expense));
  const maxMonth=Math.max(...MONTH_SALES);
  const budget={
    sales:496.4697,cost:188.5567,gross:307.9133,margin:62.0205,
    admin:113.28,logistics:59.576364,ads:45.799485,platform:26.27097,service:2.4,
    exhibition:3.5,travel:3.6,testing:3.6,finance:2.4,expenses:260.426819,profit:47.486481,
    ownSpend:74.470455,benchmark:74.470455,gap:0,onlineSales:262.7097
  };
  const annualForecast=actual?{
    decemberRevenue:200000,decemberCost:70000,decemberPeriodExpenses:180000,
    revenue:actual.revenue+200000,cost:actual.cost+70000,
    gross:actual.revenue+200000-(actual.cost+70000),
    selling:actual.expenseByCategory.sales,admin:actual.expenseByCategory.admin,finance:actual.expenseByCategory.finance,
    periodExpenses:actual.expenseTotal+180000,
    profitBeforeTax:actual.revenue+200000-(actual.cost+70000)-actual.expenseTotal-180000
  }:null;
  const fmtWan=v=>'¥'+Number(v).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})+'万';
  return <div className="year-end-review">
    <div className="yer-hero">
      <div className="yer-eyebrow">CIRACLE · 2026 YEAR-END REVIEW</div>
      <div className="yer-hero-row">
        <div><h2>{tr('2026年度总结会议','2026년 연말 결산회의')}</h2><p>{tr('复盘这一年，我们做成了什么、学到了什么，以及2027年要共同完成什么。','올해 우리가 이룬 것과 배운 점, 그리고 2027년에 함께 달성할 목표를 공유합니다.')}</p></div>
        <div className="yer-hero-mark" aria-hidden="true"><svg viewBox="0 0 220 92" role="img"><defs><linearGradient id="yerHeroLine" x1="0" x2="1"><stop offset="0%" stopColor="#d9a5ad"/><stop offset="100%" stopColor="#f5dce0"/></linearGradient></defs><path d="M8 70 C45 68 55 48 86 53 S139 18 169 29 S194 12 210 8" fill="none" stroke="url(#yerHeroLine)" strokeWidth="3" strokeLinecap="round"/><path d="M199 8 L210 8 L208 20" fill="none" stroke="#f5dce0" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><circle cx="86" cy="53" r="4" fill="#e5bbc2"/><circle cx="169" cy="29" r="4" fill="#e5bbc2"/><text x="8" y="88" fontSize="11" fill="#e7c7cc">2026</text><text x="169" y="88" fontSize="11" fill="#fff">2027 →</text></svg></div>
      </div>
      <div className="yer-message">{tr('2026年，我们重建经营基础；2027年，我们要把基础转化为增长与利润。','2026년은 운영 기반을 다시 세운 해였습니다. 2027년은 그 기반을 성장과 이익으로 증명하는 해입니다.')}</div>
    </div>

    <Section number="01" title={tr('2026年经营回顾','2026년 경영 현황')} subtitle={tr('先看经营结果，再看结果背后的管理改善。','실적뿐 아니라 그 실적을 뒷받침한 관리 개선도 함께 봅니다.')}>
      {loading?<div className="yer-loading">{tr('正在读取金蝶年度数据…','金蝶 연간 데이터를 불러오는 중…')}</div>:error?<div className="error">{error}</div>:<div className="yer-metrics">
        <Metric label={tr('全年预计营业收入','연간 예상 매출')} value={fmtWan(moneyWan(annualForecast?.revenue))} sub={tr('1—11月实际 + 12月预计20万元','1~11월 실적 + 12월 예상 20만 위안')} accent/>
        <Metric label={tr('全年预计营业成本','연간 예상 매출원가')} value={fmtWan(moneyWan(annualForecast?.cost))} sub={tr('1—11月实际 + 12月预计7万元','1~11월 실적 + 12월 예상 7만 위안')}/>
        <Metric label={tr('全年预计期间费用','연간 예상 기간비용')} value={fmtWan(moneyWan(annualForecast?.periodExpenses))} sub={tr('1—11月已核对 + 12月预计18万元','1~11월 확인분 + 12월 예상 18만 위안')}/>
        <Metric label={tr('全年预计税前利润','연간 예상 세전이익')} value={fmtWan(moneyWan(annualForecast?.profitBeforeTax))} sub={tr('营业收入 − 营业成本 − 期间费用','매출 − 매출원가 − 기간비용')} accent/>
      </div>}
      {!loading&&!error&&annualForecast&&<div className="yer-pnl-wrap">
        <div className="yer-pnl-heading"><b>📊 {tr('2026年度预计损益表','2026년 연간 예상 손익계산서')}</b><span>{tr('人民币 · 不含增值税 · 单位：万元','위안화 · 부가세 제외 · 단위: 만 위안')}</span></div>
        <table className="yer-pnl-table"><thead><tr><th>{tr('损益项目','손익 항목')}</th><th>{tr('1—11月实际','1~11월 실적')}</th><th>{tr('12月预计','12월 예상')}</th><th>{tr('全年预计','연간 예상')}</th></tr></thead><tbody>
          <tr className="major"><td>{tr('营业收入','매출액')}</td><td>{fmtWan(moneyWan(actual.revenue))}</td><td>{fmtWan(20)}</td><td>{fmtWan(moneyWan(annualForecast.revenue))}</td></tr>
          <tr><td>{tr('营业成本','매출원가')}</td><td>{fmtWan(moneyWan(actual.cost))}</td><td>{fmtWan(7)}</td><td>{fmtWan(moneyWan(annualForecast.cost))}</td></tr>
          <tr className="major"><td>{tr('毛利润','매출총이익')}</td><td>{fmtWan(moneyWan(actual.gross))}</td><td>{fmtWan(13)}</td><td>{fmtWan(moneyWan(annualForecast.gross))}</td></tr>
          <tr><td>{tr('销售费用','판매비')}</td><td>{fmtWan(moneyWan(actual.expenseByCategory.sales))}</td><td>—</td><td>{fmtWan(moneyWan(annualForecast.selling))}</td></tr>
          <tr><td>{tr('管理费用','관리비')}</td><td>{fmtWan(moneyWan(actual.expenseByCategory.admin))}</td><td>—</td><td>{fmtWan(moneyWan(annualForecast.admin))}</td></tr>
          <tr><td>{tr('财务费用','재무비용')}</td><td>{fmtWan(moneyWan(actual.expenseByCategory.finance))}</td><td>—</td><td>{fmtWan(moneyWan(annualForecast.finance))}</td></tr>          <tr><td>{tr('12月期间费用预计（销售/管理/财务）','12월 기간비용 예상(판매/관리/재무)')}</td><td>—</td><td>{fmtWan(18)}</td><td>{fmtWan(18)}</td></tr>
          <tr className="total"><td>{tr('期间费用合计','기간비용 합계')}</td><td>{fmtWan(moneyWan(actual.expenseTotal))}</td><td>{fmtWan(18)}</td><td>{fmtWan(moneyWan(annualForecast.periodExpenses))}</td></tr>
          <tr className="result"><td>{tr('税前利润','세전이익')}</td><td>{fmtWan(moneyWan(actual.operatingProfit))}</td><td>{fmtWan(-5)}</td><td>{fmtWan(moneyWan(annualForecast.profitBeforeTax))}</td></tr>
        </tbody></table>
      </div>}
      <div className="yer-note">{tr('统计口径：复用月度韩国会议的金蝶销售利润表及费用核对规则；仅纳入销售费用、管理费用、财务费用三项均已核对的月份。12月不采用未最终确认的导入值，按管理层预计：销售收入20万元、营业成本7万元、销售/管理/财务费用合计18万元，预计当月亏损5万元。','집계 기준: 월간 한국회의의 金蝶 판매이윤표와 비용 대조 로직을 그대로 적용합니다. 판매비·관리비·재무비 3개 항목이 모두 확인된 월만 반영합니다. 12월은 확정 전 업로드 수치를 사용하지 않고 매출 20만 위안, 매출원가 7만 위안, 판매·관리·재무비 합계 18만 위안으로 예상해 당월 5만 위안 손실로 계산합니다.')}</div>
      {!loading&&!error&&<div className="yer-actual-foot">
        <span>{tr('销售数据覆盖','매출 데이터 기간')}：{actual?.salesMonths||0}{tr('个月','개월')}</span>
        <span>{tr('费用完整核对','비용 완전 대조')}：{actual?.expenseMonths||0}{tr('个月','개월')}</span>
        <span>{tr('1—11月实际经营结余','1~11월 실제 경영손익')}：{actual?.operatingProfit==null?'—':money(actual.operatingProfit)}</span>
      </div>}
    </Section>


    <Section number="01-A" title={tr('产品与客户贡献排名','제품·거래처 매출 TOP')} subtitle={tr('按2026年金蝶销售明细统计，帮助识别真正贡献销售的产品与客户。','2026년 金蝶 판매 상세 기준으로 매출을 견인한 제품과 거래처를 확인합니다.')}>
      <div className="yer-analysis-grid">
        <div className="yer-analysis-panel">
          <div className="yer-analysis-head"><div><h4>{tr('产品销售 TOP 10','제품 매출 TOP 10')}</h4><p>{tr('同时显示销售额和数量；点击产品查看月度销售数量变化','매출액과 판매수량을 함께 표시하고, 제품을 클릭하면 월별 판매수량 추이를 확인합니다.')}</p></div><div className="yer-toggle"><button className={rankingMode==='amount'?'active':''} onClick={()=>setRankingMode('amount')}>{tr('按销售额排序','매출액 순')}</button><button className={rankingMode==='qty'?'active':''} onClick={()=>setRankingMode('qty')}>{tr('按数量排序','수량 순')}</button></div></div>
          {rankedProducts.length?rankedProducts.map((p,i)=>{const key=productIdentity(p),selected=selectedProductKey===key;return <button type="button" className="yer-rank-row yer-product-rank-row" key={key} onClick={()=>setSelectedProductKey(key)} style={{width:'100%',border:0,background:selected?'#fff4f5':'transparent',textAlign:'left',cursor:'pointer',padding:'5px 8px',color:'inherit',font:'inherit',borderRadius:8}}><div className="yer-rank-num">{String(i+1).padStart(2,'0')}</div><div className="yer-rank-main"><div className="yer-rank-label"><b>{p.name}</b><span>{money(p.amount)} · {p.qty.toLocaleString('zh-CN')} 件</span></div><div className="yer-rank-track"><i style={{width:((rankingMode==='qty'?p.qty:p.amount)/maxRank*100)+'%'}}/></div><small>{p.spec||p.code||tr('规格未记录','규격 미기재')} · {tr('毛利率','매출총이익률')} {p.margin==null?'—':p.margin.toFixed(1)+'%'}</small></div></button>}):<div className="yer-empty">{tr('暂无可用产品销售明细','제품별 판매 상세 데이터가 없습니다.')}</div>}
        </div>
        <div className="yer-analysis-panel">
          <div className="yer-analysis-head"><div><h4>{tr('交易客户 TOP 10','거래처 매출 TOP 10')}</h4><p>{tr('选择客户查看其主力产品构成','거래처를 선택하면 주력 제품 구성을 확인할 수 있습니다.')}</p></div></div>
          {customers.length?customers.slice(0,10).map((c,i)=><button className={'yer-customer-row '+((activeCustomer?.name===c.name)?'selected':'')} key={c.name} onClick={()=>setSelectedCustomer(c.name)}><span className="yer-rank-num">{String(i+1).padStart(2,'0')}</span><span className="yer-customer-name">{c.name}</span><span className="yer-customer-value">{money(c.amount)}</span><span className="yer-customer-track"><i style={{width:(c.amount/maxCustomer*100)+'%'}}/></span></button>):<div className="yer-empty">{tr('暂无可用客户销售明细','거래처별 판매 상세 데이터가 없습니다.')}</div>}
          {activeCustomer&&<div className="yer-customer-detail"><b>{activeCustomer.name} · {tr('产品 TOP 5','제품 TOP 5')}</b>{[...activeCustomer.products.values()].sort((a,b)=>b.amount-a.amount||a.name.localeCompare(b.name)||String(a.code||'').localeCompare(String(b.code||''))).slice(0,5).map((p,i)=><div key={String(p.code||'')+'|'+p.name}><span>{i+1}. {p.name}{p.code?' · '+p.code:''}</span><strong>{money(p.amount)}</strong></div>)}</div>}
        </div>
      </div>
      {selectedProduct&&<div className="yer-analysis-panel yer-product-trend" style={{marginTop:16}}><div className="yer-analysis-head"><div><h4>{selectedProduct.name} · {tr('月度销售数量趋势','월별 판매수량 추이')}</h4><p>{tr('2026年1—11月 · 按金蝶销售利润表统计','2026년 1~11월 · 金蝶 판매이윤표 기준')}</p></div><button type="button" onClick={()=>setSelectedProductKey('')} className="yer-toggle">{tr('收起','닫기')}</button></div><div style={{display:'flex',gap:24,flexWrap:'wrap',marginBottom:10}}><span>{tr('累计销售额','누적 매출')}：<b>{money(selectedProduct.amount)}</b></span><span>{tr('累计销售数量','누적 판매수량')}：<b>{selectedProduct.qty.toLocaleString('zh-CN')} 件</b></span></div><svg viewBox="0 0 770 190" role="img" aria-label={tr('产品月度销售数量柱状图','제품 월별 판매수량 막대그래프')} style={{width:'100%',height:'auto',display:'block'}}><line x1="24" y1="142" x2="750" y2="142" stroke="#d9dce2" strokeWidth="1"/>{selectedProductMonthly.map((m,i)=>{const h=m.qty?Math.max(3,m.qty/selectedProductMaxQty*94):0,x=34+i*65,y=142-h;return <g key={m.month}><rect x={x} y={y} width="34" height={h} rx="4" fill="#d7a0aa"/><text x={x+17} y={Math.max(14,y-7)} textAnchor="middle" fontSize="10" fill="#59616b">{m.qty?m.qty.toLocaleString('zh-CN'):''}</text><text x={x+17} y="163" textAnchor="middle" fontSize="10" fill="#7b828b">{m.month}</text></g>;})}</svg></div>}
      <div className="yer-data-foot">{tr('产品和客户排名均使用金蝶销售明细中的实际记录；产品毛利率仅在销售利润表存在对应产品成本时显示。','제품·거래처 순위는 金蝶 판매 상세의 실제 기록 기준이며, 제품 원가 데이터가 연결된 경우에만 매출총이익률을 표시합니다.')}</div>
    </Section>

    <Section number="01-B" title={tr('四个平台投入产出分析','4개 플랫폼 매출 대비 비용 분석')} subtitle={tr('销售额、产品成本及平台费用统一按所选期间汇总；物流费用按每月80%分摊后再累计。','매출·제품원가·플랫폼 비용을 동일한 기간으로 집계하고, 물류비는 매월 80% 배부한 금액을 합산합니다.')}>
      <div className="yer-platform-period">
        <div><b>{tr('统计期间','조회 기간')}</b><span>{periodLabel}</span></div>
        <div className="yer-period-controls">
          <select value={platformYear} onChange={e=>{setPlatformYear(e.target.value);setPlatformMonth(e.target.value+'-12');}} aria-label={tr('选择年度','연도 선택')}>
            {platformYears.map(y=><option key={y} value={y}>{y}年</option>)}
            {!platformYears.includes(platformYear)&&<option value={platformYear}>{platformYear}年</option>}
          </select>
          <select value={selectedPlatformMonth} onChange={e=>setPlatformMonth(e.target.value)} aria-label={tr('选择月份','월 선택')}>
            {platformMonthOptions.map(m=><option key={m} value={m}>{Number(m.slice(5,7))}月</option>)}
          </select>
          <select value={platformPeriod} onChange={e=>setPlatformPeriod(e.target.value)} aria-label={tr('统计口径','집계 기준')}>
            <option value="ytd">{tr('年初至所选月累计','연초~선택월 누계')}</option>
            <option value="month">{tr('当月','당월')}</option>
            <option value="year">{tr('全年','연간')}</option>
          </select>
        </div>
      </div>
      {platformLoadError&&<div className="yer-data-foot">{tr('平台数据读取提示：','플랫폼 데이터 조회 안내: ')}{platformLoadError}</div>}
      <div className="yer-inventory-table-wrap"><table className="yer-inventory-table yer-expense-table">
        <thead><tr><th>{tr('平台','플랫폼')}</th><th>{tr('平台销售额','플랫폼 매출')}</th><th>{tr('产品成本','제품원가')}</th><th>{tr('平台经营费用（不含品牌推广）','플랫폼 운영비(브랜드 홍보비 제외)')}</th><th>{tr('仓储物流费用','물류·창고비')}</th><th>{tr('平台经营利润（不含人员工资）','플랫폼 영업이익(인건비 제외)')}</th></tr></thead>
        <tbody>{platformSummary.map(p=><tr key={p.name}><td><b>{p.name}</b></td><td>{money(p.revenue)}</td><td>{money(p.cogs)}</td><td><b>{money(p.totalSpend)}</b><small className="yer-expense-rate">{tr('推广费','프로모션비')} {money(p.adSpend)} · {tr('平台费','플랫폼 수수료')} {money(p.platformFee)} · {tr('客服','고객서비스')} {money(p.customerService)}</small></td><td>{money(p.logistics)}</td><td><b className={p.finalProfit<0?'yer-stock-gap':''}>{money(p.finalProfit)}</b></td></tr>)}</tbody>
        <tfoot><tr><th>{tr('合计','합계')}</th><th>{money(platformSummary.reduce((n,p)=>n+p.revenue,0))}</th><th>{money(platformSummary.reduce((n,p)=>n+p.cogs,0))}</th><th>{money(platformSummary.reduce((n,p)=>n+p.totalSpend,0))}</th><th>{money(platformSummary.reduce((n,p)=>n+p.logistics,0))}</th><th>{money(platformSummary.reduce((n,p)=>n+p.finalProfit,0))}</th></tr></tfoot>
      </table></div>
      <div className="yer-data-foot">{tr('平台经营利润 = 平台销售额 − 产品成本 − 推广费 − 平台费 − 客服费 − 仓储物流费。蒲公英与水下笔记列为品牌推广费用，不计入平台经营利润；公司整体损益仍按原会计科目完整列支。','플랫폼 영업이익 = 플랫폼 매출 − 제품원가 − 프로모션비 − 플랫폼 수수료 − 고객서비스비 − 물류·창고비. 蒲公英 및 水下笔记는 브랜드 홍보비로 별도 표시하고 플랫폼 영업이익에서 제외합니다. 회사 전체 손익에는 기존 회계 계정대로 반영합니다.')}</div>
      <Section number="ROI" title={tr('平台ROI与ROAS分析','플랫폼 ROI 및 ROAS 분석')} subtitle={tr('以平台销售额为统一分子，扣除产品成本、平台费用、客服、仓储物流及广告花费后计算ROI；品牌推广费用单独列示。','플랫폼 매출을 기준으로 제품원가·플랫폼 비용·고객서비스·물류비·광고비를 차감해 ROI를 계산하고, 브랜드 홍보비는 별도 표시합니다.')}>
        <div className="yer-inventory-table-wrap"><table className="yer-inventory-table yer-expense-table">
          <thead><tr><th>{tr('平台','플랫폼')}</th><th>{tr('平台销售额','플랫폼 매출')}</th><th>{tr('产品成本','제품원가')}</th><th>{tr('推广费','프로모션비')}</th><th>{tr('平台费','플랫폼 수수료')}</th><th>{tr('客服费','고객서비스비')}</th><th>{tr('仓储物流费用','물류·창고비')}</th><th>{tr('ROI计算利润','ROI 계산 이익')}</th><th>ROI</th><th>ROAS</th></tr></thead>
          <tbody>{platformSummary.map(p=><tr key={p.name}><td><b>{p.name}</b></td><td>{money(p.revenue)}</td><td>{money(p.cogs)}</td><td>{money(p.adSpend)}</td><td>{money(p.platformFee)}</td><td>{money(p.customerService)}</td><td>{money(p.logistics)}</td><td>{money(p.roiProfit)}</td><td><b>{p.roi==null?'—':p.roi.toFixed(2)+'%'}</b></td><td>{p.roas==null?'—':p.roas.toFixed(2)+'x'}</td></tr>)}</tbody>
          <tfoot><tr><th>{tr('合计','합계')}</th><th>{money(platformSummary.reduce((n,p)=>n+p.revenue,0))}</th><th>{money(platformSummary.reduce((n,p)=>n+p.cogs,0))}</th><th>{money(platformSummary.reduce((n,p)=>n+p.adSpend,0))}</th><th>{money(platformSummary.reduce((n,p)=>n+p.platformFee,0))}</th><th>{money(platformSummary.reduce((n,p)=>n+p.customerService,0))}</th><th>{money(platformSummary.reduce((n,p)=>n+p.logistics,0))}</th><th>{money(platformSummary.reduce((n,p)=>n+p.roiProfit,0))}</th><th>{(()=>{const ad=platformSummary.reduce((n,p)=>n+p.adSpend,0),profit=platformSummary.reduce((n,p)=>n+p.roiProfit,0);return ad?((profit/ad)*100).toFixed(2)+'%':'—';})()}</th><th>{(()=>{const ad=platformSummary.reduce((n,p)=>n+p.adSpend,0),rev=platformSummary.reduce((n,p)=>n+p.revenue,0);return ad?(rev/ad).toFixed(2)+'x':'—';})()}</th></tr></tfoot>
        </table></div>
        <div className="yer-data-foot">{tr('ROI=(平台销售额－产品成本－平台费－客服费－仓储物流费－推广费)÷推广费×100%；ROAS=平台销售额÷推广费。蒲公英与水下笔记品牌推广费用不计入平台经营利润及ROI计算，单独列示。平台销售额并非推广归因成交额，因此ROI为平台整体投入产出指标，不代表纯推广归因ROI。','ROI=(플랫폼 매출－제품원가－플랫폼 수수료－고객서비스비－물류·창고비－프로모션비)÷프로모션비×100%; ROAS=플랫폼 매출÷프로모션비. 蒲公英 및 水下笔记 브랜드 홍보비는 플랫폼 영업이익과 ROI에서 제외하고 별도 표시합니다. 플랫폼 매출은 프로모션 귀속 매출이 아니므로 ROI는 플랫폼 전체 투입 대비 성과 지표입니다.')}</div>
        <div className="yer-brand-promotion"><span>{tr('品牌推广费用（不计入平台经营利润）','브랜드 홍보비(플랫폼 영업이익 제외)')}</span><b>{money(brandPromotionTotal)}</b></div><div className="yer-data-foot">{brandPromotionDetails.map(r=><span key={r.name} style={{marginRight:18}}>{r.name} {money(r.amount)}</span>)}</div>
        <div className="yer-data-foot"><b>{tr('平台经营利润（不含人员工资）','플랫폼 영업이익(인건비 제외)')}：</b>{money(platformSummary.reduce((n,p)=>n+p.finalProfit,0))}</div>
      </Section>
      <div className="yer-data-foot">{tr('平台费用统一读取平台费用明细所使用的 v_platform_expense_items 数据视图。物流费用逐月按公司物流费用的80%计提，并按当月四个平台销售额占比分摊；累计期间为各月分摊额之和，不使用单月销售比例重新分配。','플랫폼 비용은 플랫폼 비용명세와 동일한 v_platform_expense_items 데이터 뷰를 사용합니다. 물류비는 매월 회사 물류비의 80%를 해당 월 4개 플랫폼 매출 비중으로 배부합니다. 누계는 월별 배부액의 합이며, 특정 월의 매출 비중으로 다시 배분하지 않습니다.')}</div>
    </Section>

    <Section number="01-C" title={tr('库存与供应链｜2027年1月备货计划','재고 및 공급망｜2027년 1월 생산 계획')} subtitle={tr('沿用月度韩国会议的2026年11月末库存口径及最近三个月出库安全库存算法，并纳入1月生产与广告置换预计出库。','월간 한국회의의 2026년 11월 말 재고 기준과 최근 3개월 출고 기반 안전재고 계산을 그대로 적용하고, 1월 생산 및 광고 교환 출고 예정량을 반영합니다.')}>
      {inventoryLoadError?<div className="yer-warning neutral"><b>{tr('库存数据暂不可用','재고 데이터 조회 불가')}</b><p>{inventoryLoadError}</p></div>:!inventoryRows.length?<div className="yer-empty">{tr('未找到2026年11月末库存快照。','2026년 11월 말 재고 스냅샷을 찾지 못했습니다.')}</div>:<>
        <div className="yer-inventory-summary"><div><small>{tr('库存快照日期','재고 기준일')}</small><strong>{inventoryAsOfDate}</strong></div><div><small>{tr('库存总额','재고 총액')}</small><strong>{money(inventoryTotalValue)}</strong></div><div><small>{tr('成品库存金额','완제품 재고금액')}</small><strong>{money(finishedGoodsValue)}</strong></div></div>
        <div className="yer-plan-grid"><div className="yer-plan-card"><b>{tr('1月计划生产及入库/领用','1월 생산 및 입고·사용 계획')}</b><div><span>粉色祛痘修护液 2ml</span><strong>68,000 件</strong></div><div><span>摇摇祛痘精华液 2ml</span><strong>40,000 件</strong></div><div><span>C-64 · 5ml×5 组装</span><strong>+3,000 件</strong></div><div><span>C-13-1 · 组装领用</span><strong>−15,000 件</strong></div><div><span>C-06 · 进口到货</span><strong>+1,000 件</strong></div></div><div className="yer-plan-card"><b>{tr('广告置换预计扣减','광고 교환 출고 예정')}</b><div><span>5+2 组合套装</span><strong>5,000 套</strong></div><div><span>5+5 组合套装</span><strong>5,000 套</strong></div><div><span>痘后修护霜 50g</span><strong>3,000 件</strong></div></div></div>
        <div className="yer-inventory-table-wrap"><table className="yer-inventory-table"><thead><tr><th>{tr('商品编码','제품 코드')}</th><th>{tr('商品名称','제품명')}</th><th>{tr('规格','규격')}</th><th>{tr('当前库存','현재 재고')}</th><th>{tr('1月计划生产及入库/领用','1월 생산 및 입고·사용')}</th><th>{tr('广告置换预计扣减','광고 교환 출고')}</th><th>{tr('预计期末库存','예상 기말재고')}</th><th>{tr('安全库存（3个月）','안전재고(3개월)')}</th><th>{tr('安全库存差额','안전재고 차이')}</th><th>{tr('库存覆盖月数','재고 커버 개월')}</th></tr></thead><tbody>{inventoryProducts.map(r=><tr key={r.code}><td><b>{r.code}</b></td><td>{r.product_name||'—'}</td><td>{r.spec}</td><td>{Number(r.currentQty).toLocaleString('zh-CN')}</td><td className={r.production<0?'yer-stock-gap':''}>{r.production?((r.production>0?'+':'')+Number(r.production).toLocaleString('zh-CN')):'—'}</td><td>{r.dispatch?Number(r.dispatch).toLocaleString('zh-CN'):'—'}</td><td><b>{Number(r.projectedQty).toLocaleString('zh-CN')}</b></td><td>{r.safetyStock?Number(r.safetyStock).toLocaleString('zh-CN'):'—'}</td><td className={r.safetyGap>0?'yer-stock-gap':''}>{r.safetyGap?Number(r.safetyGap).toLocaleString('zh-CN'):'—'}</td><td>{r.coverageMonths==null?'—':r.coverageMonths.toFixed(1)+tr('个月','개월')}</td></tr>)}</tbody></table></div>
        <div className="yer-data-foot">{tr('预计期末库存 = 当前库存 + 1月计划生产 − 广告置换预计扣减；安全库存沿用月度韩国会议算法，即2026年9—11月累计出库量。广告置换数量按对应组合及产品编码单独列示，不拆分分摊至组合内单品。','예상 기말재고 = 현재 재고 + 1월 생산 계획 − 광고 교환 출고 예정량. 안전재고는 월간 한국회의와 동일하게 2026년 9~11월 누적 출고량으로 계산합니다. 광고 교환 수량은 해당 세트·제품 코드에 반영하며 구성품에 임의 배분하지 않습니다.')}</div>
      </>}
    </Section>

    <Section number="02" title={tr('今年成果','올해 성과')} subtitle={tr('不是只列任务，而是说明公司因此留下了什么能力。','업무 목록이 아니라, 그 결과 회사에 어떤 역량이 남았는지를 보여줍니다.')}>
      <div className="yer-success-grid">{SUCCESS.map((x,i)=><article className="yer-story" key={x.title}><div className="yer-story-top"><span>{x.tag}</span><em>{x.state}</em></div><h4>{x.title}</h4><p>{x.desc}</p></article>)}</div>
    </Section>

    <Section number="03" title={tr('今年遇到的困难与复盘','올해의 어려움과 배운 점')} subtitle={tr('问题不回避，但每一次反复都必须沉淀为下一次的标准。','문제를 숨기지 않습니다. 반복된 시행착오는 다음 업무의 기준으로 남겨야 합니다.')}>
      <div className="yer-challenge-grid">{CHALLENGES.map((x,i)=><article className="yer-challenge" key={x.title}><span>0{i+1}</span><h4>{x.title}</h4><p>{x.desc}</p></article>)}</div>
      <div className="yer-lessons"><b>{tr('管理层复盘意见','경영진 리뷰 의견')}</b><p>{tr('2026年暴露出的核心问题，不只是某个供应商或某个产品没做好，而是新品开发、包装打样、供应商筛选缺少统一的阶段门槛。2027年要建立“需求确认—成本核算—打样验收—稳定性测试—小批试产—量产放行”的流程，避免问题拖到生产或交付阶段才发现。','2026년 드러난 핵심 문제는 특정 공급사나 제품 하나의 실패가 아니라, 신제품 개발·패키지 샘플·공급사 선정에 공통된 단계별 기준이 부족했다는 점입니다. 2027년에는 요구사항 확정→원가 검토→샘플 승인→안정성 테스트→소량 시험생산→양산 승인 절차를 만들어 문제를 생산·납품 단계에서 뒤늦게 발견하지 않도록 해야 합니다.')}</p></div>
    </Section>

    <Section number="04" title={tr('2027年业务重点','2027년 사업 중점 과제')} subtitle={tr('把年度目标拆成公司级重点，而不是停留在数字。','연간 목표를 숫자에 그치지 않고 회사 차원의 핵심 과제로 나눕니다.')}>
      <div className="yer-priorities">
        <article><span>01</span><b>{tr('维C新品商业化','비타민C 신제품 사업화')}</b><p>{tr('同步评估跨境、一般贸易及OEM路径，明确产品定位、上市节奏、渠道策略与利润模型。','역직구·일반무역·OEM 경로를 함께 검토하고 제품 포지셔닝, 출시 일정, 채널 전략과 수익 모델을 확정합니다.')}</p></article>
        <article><span>02</span><b>{tr('建立稳定的产品开发与供应商体系','안정적인 제품 개발·공급사 체계 구축')}</b><p>{tr('吸取花盒及包装供应商反复打样的经验，新品开发坚持质量优先，完善供应商筛选、样品验收与交付管理。','패키지 공급사와 반복 샘플링의 교훈을 반영해 품질을 우선하고 공급사 선정·샘플 승인·납기 관리 기준을 세웁니다.')}</p></article>
        <article><span>03</span><b>{tr('集中资源突破线下渠道','오프라인 채널 집중 공략')}</b><p>{tr('围绕KKV、胖东来、话梅等目标客户，结合直营、代理及经销合作方式，集中资源推动有效进场。','KKV·팡둥라이·화메이 등 목표 거래처를 중심으로 직영·대리상·유통 협력 방식을 활용해 입점을 추진합니다.')}</p></article>
        <article><span>04</span><b>{tr('严格控制广告及平台运营费用','광고 및 플랫폼 운영비 엄격 관리')}</b><p>{tr('广告投入、平台扣费/服务费、第三方客服三项合计控制在年度销售目标的15%以内，按月跟踪预算执行。','광고비·플랫폼 수수료/서비스비·제3자 고객서비스 비용 합계를 연간 매출 목표의 15% 이내로 관리하고 월별 집행률을 점검합니다.')}</p></article>
        <article><span>05</span><b>{tr('调整低效线上店铺运营模式','효율이 낮은 온라인 매장 운영 방식 조정')}</b><p>{tr('针对京东、抖音等低效店铺，评估专人运营、优质代理商或类似花町的委托运营模式。','징둥·더우인 등 실적이 낮은 매장은 전담 인력, 우수 대리상 또는 화딩과 같은 위탁 운영 방식을 검토합니다.')}</p></article>
        <article><span>06</span><b>{tr('通过展会开发优质代理商','전시회를 통한 우수 대리상 발굴')}</b><p>{tr('以有效代理商线索、客户洽谈和后续订单为核心指标，建立展前准备、现场跟进与展后转化机制。','유효 대리상 리드, 상담 및 후속 주문을 핵심 지표로 삼고 전시 전 준비·현장 대응·전시 후 전환 체계를 구축합니다.')}</p></article>
      </div>
    </Section>
    <Section number="05" title={tr('2027年度经营目标与利润计划','2027년 연간 경영목표 및 손익계획')} subtitle={tr('依据最新上传的《2027经营预算_月度报表》；金额单位：万元人民币，不含增值税。','최신 업로드한 2027经营预算 월간 보고서 기준. 금액 단위: 만 위안, 부가세 제외.')}>
      <div className="yer-budget-hero">
        <div><small>{tr('年度销售目标','연간 매출 목표')}</small><strong>{fmtWan(budget.sales)}</strong><span>{tr('以客户与渠道目标汇总','거래처·채널 목표 합계')}</span></div>
        <div><small>{tr('预算毛利','예산 매출총이익')}</small><strong>{fmtWan(budget.gross)}</strong><span>{tr('综合毛利率 62.0%','가중 평균 매출총이익률 62.0%')}</span></div>
        <div><small>{tr('预算税前利润','예산 세전이익')}</small><strong>{fmtWan(budget.profit)}</strong><span>{tr('税前利润率 9.56%','법인세차감전순이익률 9.56%')}</span></div>
      </div>
      <div className="yer-budget-grid">
        <div className="yer-budget-panel"><h4>{tr('客户及渠道目标','거래처·채널 목표')}</h4>{CHANNELS.map(([name,value,desc])=><div className="yer-channel" key={name}><div><b>{name}</b><small>{desc}</small></div><strong>{fmtWan(value)}</strong><div className="yer-track"><i style={{width:(value/150*100)+'%'}}/></div></div>)}</div>
        <div className="yer-budget-panel"><h4>{tr('月度销售目标节奏','월별 매출 목표 흐름')}</h4><div className="yer-month-bars">{MONTH_SALES.map((v,i)=><div className="yer-month" key={i}><b>{v.toFixed(1)}</b><div className="yer-month-track"><i style={{height:(v/maxMonth*100)+'%'}}/></div><small>{MONTH_NAMES[i]}</small></div>)}</div><p className="yer-chart-note">{tr('按三项投入合计控制在月度销售额15%的测算口径，1—2月预算税前利润略为负值，3月起转正；11月为全年销售高峰。必须提前安排上半年现金流、新品上市、备货、营销与渠道活动。','세 항목 합계를 월 매출액의 15%로 관리하는 기준으로 산정하면 1~2월은 소폭 적자이고 3월부터 흑자 전환하며, 11월이 연간 매출 최고점입니다. 상반기 현금흐름과 신제품 출시·재고·마케팅·채널 행사를 미리 준비해야 합니다.')}</p></div>
      </div>
      <div className="yer-pnl-wrap yer-budget-pnl">
        <div className="yer-pnl-heading"><b>🧾 {tr('2027年度预计损益表','2027년 연간 예상 손익계산서')}</b><span>{tr('人民币 · 不含增值税 · 单位：万元','위안화 · 부가세 제외 · 단위: 만 위안')}</span></div>
        <table className="yer-pnl-table"><thead><tr><th>{tr('损益项目','손익 항목')}</th><th>{tr('年度预算','연간 예산')}</th><th>{tr('计算口径','산정 기준')}</th></tr></thead><tbody>
          <tr className="major"><td>{tr('营业收入','매출액')}</td><td>{fmtWan(budget.sales)}</td><td>{tr('年度销售目标','연간 매출 목표')}</td></tr>
          <tr><td>{tr('营业成本','매출원가')}</td><td>{fmtWan(budget.cost)}</td><td>{tr('按渠道毛利率反算','채널별 매출총이익률 역산')}</td></tr>
          <tr className="major"><td>{tr('毛利润','매출총이익')}</td><td>{fmtWan(budget.gross)}</td><td>{tr('营业收入 − 营业成本','매출 − 매출원가')}</td></tr>
          <tr><td>{tr('销售费用','판매비')}</td><td>{fmtWan(budget.logistics+budget.ads+budget.platform+budget.service+budget.exhibition+budget.travel+budget.testing)}</td><td>{tr('物流仓储、线上运营、展会及差旅检测等销售相关费用','물류·창고, 온라인 운영, 전시·출장·검사 등 판매 관련 비용')}</td></tr>
          <tr><td>{tr('管理费用','관리비')}</td><td>{fmtWan(budget.admin)}</td><td>{tr('年度管理费用预算','연간 관리비 예산')}</td></tr>
          <tr><td>{tr('财务费用','재무비용')}</td><td>{fmtWan(budget.finance)}</td><td>{tr('年度财务费用预算','연간 재무비용 예산')}</td></tr>
          <tr className="total"><td>{tr('期间费用合计','기간비용 합계')}</td><td>{fmtWan(budget.expenses)}</td><td>{tr('销售费用 + 管理费用 + 财务费用','판매비 + 관리비 + 재무비용')}</td></tr>
          <tr className="result"><td>{tr('税前利润','세전이익')}</td><td>{fmtWan(budget.profit)}</td><td>{tr('税前利润率 9.56%','세전이익률 9.56%')}</td></tr>
        </tbody></table>
      </div>
      <div className="yer-control-card">
        <div className="yer-control-head"><div><small>🎯 {tr('线上运营费用控制线','온라인 운영비 통제 기준')}</small><strong>{fmtWan(budget.ownSpend)}</strong><span>{tr('年度销售目标的15.0% · 三项合计硬性上限','연간 매출 목표의 15.0% · 3개 항목 합산 상한')}</span></div><div className="yer-control-rate"><b>15.0%</b><small>{tr('年度销售额占比上限','연간 매출 대비 상한')}</small></div></div>
        <div className="yer-control-bar"><i style={{width:'100%'}}/></div>
        <div className="yer-control-items">
          <div><span>{tr('线上广告投入','온라인 광고비')}</span><b>{fmtWan(budget.ads)}</b><i><em style={{width:(budget.ads/budget.ownSpend*100)+'%'}}/></i><small>{(budget.ads/budget.ownSpend*100).toFixed(1)}%</small></div>
          <div><span>{tr('平台扣费/服务费','플랫폼 수수료·서비스비')}</span><b>{fmtWan(budget.platform)}</b><i><em style={{width:(budget.platform/budget.ownSpend*100)+'%'}}/></i><small>{(budget.platform/budget.ownSpend*100).toFixed(1)}%</small></div>
          <div><span>{tr('第三方客服','제3자 고객서비스')}</span><b>{fmtWan(budget.service)}</b><i><em style={{width:(budget.service/budget.ownSpend*100)+'%'}}/></i><small>{(budget.service/budget.ownSpend*100).toFixed(1)}%</small></div>
        </div>
        <p>{tr('广告投入、平台扣费/服务费及第三方客服三项分列管理，年度合计不得突破74.47万元。按此口径测算，预算税前利润约47.49万元，税前利润率9.56%。','광고비·플랫폼 수수료/서비스비·제3자 고객서비스 비용을 각각 구분 관리하되 연간 합계 74.47만 위안을 초과할 수 없습니다. 이 기준의 예상 세전이익은 약 47.49만 위안, 세전이익률은 9.56%입니다.')}</p>
      </div>
      <div style={{marginTop:24,padding:"22px 24px",border:"1px solid #e7e8ec",borderRadius:14,background:"linear-gradient(180deg,#fff 0%,#fbfbfc 100%)"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-end",gap:16,flexWrap:"wrap",marginBottom:16}}>
          <div style={{fontSize:15,fontWeight:700,color:"#252a34"}}>{tr('广告投入与利润空间管理','광고비 투입 및 이익 여력 관리')}</div>
          <div style={{display:"flex",gap:18,flexWrap:"wrap",fontSize:12}}>
            <span style={{color:"#b45309"}}>{tr('广告盈亏平衡上限','광고비 손익분기 상한')} <b style={{fontSize:17}}>25%</b></span>
            <span style={{color:"#16845b"}}>{tr('2027年广告预算','2027년 광고 예산')} <b style={{fontSize:17}}>15%</b></span>
          </div>
        </div>
        <div role="img" aria-label="Revenue allocation: product cost 29%, customer service 1%, platform fees 10%, warehousing and logistics 20%, management expenses 15%, planned advertising 15%, retained profit 10%" style={{display:"flex",height:30,width:"100%",overflow:"hidden",borderRadius:7,background:"#edf0f3"}}>
          <div style={{width:"29%",background:"#667085"}}/>
          <div style={{width:"1%",background:"#a0a8b5"}}/>
          <div style={{width:"10%",background:"#8a95a5"}}/>
          <div style={{width:"20%",background:"#a8b0bc"}}/>
          <div style={{width:"15%",background:"#c2c8d0"}}/>
          <div style={{width:"15%",background:"#27966b"}}/>
          <div style={{width:"10%",background:"#e8edf0"}}/>
        </div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:"11px 18px",marginTop:17}}>
          {[
            ['产品成本','제품원가','29%','#667085'],
            ['客服费用','고객서비스비','1%','#a0a8b5'],
            ['平台费用','플랫폼 비용','10%','#8a95a5'],
            ['仓储物流','창고·물류비','20%','#a8b0bc'],
            ['管理费用','관리비','15%','#c2c8d0'],
            ['计划广告投入','계획 광고비','15%','#27966b'],
            ['利润预留空间','이익 확보 여력','10%','#d6dde2']
          ].map(([zh,kr,value,color])=><div key={zh} style={{display:"flex",alignItems:"center",gap:8,fontSize:12,color:"#596273"}}>
            <i style={{display:"inline-block",width:9,height:9,borderRadius:2,background:color,flexShrink:0}}/>
            <span style={{flex:1}}>{tr(zh,kr)}</span><b style={{color:"#252a34",fontSize:13}}>{value}</b>
          </div>)}
        </div>
        <p style={{margin:"18px 0 0",paddingTop:14,borderTop:"1px solid #eceef1",fontSize:13,lineHeight:1.7,fontWeight:600,color:"#303744"}}>
          {tr('盈亏平衡上限25%，2027年广告预算控制在15%以内，预留10个百分点的利润空间。','손익분기 광고비 상한은 25%이며, 2027년 광고 예산은 15% 이내로 관리해 10%p의 이익 여력을 확보합니다.')}
        </p>
      </div>
    </Section>

    <div className="yer-closing"><div>{tr('2027，不是一个人的目标，而是整个团队共同完成的经营结果。','2027년의 목표는 한 사람의 목표가 아니라, 팀 전체가 함께 만들어야 할 경영 성과입니다.')}</div><p>{tr('每个人的细致工作，最终都会成为公司的竞争力。','각자의 꼼꼼한 업무가 모여 회사의 경쟁력이 됩니다.')}</p></div>
  </div>;
}
