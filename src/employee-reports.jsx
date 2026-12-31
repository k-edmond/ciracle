import React, { useEffect, useState } from 'react';

const REPORTS = [
  { id: 'zhou', name: '周晓琴', file: 'zhou-xiaoqin-2026.txt', role: '备案 · 数据 · 达人种草 · 视觉物料' },
  { id: 'zhao', name: '赵冬雪', file: 'zhao-dongxue-2026.txt', role: '化妆品备案 · 供应链采购管理' },
  { id: 'zhang', name: '张冬冬', file: 'zhang-dongdong-2026.txt', role: '财务 · 人事 · 行政 · 品牌业务支持' }
];

export default function EmployeeReports({ lang = 'zh' }) {
  const [active, setActive] = useState('zhou');
  const [documents, setDocuments] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    Promise.all(REPORTS.map(async report => {
      const response = await fetch(`${import.meta.env.BASE_URL}employee-reports/${report.file}`);
      if (!response.ok) throw new Error(`${report.name} 자료를 불러오지 못했습니다.`);
      return [report.id, await response.text()];
    })).then(entries => {
      if (alive) setDocuments(Object.fromEntries(entries));
    }).catch(e => { if (alive) setError(e.message || '자료를 불러오지 못했습니다.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);
  const current = REPORTS.find(x => x.id === active) || REPORTS[0];
  return <div className="employee-reports">
    <section className="panel employee-report-intro">
      <div className="panel-head">
        <div><div className="eyebrow">CIRACLE · 2026 EMPLOYEE REPORTS</div>
          <h2>{lang === 'ko' ? '직원 연말 업무총결' : '员工年度工作总结'}</h2>
          <p>{lang === 'ko' ? '발표자별 원본 자료' : '按汇报人查看年度工作总结原文'}</p>
        </div><span className="tag">2026</span>
      </div>
      <div className="employee-report-tabs">
        {REPORTS.map(r => <button type="button" key={r.id} className={active === r.id ? 'active' : ''} onClick={() => setActive(r.id)}>
          <b>{r.name}</b><small>{r.role}</small>
        </button>)}
      </div>
    </section>
    <section className="panel employee-report-document">
      <div className="panel-head"><div><h2>{current.name}</h2><p>{current.role}</p></div><span className="tag">原文资料</span></div>
      {loading ? <div className="empty-panel compact">正在读取汇报资料…</div> : error ? <div className="error">{error}</div> :
        <pre className="employee-report-text">{documents[active] || '暂无内容'}</pre>}
    </section>
  </div>;
}
