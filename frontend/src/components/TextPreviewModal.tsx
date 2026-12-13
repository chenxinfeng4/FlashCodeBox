import React, { useEffect, useState } from 'react';
import { copyText, errMsg } from '../lib/api';
import { fetchTextContent, isPdfFile } from '../lib/preview';
import { fileUrl, wgetUrl } from './MessageRow';
import type { MessageView } from '../types';

interface TextPreviewModalProps {
  m: MessageView;
  token: string | null | undefined;
  onClose: () => void;
}

type PreviewState =
  | { phase: 'loading' }
  | { phase: 'error'; message: string }
  | { phase: 'binary' }
  | { phase: 'ready'; html: string; text: string; lines: number; formatted: boolean; autoDetected: boolean };

/**
 * 文本预览弹窗（txt/json/md/脚本等）：
 * - 内容经 fetch 下载接口取得，highlight.js 高亮（动态 import，主包不含 hljs）；
 * - hljs.highlight 输出已完成 HTML 转义，dangerouslySetInnerHTML 安全；
 * - 行号为独立数字列（按换行数生成），避免拆分高亮 span 破坏跨行语法着色。
 */
export default function TextPreviewModal({ m, token, onClose }: TextPreviewModalProps) {
  const [state, setState] = useState<PreviewState>({ phase: 'loading' });
  const [copiedText, setCopiedText] = useState<'idle' | 'ok' | 'fail'>('idle');
  const [copiedLink, setCopiedLink] = useState<'idle' | 'ok' | 'fail'>('idle');
  // PDF 交给浏览器自带阅读器渲染（?inline=1），不抓文本、不高亮
  const isPdf = isPdfFile(m.filename || '');

  useEffect(() => {
    if (isPdf) return;
    let dead = false;
    (async () => {
      try {
        const content = await fetchTextContent(fileUrl(m, token), m.filename || '');
        if (dead) return;
        if (content.binary) {
          setState({ phase: 'binary' });
          return;
        }
        let text = content.text;
        let formatted = false;
        if (content.lang === 'json') {
          try {
            const parsed: unknown = JSON.parse(text);
            if (parsed !== null && typeof parsed === 'object') {
              text = JSON.stringify(parsed, null, 2);
              formatted = true;
            }
          } catch (_) {
            /* 非合法 JSON，按原文展示 */
          }
        }
        const hljs = (await import('highlight.js')).default;
        if (dead) return;
        const lang = content.lang;
        let html: string;
        let autoDetected = false;
        if (lang && lang !== 'plaintext' && hljs.getLanguage(lang)) {
          html = hljs.highlight(text, { language: lang }).value;
        } else if (lang === 'plaintext') {
          html = hljs.highlight(text, { language: 'plaintext' }).value;
        } else {
          html = hljs.highlightAuto(text).value;
          autoDetected = true;
        }
        setState({ phase: 'ready', html, text, lines: text.split('\n').length, formatted, autoDetected });
      } catch (e) {
        if (!dead) setState({ phase: 'error', message: errMsg(e) });
      }
    })();
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m.id, token]);

  // ESC 关闭
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const copyFullText = async () => {
    if (state.phase !== 'ready') return;
    setCopiedText(await copyText(state.text) ? 'ok' : 'fail');
    window.setTimeout(() => setCopiedText('idle'), 1200);
  };

  const copyLink = async () => {
    setCopiedLink(await copyText(wgetUrl(m, token)) ? 'ok' : 'fail');
    window.setTimeout(() => setCopiedLink('idle'), 1200);
  };

  return (
    <div className="preview-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="preview-wrap">
        <div className="preview-panel" role="dialog" aria-modal="true" aria-label={`预览 ${m.filename || '文件'}`}>
        <div className="preview-head">
          <div className="preview-title">
            <div className="preview-name" title={m.filename || ''}>{m.filename || '未命名文件'}</div>
          </div>
          <div className="preview-actions">
            {state.phase === 'ready' && (
              <button
                className={`pv-iconbtn${copiedText !== 'idle' ? ' ' + copiedText : ''}`}
                type="button" title={copiedText === 'ok' ? '已复制全文' : copiedText === 'fail' ? '复制失败' : '复制全文'}
                aria-label="复制全文" onClick={copyFullText}
              >
                {copiedText === 'idle' ? (
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                    <rect x="9" y="9" width="12" height="12" rx="2" stroke="currentColor" strokeWidth="1.8" fill="none" />
                    <path d="M5 15V5a2 2 0 012-2h10" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
                  </svg>
                ) : copiedText === 'ok' ? '✓' : '✕'}
              </button>
            )}
            <button
              className={`pv-iconbtn${copiedLink !== 'idle' ? ' ' + copiedLink : ''}`}
              type="button" title={copiedLink === 'ok' ? '已复制链接' : copiedLink === 'fail' ? '复制失败' : '复制链接'}
              aria-label="复制链接" onClick={copyLink}
            >
              {copiedLink === 'idle' ? (
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path d="M10 14a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
                  <path d="M14 10a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
                </svg>
              ) : copiedLink === 'ok' ? '✓' : '✕'}
            </button>
            <a
              className="pv-dlbtn" download={m.filename || ''} href={fileUrl(m, token)}
              title="下载" aria-label="下载"
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path d="M12 3v11m0 0l-4.5-4.5M12 14l4.5-4.5" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M4.5 19.5h15" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
              </svg>
            </a>
          </div>
        </div>

        <div className="preview-body">
          {isPdf ? (
            <iframe
              className="preview-pdf"
              src={fileUrl(m, token, true)}
              title={m.filename || 'PDF 预览'}
            />
          ) : (
            <>
              {state.phase === 'loading' && <div className="preview-status">正在读取…</div>}
              {state.phase === 'error' && <div className="preview-status">读取失败：{state.message}</div>}
              {state.phase === 'binary' && (
                <div className="preview-status">
                  这是二进制文件，不支持预览，可点击右上角「下载」获取。
                </div>
              )}
              {state.phase === 'ready' && (
                <>
                  <div className="preview-gutter" aria-hidden="true">
                    {Array.from({ length: state.lines }, (_, i) => (
                      <span key={i}>{i + 1}</span>
                    ))}
                  </div>
                  <pre className="preview-code"><code className="hljs" dangerouslySetInnerHTML={{ __html: state.html }} /></pre>
                </>
              )}
            </>
          )}
        </div>
        </div>
        {/* 关闭按钮骑在面板右上角（半出框），与下载按钮拉开距离防误触 */}
        <button className="preview-close" type="button" title="关闭 (Esc)" aria-label="关闭" onClick={onClose}>✕</button>
      </div>
    </div>
  );
}
