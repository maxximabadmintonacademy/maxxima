// Display formatting for known import conventions, never for arbitrary notes.
import { getLang } from '../i18n.js';

const MONTHS = [
  ['Jan', 'Januari'], ['Feb', 'Februari'], ['Mac', 'Mac', 'Mar', 'March'],
  ['Apr', 'April'], ['Mei', 'Mei', 'May'], ['Jun', 'Jun', 'June'],
  ['Jul', 'Julai', 'Jul', 'July'], ['Ogo', 'Ogos', 'Aug', 'August'],
  ['Sep', 'September'], ['Okt', 'Oktober', 'Oct', 'October'],
  ['Nov', 'November'], ['Dis', 'Disember', 'Dec', 'December'],
];
const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function profilePackageName(name, lang = getLang()) {
  if (lang !== 'en' && lang !== 'zh') return name;
  const label = String(name ?? '');
  const match = label.match(/^(.+? · )(\d+) sesi(?: \((dibayar )?(?:(\d{1,2}) )?([a-z]+)( \d{4})?\))?$/i);
  if (!match) return name;
  const [, prefix, count, paid, day, month, year = ''] = match;
  const m = month ? MONTHS.findIndex(names => names.some(n => n.toLowerCase() === month.toLowerCase())) : -1;
  if (month && (m < 0 || (paid && !day) || (day && (+day < 1 || +day > 31)))) return name;
  const quantity = lang === 'en' ? `${count} session${count === '1' ? '' : 's'}` : `${count} 节课`;
  const date = month ? (lang === 'en' ? `${day ? day + ' ' : ''}${EN_MONTHS[m]}${year}` : `${year ? year.trim() + '年' : ''}${m + 1}月${day ? day + '日' : ''}`) : '';
  return prefix + quantity + (date ? (lang === 'en' ? ` (${paid ? 'paid ' : ''}${date})` : `（${paid ? '已付款：' : ''}${date}）`) : '');
}

export function profileInvoiceDescription(description, lang = getLang()) {
  if (lang !== 'en' && lang !== 'zh') return description;
  // This is the source's historical status, not the current invoice status.
  return String(description ?? '').replace(/\[Import\. Status asal: Dibayar\]$/i,
    lang === 'en' ? '[Imported. Original status: Paid]' : '［已导入。原始状态：已付款］');
}
