import React, { useState } from 'react';
import { copyText, humanBytes, isImageName } from '../lib/api';
import { isTextLikeName, isPdfFile } from '../lib/preview';
import FileIcon from './FileIcon';
import type { MessageView } from '../types';

// 浏览器的 <img>/<a> 请求无法带自定义 header，文件 URL 统一附带房间令牌
export function fileUrl(m: MessageView, token: string | null | undefined, inline?: boolean): string {
  const base = m.download_url || `api/room/${encodeURIComponent(m.room_code || '')}/messages/${m.id}/file`;
  const sep = base.includes('?') ? '&' : '?';
  return base + sep + 'token=' + encodeURIComponent(token || '') + (inline ? '&inline=1' : '');
}

/**
 * 可直接交给 wget/curl 的绝对下载地址：
 * - 相对路径换算成 <origin><pathname> 前缀（与邀请链接同一规则，兼容反代子路径）；
 * - 形如 /file/<令牌>/<文件名>：令牌走路径段（wget 会把 ?query 拼进保存名，不能放 query），
 *   文件名收尾，wget / curl -O 均直接存为原文件名，无需自定义请求头。
 */
export function wgetUrl(m: MessageView, token: string | null | undefined): string {
  const base = fileUrl(m, token);
  const q = base.indexOf('?');
  const path = (q >= 0 ? base.slice(0, q) : base).replace(/^\.\//, '');
  const name = (m.filename || '').replace(/[\\/]/g, '_');
  const prefix = location.origin + location.pathname.replace(/index\.html$/, '');
  return prefix + path + '/' + encodeURIComponent(token || '') + (name ? '/' + encodeURIComponent(name) : '');
}

const CopyIcon = (
  <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
    <rect x="9" y="9" width="12" height="12" rx="2" stroke="currentColor" strokeWidth="1.8" fill="none" />
    <path d="M5 15V5a2 2 0 012-2h10" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
  </svg>
);

const LinkIcon = (
  <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
    <path d="M10 14a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
    <path d="M14 10a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
  </svg>
);

const DownloadIcon = (
  <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
    <path d="M12 3v11m0 0l-4.5-4.5M12 14l4.5-4.5" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M4.5 19.5h15" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
  </svg>
);

interface MessageRowProps {
  m: MessageView;
  mine: boolean;
  token: string | null | undefined;
  onImageClick: (m: MessageView) => void;
  /** 缩略图加载完成（高度从 0 膨胀），调用方可决定是否重新吸底 */
  onImgLoad?: () => void;
  /** 文本类文件卡片点击 → 请求预览（由调用方按体积分流：预览或提示下载） */
  onPreview: (m: MessageView) => void;
}

/**
 * 单条消息：自己右侧绿气泡，他人左侧白气泡 + 群名片；
 * 图片消息为缩略图（点击灯箱），文件消息为文件卡。
 * 常驻操作按钮：文字=复制内容，文件/图片=复制 wget 可用的下载链接。
 */
export default function MessageRow({ m, mine, token, onImageClick, onImgLoad, onPreview }: MessageRowProps) {
  const [act, setAct] = useState<'idle' | 'ok' | 'fail'>('idle');

  const flash = (ok: boolean) => {
    setAct(ok ? 'ok' : 'fail');
    window.setTimeout(() => setAct('idle'), 1200);
  };

  const actionBtn = (label: string, onClick: () => void, icon: React.ReactNode) => (
    <button
      type="button"
      className={`msgact${act !== 'idle' ? ' ' + act : ''}`}
      title={act === 'ok' ? '已复制' : act === 'fail' ? '复制失败' : label}
      aria-label={label}
      onClick={onClick}
    >
      {act === 'idle' ? icon : act === 'ok' ? '✓' : '✕'}
    </button>
  );

  const copyTextContent = async () => flash(await copyText(m.text || ''));
  const copyDownloadLink = async () => flash(await copyText(wgetUrl(m, token)));

  // 文件类消息的下载按钮（<a download> 原生下载，无需复制反馈态）
  const downloadBtn = (
    <a
      className="msgact dl"
      download={m.filename || ''}
      href={fileUrl(m, token)}
      title="下载"
      aria-label="下载"
    >
      {DownloadIcon}
    </a>
  );

  return (
    <div className={`chatrow ${mine ? 'mine' : 'theirs'}`} id={`msg-${m.id}`}>
      <div className="msgcol">
        {!mine && <div className="sender-name">{m.sender || ''}</div>}
        {m.type === 'text' ? (
          <div className="msgwrap">
            <div className={mine ? 'chatbubble me' : 'chatbubble other'}>{m.text || ''}</div>
            {actionBtn('复制文字', copyTextContent, CopyIcon)}
          </div>
        ) : isImageName(m.filename || '') ? (
          <div className={mine ? 'imgcard me-card' : 'imgcard'}>
            <img
              className="thumb"
              loading="lazy"
              src={fileUrl(m, token, true)}
              alt={m.filename || ''}
              title={`${m.filename || ''}（${humanBytes(m.size)}）· 点击放大`}
              onClick={() => onImageClick(m)}
              onLoad={onImgLoad}
            />
            {actionBtn('复制下载链接（wget/curl 可直接下载）', copyDownloadLink, LinkIcon)}
            {downloadBtn}
          </div>
        ) : isTextLikeName(m.filename || '') || isPdfFile(m.filename || '') ? (
          <div className={mine ? 'filecard me-card' : 'filecard'}>
            <div
              className="filecard-body clickable"
              role="button"
              tabIndex={0}
              title={`${m.filename || ''}（${humanBytes(m.size)}）· 点击预览`}
              onClick={() => onPreview(m)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPreview(m); }
              }}
            >
              <div className="filecard-info">
                <div className="filecard-name" title={m.filename || ''}>{m.filename || '未命名文件'}</div>
                <div className="filecard-size">{humanBytes(m.size)}</div>
              </div>
              <FileIcon name={m.filename} />
            </div>
            {actionBtn('复制下载链接（wget/curl 可直接下载）', copyDownloadLink, LinkIcon)}
            {downloadBtn}
          </div>
        ) : (
          <div className={mine ? 'filecard me-card' : 'filecard'}>
            <a
              className="filecard-body"
              download={m.filename || ''}
              href={fileUrl(m, token)}
              title={`${m.filename || ''}（${humanBytes(m.size)}）· 点击下载`}
            >
              <div className="filecard-info">
                <div className="filecard-name" title={m.filename || ''}>{m.filename || '未命名文件'}</div>
                <div className="filecard-size">{humanBytes(m.size)}</div>
              </div>
              <FileIcon name={m.filename} />
            </a>
            {actionBtn('复制下载链接（wget/curl 可直接下载）', copyDownloadLink, LinkIcon)}
            {downloadBtn}
          </div>
        )}
      </div>
    </div>
  );
}
