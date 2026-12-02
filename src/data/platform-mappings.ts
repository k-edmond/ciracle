import { mappingRows } from './mapping-rows'
export type Component={code:string;factor:number;share:number}
export type Product={name:string;spec:string}
export const PRODUCTS:Record<string,Product>={
"C-05":{name:"稀拉克儿粉色祛痘修护液",spec:"16ml"},"C-06":{name:"稀拉克儿摇摇祛痘精华液",spec:"16ml"},
"C-64":{name:"稀拉克儿毛孔清洁祛黑头鼻贴",spec:"5ml*5"},"C-65":{name:"稀拉克儿毛孔清洁祛黑头鼻贴",spec:"5ml*10"},
"C-69":{name:"稀拉克儿粉色祛痘修护液",spec:"2ml"},"C-77":{name:"稀拉克儿摇摇祛痘精华液",spec:"2ml"},
"C-101":{name:"稀拉克儿粉色祛痘修护液（焕新配方）",spec:"5ml"},"C-102":{name:"稀拉克儿痘后修护霜",spec:"50g"},
"C-59":{name:"稀拉克儿摇摇祛痘精华液",spec:"5ml"},
"C-80":{name:"稀拉克儿水光匀透精华露",spec:"12ml"},
"C-13-1":{name:"稀拉克儿毛孔清洁祛黑头鼻贴 （贴标）",spec:"5ml*1"},
"F-31":{name:"双头棉签（白）",spec:"30B-1"},"F-66":{name:"黑头铲",spec:"1"},
"F-65":{name:"可拉伸湿敷巾",spec:"50片/包"},"F-17":{name:"发带",spec:"个"}
}
export const PLATFORM_MAP:Record<string,Record<string,{sales:Component[];gifts:Component[];exclude?:boolean}>>={}
for(const line of mappingRows.split(/\r?\n/)){
 const [platform,lookup,key,components]=line.split('|')
 if(!platform||!lookup||!key||!components)continue
 const bucket=PLATFORM_MAP[platform]||(PLATFORM_MAP[platform]={})
 const entry=bucket[lookup+':'+key]||(bucket[lookup+':'+key]={sales:[],gifts:[]})
 for(const raw of components.split(';')){
  const [codeRaw,factorRaw,shareRaw]=raw.split(':')
  const code=codeRaw.trim().toUpperCase(),factor=Number(factorRaw),share=Number(shareRaw)
  if(code==="__EXCLUDE__"){entry.exclude=true;continue}
  if(!PRODUCTS[code]||!Number.isFinite(factor)||!Number.isFinite(share))continue
  if(share>0)entry.sales.push({code,factor,share})
  else entry.gifts.push({code,factor,share:0})
 }
}
