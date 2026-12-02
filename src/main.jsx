import React from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

const platforms = [
  { key: 'tmall', name: '天猫' },
  { key: 'jd', name: '京东' },
  { key: 'douyin', name: '抖音' },
  { key: 'xhs', name: '小红书' },
];

function App() {
  const configured = Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);
  return <div className="shell">
    <aside className="sidebar">
      <div className="brand"><span className="mark">C</span><div><b>CIRACLE</b><small>SALES COMPASS</small></div></div>
      <div className="nav-label">经营分析</div>
      <div className="nav-item active">经营总览</div>
      <div className="nav-item">平台销售</div>
      <div className="nav-item">产品分析</div>
      <div className="nav-item">退款与调整</div>
      <div className="nav-label">数据管理</div>
      <div className="nav-item">Excel 数据导入</div>
      <div className="nav-item">产品编码映射</div>
      <div className="nav-item">导入记录</div>
      <div className="sidebar-foot">上海稀拉克儿生物科技有限公司</div>
    </aside>
    <main className="main">
      <header><div><div className="eyebrow">CIRACLE · MANAGEMENT REPORT</div><h1>经营总览</h1><p>线上渠道销售数据分析</p></div><div className="period">数据期间：待连接数据源</div></header>
      <section className="status"><span className={configured ? "dot ok" : "dot"}></span><div><b>{configured ? "数据库配置已就绪" : "等待配置数据库连接"}</b><p>{configured ? "下一步将验证登录权限及报表数据读取。" : "当前为基础界面版本，尚未读取或修改任何业务数据。"}</p></div></section>
      <section className="metrics">
        {['销售净额','商品销量','退款金额','赠品数量'].map((label,i)=><article className="metric" key={label}><span>{label}</span><strong>—</strong><small>{i===0?'人民币（元）':'待数据接入'}</small></article>)}
      </section>
      <section className="panel">
        <div className="panel-head"><div><h2>平台销售概览</h2><p>按平台展示销售额、退款及净销售额</p></div><span className="tag">待接入真实数据</span></div>
        <div className="platforms">{platforms.map(p=><div className="platform" key={p.key}><b>{p.name}</b><strong>—</strong><small>销售净额（元）</small></div>)}</div>
      </section>
      <section className="panel">
        <div className="panel-head"><div><h2>数据口径</h2><p>经营报表统一采用以下规则</p></div></div>
        <div className="rules">
          <div><b>重复数据</b><span>同平台、同期间的重复版本仅保留一个有效报表版本，原始上传记录保留。</span></div>
          <div><b>非商品收入</b><span>编码 952765037457 单独归类为会员注册收入，不计入商品销售及赠品。</span></div>
          <div><b>产品编码</b><span>英文编码不区分大小写，例如 f-31 与 F-31 视为同一产品。</span></div>
          <div><b>期间汇总</b><span>周、月、年报表从订单日期对应的原始数据重新汇总，不叠加重叠快照。</span></div>
        </div>
      </section>
      <footer>内部经营管理报表 · CIRACLE</footer>
    </main>
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);