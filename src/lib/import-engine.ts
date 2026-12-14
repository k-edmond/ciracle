import { PLATFORM_MAP, PRODUCTS } from '../data/platform-mappings'
export type PlatformId='tmall'|'jd'|'douyin'|'xhs'
export type RawRecord=Record<string,string>
export type FieldMap=Record<string,string>
export type ImportedSale={code:string;name:string;spec:string;qty:number;unitPrice:number;amount:number;refund:number;raw:RawRecord;grossQty?:number}
export type ImportedGift={code:string;name:string;spec:string;qty:number;raw:RawRecord}
export type ImportedException={severity:string;reason:string;raw:RawRecord}
export type ImportedPlatform={platform:PlatformId;sales:ImportedSale[];gifts:ImportedGift[];exceptions:ImportedException[];adjustments:number}
export type MappingOverride=Record<string,Record<string,{sales:{code:string;factor:number;share:number}[];gifts:{code:string;factor:number;share:number}[];exclude?:boolean}>>
const clean=(v:unknown)=>String(v??'').replace(/\u00a0/g,' ').trim()
const normalizeProductCode=(v:unknown)=>clean(v).toUpperCase()
const number=(v:unknown)=>{let x=clean(v).replace(/[¥￥,，\s]/g,'');const paren=/^[（(].*[）)]$/.test(x);x=x.replace(/[()（）]/g,'');const n=Number(x);return Number.isFinite(n)?(paren?-Math.abs(n):n):0}
const digits=(v:unknown)=>clean(v).replace(/\D/g,'')
const add=(map:Map<string,any>,code:string,qty:number,amount:number,refund:number,raw:RawRecord)=>{const canonicalCode=normalizeProductCode(code),p=PRODUCTS[canonicalCode];if(!p)return;const key=canonicalCode+'|'+p.spec;const x=map.get(key)||{code:canonicalCode,name:p.name,spec:p.spec,qty:0,amount:0,refund:0,grossQty:0,refundQty:0,grossAmount:0,refundAmount:0,netQty:0,netAmount:0,raw};if(qty>0)x.grossQty+=qty;if(qty<0)x.refundQty+=qty;x.qty+=qty;x.amount+=amount;x.refund+=refund;x.grossAmount+=amount;x.refundAmount+=refund;x.netQty=x.qty;x.netAmount=x.amount-x.refund;map.set(key,x)}
const aliases:Record<PlatformId,Record<string,string[]>>={
tmall:{date:['账期','打款时间','确认收货时间','统计日期','结算日期','日期','订单完成时间'],sku:['SKU','SKU编码','商品SKU','商家SKU','SKU信息','规格编码'],itemId:['商品ID','宝贝ID','商品编号'],qty:['商品数量','购买数量','拍下数量','成交数量','数量'],amount:['订单实际金额','实际金额','实付金额','商品实付金额','支付金额','货款收入'],refund:['退款金额','退款成功金额','售后退款金额'],name:['商品标题','商品名称','宝贝标题']},
jd:{date:['结算时间','结算日期','账单日期','日期'],itemNo:['商品编号','商品编码','SKU编码','商家编码'],qty:['商品数量','数量','商品件数','成交数量'],income:['收入金额合计','收入金额','结算金额合计','结算金额','商品金额'],type:['结算项目','项目类型','业务类型','收支类型'],name:['商品名称','商品标题']},
douyin:{date:['结算时间','结算日期','账单日期','日期'],productId:['商品ID','商品id','商品编号','产品ID'],qty:['商品数量','数量','结算数量'],income:['收入合计','收入金额合计','商品收入'],settlement:['结算金额'],type:['结算单类型','结算类型','订单状态','结算状态'],name:['商品名称','商品标题']},
xhs:{date:['结算时间','结算日期','账单日期','日期'],specId:['规格ID','规格id','商品规格ID','SKU ID'],qty:['商品数量','数量','结算数量'],income:['商品实付/实退','商品实付','商品实付金额','实付金额','收入金额'],refund:['商品实退','商品实退金额','退款金额'],type:['交易类型','结算类型','账单类型','业务类型','订单类型'],name:['商品名称','商品标题']}
}
export function suggestFields(platform:PlatformId,headers:string[]):FieldMap{
 const out:FieldMap={}
 const normalizeHeader=(value:string)=>String(value??'').replace(/^\\uFEFF/,'').trim().toLowerCase().replace(/[\\s_]/g,'')
 for(const [field,names] of Object.entries(aliases[platform])){
  // Exact header matches win over substring matches. This prevents JD's
  // blank "预计结算时间" column from shadowing the populated "结算时间" column.
  const exact=names.map(name=>headers.find(header=>normalizeHeader(header)===normalizeHeader(name))).find(Boolean)
  out[field]=exact||names.map(name=>headers.find(header=>normalizeHeader(header).includes(normalizeHeader(name)))).find(Boolean)||''
 }
 return out
}
export function processPlatform(platform:PlatformId,rows:RawRecord[],fields:FieldMap,mappingOverrides?:MappingOverride):ImportedPlatform{
 const sales=new Map<string,ImportedSale>(),gifts=new Map<string,ImportedGift>(),exceptions:ImportedException[]=[]
 let adjustments=0
 const get=(row:RawRecord,k:string)=>fields[k]?clean(row[fields[k]]):''
 for(const raw of rows){
  const type=get(raw,'type'),qtyRaw=number(get(raw,'qty'));if(!Object.values(raw).some(v=>clean(v)))continue
  const hasExternal=Boolean(get(raw,'sku')||get(raw,'itemId')||get(raw,'itemNo')||get(raw,'productId')||get(raw,'specId'))
  const hasNumericValue=Boolean(number(get(raw,'income'))||number(get(raw,'amount'))||number(get(raw,'settlement'))||qtyRaw)
  if(!get(raw,'date')&&!hasExternal&&!hasNumericValue&&!type)continue
  // Rows are grouped by their source date before this function runs; the date column remains in raw data for traceability.
  let key=''
  if(platform==='tmall'){const sku=get(raw,'sku');const external=sku?clean(sku.split('|')[0]):clean(get(raw,'itemId'));key=external?(sku?'sku:':'itemId:')+external:''}
  if(platform==='jd'){const external=digits(get(raw,'itemNo'));key=external?'itemNo:'+external:''}
  if(platform==='douyin'){const external=digits(get(raw,'productId'));key=external?'productId:'+external:''}
  if(platform==='xhs'){const external=get(raw,'specId');key=external?'specId:'+external:''}
  if(platform==='douyin'&&/保证金退款|支出退回/.test(type)){adjustments+=number(get(raw,'settlement'));exceptions.push({severity:'adjustment',reason:'非商品结算调整（保证金退款），独立列示',raw});continue}
  if(platform==='jd'&&type&&!/订单正向|商品销售|销售|订单逆向|逆向/.test(type)&&!/退货|退款|取消/.test(type)){exceptions.push({severity:'excluded',reason:'京东非商品订单项目排除',raw});continue}
  if(platform==='douyin'&&type&&!/已结算|结算后退款/.test(type)){exceptions.push({severity:'excluded',reason:'抖音非商品销售结算项目排除',raw});continue}
  if(platform==='xhs'&&type&&!/结算入账|退款|退货/.test(type)){exceptions.push({severity:'excluded',reason:'小红书非商品结算项目排除',raw});continue}
  if(platform==='jd'&&/保险|短信|服务费|其他费用/.test(type)){exceptions.push({severity:'excluded',reason:'京东服务费用不计入商品销售',raw});continue}
  
  
  if(!key||qtyRaw===0&&number(get(raw,'income'))===0&&number(get(raw,'amount'))===0)continue
  const platformOverrides=mappingOverrides?.[platform]
  // Use a DB override when this exact external key exists; otherwise fall back to the maintained static map.
  // An explicit empty DB mapping remains authoritative and can still disable a key.
  const mapping=platformOverrides?.[key] ?? PLATFORM_MAP[platform]?.[key]
  if(mapping?.exclude){exceptions.push({severity:'non_product',reason:'原始映射表标记为非商品项目：不计入商品销售',raw:{...raw,__external_key:key}});continue}
  if(!mapping||(!mapping.sales.length&&!mapping.gifts.length)){
   const amount=platform==='tmall'?number(get(raw,'amount'))-number(get(raw,'refund')):platform==='xhs'?number(get(raw,'income'))+number(get(raw,'refund')):number(get(raw,'income'))
   const member=platform==='tmall'&&key==='itemId:952765037457'
   exceptions.push({severity:member?'non_product':'unmapped',reason:member?'会员权益收入：从商品销售中剔除':('映射表未找到外部键 '+key+'；不自动猜测商品或赠品'),raw:{...raw,__external_key:key,__excluded_amount:String(amount)}});continue
  }
  let qty=qtyRaw,amount=0,refund=0
  if(platform==='tmall'){amount=number(get(raw,'amount'));refund=Math.abs(number(get(raw,'refund')))}
  else if(platform==='xhs'){const income=number(get(raw,'income')),refundSource=number(get(raw,'refund'));if(/退款|退货/.test(type)||income<0||refundSource<0){amount=0;refund=Math.abs(income+refundSource);if(qty>0)qty=-qty}else{amount=income+refundSource;refund=0}}
  else {amount=number(get(raw,'income'));if((platform==='douyin'&&/结算后退款/.test(type))||(platform==='jd'&&/订单逆向|逆向|退货|退款|取消/.test(type))||amount<0){refund=Math.abs(amount);amount=0;if(qty>0)qty=-qty}}
  if(platform==='jd'&&type&&!/订单正向|商品销售|销售|订单逆向|逆向|退货|退款|取消/.test(type)){exceptions.push({severity:'excluded',reason:'京东非正向商品结算项目排除',raw});continue}
  const tracedRaw={...raw,__external_key:key}
  for(const c of mapping.sales){const q=qty*c.factor,a=amount*c.share,r=refund*c.share;add(sales,c.code,q,a,r,tracedRaw)}
  for(const c of mapping.gifts){const code=normalizeProductCode(c.code),p=PRODUCTS[code];if(!p)continue;const key2=code+'|'+p.spec,x=gifts.get(key2)||{code,name:p.name,spec:p.spec,qty:0,raw:tracedRaw};x.qty+=qty*c.factor;gifts.set(key2,x)}
 }
 return {platform,sales:[...sales.values()].map(r=>({...r,unitPrice:r.grossQty?r.amount/r.grossQty:(r.qty<0?r.refund/Math.abs(r.qty):0)})),gifts:[...gifts.values()],exceptions,adjustments}
}
