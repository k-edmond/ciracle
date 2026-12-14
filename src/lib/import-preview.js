import * as XLSX from 'xlsx';
import { processPlatform, suggestFields } from './import-engine.ts';

const HEADER_HINTS = {
  tmall: ['SKU', '商品ID', '商品数量'],
  jd: ['商品编号', '结算项目'],
  douyin: ['商品ID', '结算单类型'],
  xhs: ['规格ID', '商品实付'],
};

export function dateKey(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.getFullYear() + '-' + String(value.getMonth() + 1).padStart(2, '0') + '-' + String(value.getDate()).padStart(2, '0');
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (Number.isInteger(value) && value >= 20000101 && value <= 21001231) {
      const s = String(value);
      return validYmd(s.slice(0, 4), s.slice(4, 6), s.slice(6, 8));
    }
    if (value > 20000 && value < 80000) {
      const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000);
      return d.toISOString().slice(0, 10);
    }
    return '';
  }
  const s = String(value ?? '').replace(/^\uFEFF/, '').trim();
  if (/^\d{8}$/.test(s)) return validYmd(s.slice(0, 4), s.slice(4, 6), s.slice(6, 8));
  const serial = Number(s);
  if (/^\d{4,6}(\.\d+)?$/.test(s) && serial > 20000 && serial < 80000) return dateKey(serial);
  const m = s.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?(?:[T\s].*)?$/);
  if (m) return validYmd(m[1], m[2], m[3]);
  const us = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})(?:[T\s].*)?$/);
  if (us) { const year = Number(us[3]) < 100 ? 2000 + Number(us[3]) : Number(us[3]); return validYmd(year, us[1], us[2]); }
  return '';
}

function validYmd(yRaw, mRaw, dRaw) {
  const y = Number(yRaw), m = Number(mRaw), d = Number(dRaw);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (y < 2000 || y > 2100 || dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return '';
  return String(y).padStart(4, '0') + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
}

function findHeaderRow(matrix, platform) {
  const hints = HEADER_HINTS[platform] || [];
  const index = matrix.slice(0, 8).findIndex((row) =>
    hints.some((hint) => row.some((cell) => String(cell ?? '').replace(/\s/g, '').includes(hint.replace(/\s/g, ''))))
  );
  if (index < 0) throw new Error('플랫폼의 실제 컬럼 헤더 행을 찾지 못했습니다. 원본 파일의 상단 8행을 확인해야 합니다.');
  return index;
}

function matrixToParsed(matrix, platform) {
  const headerIndex = findHeaderRow(matrix, platform);
  const headers = (matrix[headerIndex] || []).map((cell) => String(cell ?? '').replace(/^\uFEFF/, '').trim());
  const rows = matrix.slice(headerIndex + 1).filter((row) => row.some((cell) => String(cell ?? '').trim())).map((row, index) => {
    const out = {};
    headers.forEach((header, col) => {
      if (header) out[header] = row[col] instanceof Date ? `${row[col].getFullYear()}-${String(row[col].getMonth() + 1).padStart(2, '0')}-${String(row[col].getDate()).padStart(2, '0')}` : row[col] ?? '';
    });
    out.__source_row = String(headerIndex + index + 2);
    return out;
  });
  if (!rows.length) throw new Error('헤더 아래에 데이터 행이 없습니다.');
  return { headers, rows, header_row: headerIndex + 1 };
}

export async function parsePlatformFile(file, platform) {
  const bytes = await file.arrayBuffer();
  let workbook;
  if (/\.csv$/i.test(file.name)) {
    const hasBom = bytes.byteLength >= 3 && new Uint8Array(bytes).slice(0, 3).join(',') === '239,187,191';
    let text = '';
    if (hasBom) text = new TextDecoder('utf-8').decode(bytes);
    else {
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
      catch { text = new TextDecoder('gb18030').decode(bytes); }
    }
    const firstLine = text.split(/\r?\n/, 1)[0] || '';
    const delimiter = (firstLine.match(/\t/g) || []).length > (firstLine.match(/,/g) || []).length ? '\t' : ',';
    workbook = XLSX.read(text, { type: 'string', FS: delimiter, cellDates: true });
  } else {
    workbook = XLSX.read(bytes, { type: 'array', cellDates: true });
  }
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) throw new Error('파일에서 읽을 수 있는 시트를 찾지 못했습니다.');
  const matrix = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, raw: true, defval: '' });
  const parsed = matrixToParsed(matrix, platform);
  return { ...parsed, sheet_name: sheetName };
}

export function buildMappingOverrides(rows = []) {
  const overrides = { tmall: {}, jd: {}, douyin: {}, xhs: {} };
  for (const row of rows) {
    const platform = String(row.platform || '');
    const externalKey = String(row.external_key || '');
    if (!platform || !externalKey) continue;
    let components = row.mapping_json;
    if (typeof components === 'string') {
      try { components = JSON.parse(components); } catch { continue; }
    }
    const target = overrides[platform] || (overrides[platform] = {});
    if (!Array.isArray(components) || components.length === 0) {
      target[externalKey] = { sales: [], gifts: [] };
      continue;
    }
    const mapping = { sales: [], gifts: [] };
    for (const item of components) {
      const code = String(item.code || '').trim().toUpperCase();
      if (item.kind === 'exclude' || !code) { mapping.exclude = true; continue; }
      const entry = { code, factor: Number(item.factor || 0), share: Number(item.share || 0) };
      if (item.kind === 'gift' || entry.share <= 0) mapping.gifts.push(entry);
      else mapping.sales.push(entry);
    }
    target[externalKey] = mapping;
  }
  return overrides;
}

export function previewPlatformImport(platform, rows, headers, mappingOverrides = {}) {
  const fields = suggestFields(platform, headers);
  const required = {
    tmall: ['date', 'qty', 'amount'],
    jd: ['date', 'itemNo', 'qty', 'income', 'type'],
    douyin: ['date', 'productId', 'qty', 'income', 'type'],
    xhs: ['date', 'specId', 'qty', 'income', 'type'],
  }[platform] || [];
  const missing = required.filter((key) => !fields[key]);
  if (platform === 'tmall' && !fields.sku && !fields.itemId) missing.push('sku/itemId');
  if (missing.length) return { ok: false, fields, missing, error: '필수 원본 컬럼을 찾지 못했습니다: ' + missing.join(', ') };

  const daily = new Map();
  const dateExceptions = [];
  for (const row of rows) {
    const date = dateKey(row[fields.date]);
    const hasData = Boolean(
      row[fields.sku] || row[fields.itemId] || row[fields.itemNo] || row[fields.productId] || row[fields.specId] ||
      row[fields.qty] || row[fields.amount] || row[fields.income] || row[fields.settlement] || row[fields.type]
    );
    if (!hasData) continue;
    if (!date) {
      dateExceptions.push({ severity: 'review', reason: '原始日期为空或无法识别；不自动归属统计期间', raw: row });
      continue;
    }
    daily.set(date, [...(daily.get(date) || []), row]);
  }
  if (!daily.size) return { ok: false, fields, missing: [], dateExceptions, error: '원본 날짜에서 유효한 통계일을 찾지 못했습니다.' };

  const dailySnapshots = [...daily.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, dayRows]) => ({
    date,
    ...processPlatform(platform, dayRows, fields, mappingOverrides),
  }));
  const sales = new Map();
  const gifts = new Map();
  const exceptions = [...dateExceptions];
  let adjustments = 0;
  for (const day of dailySnapshots) {
    adjustments += Number(day.adjustments || 0);
    exceptions.push(...day.exceptions);
    for (const line of day.sales) {
      const key = line.code + '|' + line.spec;
      const current = sales.get(key);
      if (current) {
        current.qty += Number(line.qty || 0);
        current.grossQty = Number(current.grossQty || 0) + Number(line.grossQty || 0);
        current.refundQty = Number(current.refundQty || 0) + Number(line.refundQty || 0);
        current.amount += Number(line.amount || 0);
        current.refund += Number(line.refund || 0);
        current.grossAmount = Number(current.grossAmount ?? current.amount) + Number(line.grossAmount ?? line.amount ?? 0);
        current.refundAmount = Number(current.refundAmount ?? current.refund) + Number(line.refundAmount ?? line.refund ?? 0);
        current.netQty = current.qty;
        current.netAmount = current.amount - current.refund;
        current.unitPrice = current.grossQty ? current.grossAmount / current.grossQty : 0;
      } else sales.set(key, { ...line });
    }
    for (const line of day.gifts) {
      const key = line.code + '|' + line.spec;
      const current = gifts.get(key);
      if (current) current.qty += line.qty;
      else gifts.set(key, { ...line });
    }
  }
  const salesRows = [...sales.values()];
  const giftRows = [...gifts.values()];
  const totals = {
    amount: salesRows.reduce((n, x) => n + x.amount, 0),
    refunds: salesRows.reduce((n, x) => n + x.refund, 0),
    adjusted: salesRows.reduce((n, x) => n + x.amount - x.refund, 0),
    qty: salesRows.reduce((n, x) => n + x.qty, 0),
    gifts: giftRows.reduce((n, x) => n + x.qty, 0),
    adjustments,
  };
  const dates = [...daily.keys()].sort();
  return {
    ok: true, platform, fields, dailySnapshots, sales: salesRows, gifts: giftRows, exceptions,
    totals, period_start: dates[0], period_end: dates[dates.length - 1],
    valid_date_rows: [...daily.values()].reduce((n, x) => n + x.length, 0),
    date_exception_count: dateExceptions.length,
    exception_counts: exceptions.reduce((out, item) => { out[item.severity] = (out[item.severity] || 0) + 1; return out; }, {}),
  };
}

