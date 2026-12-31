import { useEffect, useRef, useState } from 'react';
import { useApp } from '../state/AppContext';
import { Icon } from '../components/Icon';
import { CATEGORY_COLOR_PALETTE, OTHER_CATEGORY_ID, parseKeywords } from '../lib/classifier';
import { formatBytes, uid } from '../lib/format';
import { toast } from '../state/toast';
import type { CategoryDef } from '../types';

const REPO_URL = 'https://github.com/gxhjp2020/invoice-ledger';

export function SettingsPage() {
  const {
    invoices,
    reimbursements,
    categories,
    updateCategories,
    deleteCategory,
    reclassifyAll,
    exportBackup,
    importBackup,
    clearAll,
    loadDemo,
  } = useApp();

  const backupInputRef = useRef<HTMLInputElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editKeywords, setEditKeywords] = useState('');
  const [editColor, setEditColor] = useState(CATEGORY_COLOR_PALETTE[0]);
  const [newName, setNewName] = useState('');
  const [newKeywords, setNewKeywords] = useState('');
  const [newColor, setNewColor] = useState(CATEGORY_COLOR_PALETTE[8]);
  const [busy, setBusy] = useState<string | null>(null);
  const [usage, setUsage] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    if (navigator.storage && typeof navigator.storage.estimate === 'function') {
      navigator.storage
        .estimate()
        .then((est) => {
          if (alive && typeof est.usage === 'number') setUsage(est.usage);
        })
        .catch(() => undefined);
    }
    return () => {
      alive = false;
    };
  }, [invoices, reimbursements]);

  const startEdit = (c: CategoryDef) => {
    setEditingId(c.id);
    setEditName(c.name);
    setEditKeywords(c.keywords.join('、'));
    setEditColor(c.color);
  };

  const handleSaveEdit = async (c: CategoryDef) => {
    const name = c.builtin ? c.name : editName.trim();
    if (!name) {
      toast.error('分类名称不能为空');
      return;
    }
    if (categories.some((x) => x.id !== c.id && x.name === name)) {
      toast.error(`已存在名为「${name}」的分类`);
      return;
    }
    const next = categories.map((x) =>
      x.id === c.id
        ? { ...x, name: c.id === OTHER_CATEGORY_ID ? x.name : name, keywords: parseKeywords(editKeywords), color: editColor }
        : x,
    );
    try {
      await updateCategories(next);
      setEditingId(null);
      toast.success(`分类「${name}」已保存，可点击「重新自动归类」让规则生效`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '保存失败');
    }
  };

  const handleAdd = async () => {
    const name = newName.trim();
    if (!name) {
      toast.error('请输入分类名称');
      return;
    }
    if (name === '其他') {
      toast.error('「其他」是内置兜底分类，请换一个名称');
      return;
    }
    if (categories.some((c) => c.name === name)) {
      toast.error(`已存在名为「${name}」的分类`);
      return;
    }
    const cat: CategoryDef = {
      id: `custom_${uid().slice(0, 8)}`,
      name,
      color: newColor,
      keywords: parseKeywords(newKeywords),
      builtin: false,
    };
    const others = categories.filter((c) => c.id === OTHER_CATEGORY_ID);
    const rest = categories.filter((c) => c.id !== OTHER_CATEGORY_ID);
    try {
      await updateCategories([...rest, cat, ...others]);
      setNewName('');
      setNewKeywords('');
      toast.success(`已添加分类「${name}」，自定义分类会优先于内置分类参与自动归类`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '添加失败');
    }
  };

  const handleDelete = async (c: CategoryDef) => {
    const count = invoices.filter((i) => i.category === c.id).length;
    const ok = window.confirm(
      `删除自定义分类「${c.name}」？\n\n${count > 0 ? `该分类下的 ${count} 张发票将移入「其他」。` : '该分类下暂无发票。'}`,
    );
    if (!ok) return;
    try {
      await deleteCategory(c.id);
      if (editingId === c.id) setEditingId(null);
      toast.success(`分类「${c.name}」已删除`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '删除失败');
    }
  };

  const handleReclassifyAll = async () => {
    setBusy('reclassify');
    try {
      const n = await reclassifyAll();
      toast.success(n > 0 ? `已按当前关键词规则重新归类 ${n} 张发票` : '所有未报销发票的归类已是最新，无需调整');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '重新归类失败');
    } finally {
      setBusy(null);
    }
  };

  const handleExport = async () => {
    setBusy('export');
    try {
      await exportBackup();
      toast.success('备份已导出（包含全部发票 PDF、报销记录与分类配置）');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '导出失败');
    } finally {
      setBusy(null);
    }
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    const ok = window.confirm(
      `导入备份「${file.name}」将覆盖当前所有数据（${invoices.length} 张发票、${reimbursements.length} 条报销记录），是否继续？`,
    );
    if (!ok) {
      if (backupInputRef.current) backupInputRef.current.value = '';
      return;
    }
    setBusy('import');
    try {
      await importBackup(file);
      toast.success('备份已导入，发票、报销记录与分类配置已恢复');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '导入失败');
    } finally {
      setBusy(null);
      if (backupInputRef.current) backupInputRef.current.value = '';
    }
  };

  const handleDemo = async () => {
    setBusy('demo');
    try {
      const r = await loadDemo();
      if (r.added.length > 0) {
        toast.success(`已载入 ${r.added.length} 张示例发票${r.duplicates.length ? `，跳过重复 ${r.duplicates.length} 张` : ''}`);
      } else if (r.duplicates.length > 0) {
        toast.info('示例发票已全部导入过，无需重复载入');
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '示例数据载入失败');
    } finally {
      setBusy(null);
    }
  };

  const handleClear = async () => {
    const ok = window.confirm(
      `确定清空全部数据吗？\n\n将删除 ${invoices.length} 张发票、${reimbursements.length} 条报销记录，并把分类配置重置为默认。\n此操作不可恢复，建议先「导出备份」。`,
    );
    if (!ok) return;
    setBusy('clear');
    try {
      await clearAll();
      setEditingId(null);
      toast.success('已清空全部数据');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '清空失败');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h1 className="page-title">设置</h1>
          <p className="page-sub">管理品类与关键词规则、备份 / 恢复本地数据</p>
        </div>
      </div>

      <div className="settings-stack">
        <section className="card">
          <div className="card-head">
            <div>
              <div className="card-title">
                <Icon name="tag" size={16} /> 品类与自动归类规则
              </div>
              <div className="card-desc">
                匹配顺序：先看项目名称（含税收分类前缀），再看销售方；同一字段内自定义分类优先于内置分类，关键词不区分大小写；都不命中归入「其他」
              </div>
            </div>
            <button className="btn btn-sm" type="button" onClick={handleReclassifyAll} disabled={busy === 'reclassify'}>
              {busy === 'reclassify' ? <span className="spinner sm" /> : <Icon name="refresh" size={14} />}
              重新自动归类
            </button>
          </div>
          <div className="setting-section-body">
            <div className="cat-def-list">
              {categories.map((c) => {
                const isEditing = editingId === c.id;
                return (
                  <div className="cat-def-item" key={c.id} data-cat-id={c.id}>
                    <div className="cat-def-row">
                      <span className="cat-def-name">
                        <span className="cat-dot" style={{ background: c.color, width: 10, height: 10 }} />
                        {c.name}
                        <span className={`badge ${c.builtin ? 'badge-slate' : 'badge-teal'}`}>{c.builtin ? '内置' : '自定义'}</span>
                        {c.id === OTHER_CATEGORY_ID ? (
                          <span className="muted" style={{ fontSize: 12, fontWeight: 400 }}>
                            兜底分类
                          </span>
                        ) : null}
                      </span>
                      <span className="muted" style={{ fontSize: 12 }}>
                        {c.keywords.length} 个关键词
                      </span>
                      <div className="cat-def-actions">
                        <button className="btn btn-sm btn-ghost" type="button" onClick={() => (isEditing ? setEditingId(null) : startEdit(c))}>
                          <Icon name="edit" size={14} /> {isEditing ? '收起' : '编辑'}
                        </button>
                        {!c.builtin ? (
                          <button className="btn btn-sm btn-danger" type="button" onClick={() => handleDelete(c)}>
                            <Icon name="trash" size={14} /> 删除
                          </button>
                        ) : null}
                      </div>
                    </div>
                    {c.keywords.length > 0 ? (
                      <div className="cat-def-keywords">
                        {c.keywords.slice(0, 12).map((k) => (
                          <span className="kw-chip" key={k}>
                            {k}
                          </span>
                        ))}
                        {c.keywords.length > 12 ? <span className="kw-more">+{c.keywords.length - 12}</span> : null}
                      </div>
                    ) : (
                      <div className="cat-def-keywords">
                        <span className="kw-more">
                          {c.id === OTHER_CATEGORY_ID ? '未命中任何关键词的发票归入此分类' : '暂未配置关键词（仅支持在发票库中手动选择）'}
                        </span>
                      </div>
                    )}
                    {isEditing ? (
                      <div className="cat-edit-box">
                        <div className="form-row-2">
                          <div className="field">
                            <label className="field-label" htmlFor={`edit-cat-name-${c.id}`}>
                              分类名称{c.builtin ? '（内置分类名称不可修改）' : ''}
                            </label>
                            <input
                              id={`edit-cat-name-${c.id}`}
                              className="input"
                              value={editName}
                              disabled={c.builtin}
                              onChange={(e) => setEditName(e.target.value)}
                            />
                          </div>
                          <div className="field">
                            <span className="field-label">标识色</span>
                            <div className="color-swatches">
                              {CATEGORY_COLOR_PALETTE.map((col) => (
                                <button
                                  key={col}
                                  type="button"
                                  className={`swatch${editColor === col ? ' active' : ''}`}
                                  style={{ background: col }}
                                  aria-label={`选择颜色 ${col}`}
                                  onClick={() => setEditColor(col)}
                                />
                              ))}
                            </div>
                          </div>
                        </div>
                        <div className="field">
                          <label className="field-label" htmlFor={`edit-cat-kw-${c.id}`}>
                            关键词（用逗号、顿号或换行分隔）
                          </label>
                          <textarea
                            id={`edit-cat-kw-${c.id}`}
                            className="textarea"
                            rows={3}
                            value={editKeywords}
                            placeholder="例如：汽油、柴油、加油、中石化"
                            onChange={(e) => setEditKeywords(e.target.value)}
                          />
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                          <button className="btn btn-sm" type="button" onClick={() => setEditingId(null)}>
                            取消
                          </button>
                          <button className="btn btn-sm btn-primary" type="button" onClick={() => handleSaveEdit(c)}>
                            保存修改
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            <div className="add-cat-box">
              <div className="card-title" style={{ fontSize: 13.5 }}>
                <Icon name="plus" size={15} /> 新增自定义分类
              </div>
              <div className="form-row-2">
                <div className="field">
                  <label className="field-label" htmlFor="new-cat-name">
                    分类名称
                  </label>
                  <input
                    id="new-cat-name"
                    className="input"
                    placeholder="例如：通讯费、差旅、车辆维修"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                  />
                </div>
                <div className="field">
                  <span className="field-label">标识色</span>
                  <div className="color-swatches">
                    {CATEGORY_COLOR_PALETTE.map((col) => (
                      <button
                        key={col}
                        type="button"
                        className={`swatch${newColor === col ? ' active' : ''}`}
                        style={{ background: col }}
                        aria-label={`选择颜色 ${col}`}
                        onClick={() => setNewColor(col)}
                      />
                    ))}
                  </div>
                </div>
              </div>
              <div className="field">
                <label className="field-label" htmlFor="new-cat-kw">
                  关键词（命中项目名称或销售方的发票会自动归入该分类）
                </label>
                <textarea
                  id="new-cat-kw"
                  className="textarea"
                  rows={2}
                  placeholder="例如：话费、流量、宽带、中国移动"
                  value={newKeywords}
                  onChange={(e) => setNewKeywords(e.target.value)}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button className="btn btn-primary" type="button" onClick={handleAdd}>
                  <Icon name="plus" size={15} /> 添加分类
                </button>
              </div>
            </div>
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <div>
              <div className="card-title">
                <Icon name="database" size={16} /> 数据与备份
              </div>
              <div className="card-desc">
                当前保存在本机浏览器 IndexedDB：{invoices.length} 张发票（{formatBytes(invoices.reduce((s, i) => s + i.fileSize, 0))}）、
                {reimbursements.length} 条报销记录
                {usage !== null ? ` · 浏览器已用存储约 ${formatBytes(usage)}` : ''}
              </div>
            </div>
          </div>
          <div className="setting-section-body">
            <div className="field-hint">
              数据只保存在当前浏览器中，清理浏览器数据或更换设备前请先导出备份。备份文件为 JSON（内嵌发票 PDF 的 Base64），导入时会整体覆盖当前数据。
            </div>
            <div className="data-actions">
              <button className="btn" type="button" onClick={handleExport} disabled={busy !== null}>
                {busy === 'export' ? <span className="spinner sm" /> : <Icon name="download" size={15} />} 导出备份
              </button>
              <button className="btn" type="button" onClick={() => backupInputRef.current?.click()} disabled={busy !== null}>
                {busy === 'import' ? <span className="spinner sm" /> : <Icon name="upload" size={15} />} 导入备份
              </button>
              <input
                ref={backupInputRef}
                type="file"
                accept=".json,application/json"
                style={{ display: 'none' }}
                onChange={(e) => handleImportFile(e.target.files?.[0])}
              />
              <button className="btn" type="button" onClick={handleDemo} disabled={busy !== null}>
                {busy === 'demo' ? <span className="spinner sm" /> : <Icon name="sparkles" size={15} />} 载入示例发票
              </button>
              <button className="btn btn-danger" type="button" onClick={handleClear} disabled={busy !== null || invoices.length === 0}>
                {busy === 'clear' ? <span className="spinner sm" /> : <Icon name="trash" size={15} />} 清空全部数据
              </button>
            </div>
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <div>
              <div className="card-title">
                <Icon name="info" size={16} /> 关于
              </div>
              <div className="card-desc">发票分类报销助手 · 纯前端本地处理的开源工具</div>
            </div>
          </div>
          <div className="setting-section-body">
            <div className="about-grid">
              <div>
                <b>应用名称</b> 发票分类报销助手（Invoice Ledger）
              </div>
              <div>
                <b>版本</b> v1.0.0
              </div>
              <div>
                <b>开源协议</b> MIT License
              </div>
              <div>
                <b>项目地址</b>{' '}
                <a href={REPO_URL} target="_blank" rel="noreferrer">
                  github.com/gxhjp2020/invoice-ledger
                </a>
              </div>
              <div>
                <b>技术栈</b> React + TypeScript + Vite · pdf.js · pdf-lib · IndexedDB
              </div>
              <div>
                <b>隐私说明</b> 无后端、无统计、无上传，关闭页面即清除内存数据
              </div>
            </div>
            <div className="field-hint">
              设计思路参考了开源社区中的发票合并打印工具（如 Tom-wc/fpzs），但本项目为独立实现，未复用其代码；在发票合并打印的基础上增加了
              「品类自动归类统计」与「按报销金额智能匹配方案」两项核心能力，并以 MIT 协议开放源代码。
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
