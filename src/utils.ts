export function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

export function formatNumber(value: number | null | undefined): string {
  return new Intl.NumberFormat('zh-CN').format(Number(value || 0));
}

export function truncate(value: string, maxLength = 80): string {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text;
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function relativeTime(iso: string, now = Date.now()): string {
  const time = new Date(iso).getTime();
  if (!Number.isFinite(time)) return '';
  const diff = now - time;
  if (diff < MINUTE) return '刚刚';
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)} 分钟前`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)} 小时前`;
  if (diff < 2 * DAY) return '昨天';
  if (diff < 7 * DAY) return `${Math.floor(diff / DAY)} 天前`;
  return formatMonthDay(iso);
}

export function formatClock(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function formatMonthDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getMonth() + 1}月${date.getDate()}日 ${formatClock(iso)}`;
}

export function formatFullDate(date: Date): string {
  const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 · ${weekdays[date.getDay()]}`;
}

export function localDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftDateKey(days: number, base = new Date()): string {
  const date = new Date(base);
  date.setDate(date.getDate() + days);
  return localDateKey(date);
}

export function formatDueDate(dateKey: string): { label: string; tone: 'normal' | 'urgent' | 'overdue' | 'done' } {
  if (!dateKey) return { label: '未设截止日', tone: 'normal' };
  const todayKey = localDateKey();
  const today = new Date(`${todayKey}T00:00:00`);
  const due = new Date(`${dateKey}T00:00:00`);
  const diff = Math.round((due.getTime() - today.getTime()) / DAY);
  if (diff === 0) return { label: '今天', tone: 'urgent' };
  if (diff === 1) return { label: '明天', tone: 'normal' };
  if (diff === -1) return { label: '昨天', tone: 'overdue' };
  if (diff < -1) return { label: `已逾期 ${Math.abs(diff)} 天`, tone: 'overdue' };
  if (diff <= 7) return { label: `${diff} 天后`, tone: diff <= 2 ? 'urgent' : 'normal' };
  const d = new Date(`${dateKey}T00:00:00`);
  return { label: `${d.getMonth() + 1}月${d.getDate()}日`, tone: 'normal' };
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return '—';
  if (seconds < 60) return `${Number(seconds).toFixed(seconds < 10 ? 1 : 0)}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return `${minutes}m ${rest}s`;
}

export function markdownPreview(content: string, maxLength = 150): string {
  return truncate(
    content
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/[#>*_`|\-\n\r]+/g, ' ')
      .replace(/\s+/g, ' '),
    maxLength,
  );
}

export function downloadTextFile(filename: string, content: string, type = 'application/json'): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url.replace(/^https?:\/\//, '').split('/')[0] || url;
  }
}
