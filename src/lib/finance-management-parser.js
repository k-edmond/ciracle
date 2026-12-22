import { financeAccountCategories } from './finance-account-parser.js';

const clean = value => String(value ?? '').replace(/[\s\u00a0]/g, '').trim();
const amount = value => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  let text = String(value ?? '').trim().replace(/[￥¥元,，\s]/g, '');
  if (!text || ['-', '—', '－'].includes(text)) return 0;
  const negative = /^\(.*\)$/.test(text) || /^-/.test(text);
  text = text.replace(/[()]/g, '').replace(/^-/, '');
  const parsed = Number(text);
  return Number.isFinite(parsed) ? (negative ? -parsed : parsed) : 0;
};
const dateValue = value => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value === 'number' && Number.isFinite(value) && value >= 1 && value <= 100000) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  const text = String(value ?? '').trim();
  const m = text.match(/(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})日?/);
  if (m) return m[1] + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[3]).padStart(2, '0');
  return null;
};
const monthOf = value => {
  const date = dateValue(value);
  return date ? date.slice(0, 7) + '-01' : null;
};
const monthHeader = (value, fallbackYear) => {
  const text = clean(value);
  const m = text.match(/(?:(20\d{2})[.年/-]?)?(\d{1,2})月/);
  if (!m) return null;
  const year = Number(m[1] || fallbackYear);
  const month = Number(m[2]);
  return month >= 1 && month <= 12 ? year + '-' + String(month).padStart(2, '0') + '-01' : null;
};
const headerIndex = (rows, required) => rows.findIndex(row => {
  const values = (row || []).map(clean);
  return required.every(aliases => values.some(value => aliases.some(alias => value.includes(alias))));
});
const colIndex = (row, aliases) => (row || []).findIndex(cell => aliases.some(alias => clean(cell).includes(alias)));
const monthEnd = monthStart => {
  const [y,m] = monthStart.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0,10);
};

export function parseManagementFinanceWorkbook(sheets, documentType, selectedPeriod) {
  const fallbackYear = Number(String(selectedPeriod).slice(0,4)) || new Date().getFullYear();
  const byKey = new Map();
  const issues = [];
  const inventoryRows = [];
  let inventoryAsOfDate = null;
  const add = (monthStart, category, itemName, value, basis, rowRef) => {
    if (!monthStart || !Number.isFinite(value) || value === 0) return;
    const key = [monthStart, category, basis, itemName].join('|');
    const current = byKey.get(key);
    if (current) current.amount = Number((current.amount + value).toFixed(2));
    else byKey.set(key, {month_start:monthStart,category,item_name:itemName,amount:Number(value.toFixed(2)),amount_basis:basis,source_row_ref:rowRef});
  };

  if (documentType === 'sales_detail') {
    let found = false;
    for (const sheet of sheets) {
      const rows = sheet.rows || [];
      const hi = headerIndex(rows, [['销售日期','单据日期','日期'], ['销售收入'], ['税额']]);
      if (hi < 0) continue;
      found = true;
      const h = rows[hi];
      const dateCol = colIndex(h, ['销售日期','单据日期','日期']);
      const revenueCol = colIndex(h, ['销售收入']);
      const taxCol = colIndex(h, ['税额']);
      const productCodeCol = colIndex(h, ['商品编号','商品编码','产品编码']);
      for (let i=hi+1;i<rows.length;i++) {
        const row=rows[i]||[], monthStart=monthOf(row[dateCol]);
        if (productCodeCol >= 0 && !clean(row[productCodeCol])) continue;
        if (!monthStart) continue;
        add(monthStart,'revenue','金蝶销售收入（不含税）',amount(row[revenueCol]),'ex_vat',sheet.name+'|row='+(i+1));
        add(monthStart,'sales_vat','销售增值税（销项税额）',amount(row[taxCol]),'tax',sheet.name+'|row='+(i+1));
      }
    }
    if (!found) issues.push('销售明细表未找到销售日期、销售收入、税额字段');
  } else if (documentType === 'profit_statement') {
    let found = false;
    for (const sheet of sheets) {
      const rows=sheet.rows||[];
      const hi=headerIndex(rows,[['单据日期','销售日期','日期'],['销售收入'],['销售成本']]);
      if(hi<0) continue;
      found=true;
      const h=rows[hi],dateCol=colIndex(h,['单据日期','销售日期','日期']),revenueCol=colIndex(h,['销售收入']),costCol=colIndex(h,['销售成本']),productCodeCol=colIndex(h,['商品编号','商品编码','产品编码']);
      for(let i=hi+1;i<rows.length;i++){
        const row=rows[i]||[],monthStart=monthOf(row[dateCol]);
        // 金蝶利润表按订单先列订单合计（商品编号为空），再列商品明细；只统计商品明细，避免订单合计与商品行重复累计。
        if (productCodeCol >= 0 && !clean(row[productCodeCol])) continue;
        if(!monthStart) continue;
        add(monthStart,'product_cost','金蝶销售成本',amount(row[costCol]),'ex_vat',sheet.name+'|row='+(i+1));
        add(monthStart,'internal_check_revenue','销售利润表收入核对值',amount(row[revenueCol]),'ex_vat',sheet.name+'|row='+(i+1));
      }
    }
    if(!found) issues.push('销售利润表未找到单据日期、销售收入、销售成本字段');
  } else if (documentType === 'marketing_expense') {
    let found=false;
    for(const sheet of sheets){
      const rows=sheet.rows||[];
      const hi=rows.findIndex(row=>(row||[]).some(cell=>/20\d{2}[.年/-]?\d{1,2}月/.test(clean(cell))));
      if(hi<0) continue;
      const h=rows[hi]||[];
      const monthCols=h.map((cell,index)=>({index,month:monthHeader(cell,fallbackYear)})).filter(x=>x.month);
      if(!monthCols.length) continue;
      const labelCol=Math.max(0,colIndex(h,['区分','구분']));
      const totalRowIndex=rows.findIndex((row,index)=>index>hi && /合计|合計|합계/.test(clean(row?.[labelCol])));
      if(totalRowIndex<0){issues.push('营销费用表未找到合计行：'+sheet.name);continue;}
      found=true;
      const totalRow=rows[totalRowIndex]||[];
      for(const col of monthCols) add(col.month,'marketing','市场营销费（含税，原表月度合计）',amount(totalRow[col.index]),'incl_vat',sheet.name+'|row='+(totalRowIndex+1)+'|month='+col.month.slice(0,7));
    }
    if(!found) issues.push('营销费用表未识别到年度月份列和合计行');
  } else if (documentType === 'expense_detail') {
    let found=false;
    for(const sheet of sheets){
      const rows=sheet.rows||[];
      const hi=headerIndex(rows,[['科目编码'],['科目名称']]);
      if(hi<0) continue;
      const h=rows[hi],codeCol=colIndex(h,['科目编码']),nameCol=colIndex(h,['科目名称']);
      const dateCol=colIndex(h,['日期','发生日期','记账日期']);
      let valueCol=colIndex(h,['金额','本期发生额','借方金额','费用金额']);
      if(valueCol<0) valueCol=4;
      const basis=h.some(x=>/不含税/.test(String(x)))?'ex_vat':h.some(x=>/含税/.test(String(x)))?'incl_vat':'unknown';
      for(let i=hi+1;i<rows.length;i++){
        const row=rows[i]||[],code=clean(row[codeCol]),name=String(row[nameCol]??'').trim();
        const mappedCategory=financeAccountCategories[code];
        const category=mappedCategory==='tax'?'tax_surcharge':mappedCategory;
        if(!category||!name) continue;
        const monthStart=dateCol>=0?monthOf(row[dateCol]):String(selectedPeriod)+'-01';
        add(monthStart,category,code+' '+name,amount(row[valueCol]),basis,sheet.name+'|row='+(i+1)+'|account='+code);
        found=true;
      }
    }
    if(!found) issues.push('费用明细表未识别到可映射的科目编码明细；请检查表头和金额列');
  } else if (documentType === 'manual_pnl') {
    let found=false;
    for(const sheet of sheets){
      const rows=sheet.rows||[];
      const hi=rows.findIndex(row=>(row||[]).some(cell=>/项目|科目|구분|항목/.test(clean(cell)))&&(row||[]).some(cell=>monthHeader(cell,fallbackYear)));
      if(hi<0) continue;
      const h=rows[hi]||[],labelCol=colIndex(h,['项目','科目','구분','항목']);
      const monthCols=h.map((cell,index)=>({index,month:monthHeader(cell,fallbackYear)})).filter(x=>x.month);
      const basis=h.some(x=>/不含税/.test(String(x)))?'ex_vat':h.some(x=>/含税/.test(String(x)))?'incl_vat':'unknown';
      for(let i=hi+1;i<rows.length;i++){
        const row=rows[i]||[],label=String(row[labelCol]??'').trim(),text=clean(label);
        if(!text) continue;
        let category=null;
        if(/收入|매출/.test(text)) category='revenue';
        else if(/产品成本|商品成本|主营业务成本|원가/.test(text)) category='product_cost';
        else if(/营销|广告|推广|마케팅|광고/.test(text)) category='marketing';
        else if(/工资|薪酬|社保|公积金|인건비|급여/.test(text)) category='payroll_insurance';
        else if(/物流|仓储|快递|运费|물류/.test(text)) category='logistics';
        else if(/所得税|所得稅/.test(text)) category='income_tax';
        else if(/税金及附加|附加税|세금/.test(text)) category='tax_surcharge';
        else if(/检测|备案/.test(text)) category='testing_filing';
        else if(/报销|其他|기타/.test(text)) category='other';
        if(!category) continue;
        for(const col of monthCols) add(col.month,category,label,amount(row[col.index]),basis,sheet.name+'|row='+(i+1)+'|month='+col.month.slice(0,7));
        found=true;
      }
    }
    if(!found) issues.push('手动经营损益表未识别到项目列和月份列');
  } else if (documentType === 'inventory_balance') {
    for (const sheet of sheets) {
      const rows = sheet.rows || [];
      const hi = headerIndex(rows, [['商品编号'], ['商品名称'], ['商品类别']]);
      if (hi < 0) continue;
      const header = rows[hi] || [];
      const subHeader = rows[hi + 1] || [];
      const codeCol = colIndex(header, ['商品编号']);
      const nameCol = colIndex(header, ['商品名称']);
      const categoryCol = colIndex(header, ['商品类别']);
      const specCol = colIndex(header, ['规格型号']);
      const unitCol = colIndex(header, ['基本单位']);
      const qtyCol = colIndex(subHeader, ['基本数量']);
      const unitCostCol = colIndex(subHeader, ['单位成本']);
      const valueCol = colIndex(subHeader, ['成本']);
      if ([codeCol, nameCol, qtyCol, unitCostCol, valueCol].some(x => x < 0)) {
        issues.push('库存表未识别到商品编号、商品名称、基本数量、单位成本及成本列：' + sheet.name);
        continue;
      }
      for (const row of rows) {
        for (const cell of row || []) {
          const raw = String(cell ?? '');
          const rangeEnd = raw.match(/(?:至|到)\\s*(20\\d{2}[-/.]\\d{1,2}[-/.]\\d{1,2})/);
          if (rangeEnd) inventoryAsOfDate = dateValue(rangeEnd[1]) || inventoryAsOfDate;
          const dateMatches = [...raw.matchAll(/20\\d{2}[-/.]\\d{1,2}[-/.]\\d{1,2}/g)];
          for (const match of dateMatches) {
            const parsed = dateValue(match[0]);
            if (parsed && (!inventoryAsOfDate || parsed > inventoryAsOfDate)) inventoryAsOfDate = parsed;
          }
        }
      }
      for (let i = hi + 2; i < rows.length; i++) {
        const row = rows[i] || [];
        const productCode = String(row[codeCol] ?? '').trim();
        const productName = String(row[nameCol] ?? '').trim();
        if (!productCode || !productName || clean(productCode) === '合计') continue;
        inventoryRows.push({
          product_code: productCode,
          product_name: productName,
          closing_qty: amount(row[qtyCol]),
          unit_cost: amount(row[unitCostCol]),
          inventory_value: amount(row[valueCol]),
          source_row_ref: sheet.name + '|row=' + (i + 1),
          product_category: categoryCol >= 0 ? String(row[categoryCol] ?? '').trim() : null,
          spec: specCol >= 0 ? String(row[specCol] ?? '').trim() : null,
          unit: unitCol >= 0 ? String(row[unitCol] ?? '').trim() : null
        });
      }
    }
    if (!inventoryRows.length) issues.push('未识别到库存商品明细行，请检查商品编号及库存数量列。');
    if (!inventoryAsOfDate) issues.push('未能从库存表原始日期范围识别盘点基准日；不会使用上传日期推断。');
  } else {
    issues.push('该资料类型尚未配置内部经营损益解析规则');
  }

  const items=[...byKey.values()].map(item=>({...item,source_period_start:item.month_start,source_period_end:monthEnd(item.month_start)}));
  const months=[...new Set(items.map(x=>x.month_start))].sort();
  return {items,inventoryRows,as_of_date:inventoryAsOfDate,issues,months,document_type:documentType,selected_period:selectedPeriod};
}
