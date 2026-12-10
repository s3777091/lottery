import { load } from '@/lib/store';
import ExcelJS from 'exceljs';
import { requestUser } from '@/lib/auth';
import { audit } from '@/lib/db';

const esc = (v: string) => (/[",\n;]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

// ?what=people: the active list's players (Admin, Danh sách người chơi, behind Ctrl + Y), in the columns an upload
// reads (STT · Họ và Tên · English Name · Phòng Ban) plus where each one stands in the draw. Otherwise the winners.
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const format = params.get('format') || 'csv';
  if (format !== 'csv' && format !== 'xlsx') return new Response('Unsupported export format', { status: 400 });
  const people = params.get('what') === 'people';
  const s = await load();
  await audit(requestUser(request), 'export', { format, list: s.mode, what: people ? 'people' : 'winners' });
  const suffix = s.mode === 'test' ? '-thu' : '';
  const base = people ? 'danh-sach-nguoi-choi' : 'danh-sach-trung-giai';
  let rows: string[][];
  if (people) {
    const won = new Set(s.winners.map((w) => w.personId)), absent = new Set(s.excluded), hidden = new Set(s.hidden);
    rows = [['STT', 'Họ và Tên', 'English Name', 'Phòng Ban', 'Trạng thái']];
    s.people.forEach((p) => {
      const status = won.has(p.id) ? 'Đã trúng' : absent.has(p.id) ? 'Vắng mặt' : hidden.has(p.id) ? 'Ẩn khỏi vòng quay' : 'Trong vòng quay';
      rows.push([String(rows.length), p.name, p.englishName, p.department, status]);
    });
  } else {
    rows = [['STT', 'Họ và Tên', 'English Name', 'Phòng Ban', 'Phần thưởng', 'Thời gian']];
    s.winners.forEach((w) => {
      rows.push([String(rows.length), w.name, w.englishName, w.department, w.prizeDescription || '', new Date(w.time).toLocaleString('vi-VN')]);
    });
  }
  const csv = '﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n');
  if (format === 'xlsx') {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(people ? 'Danh sách người chơi' : 'Danh sách trúng giải');
    sheet.addRows(rows);
    sheet.columns = (people ? [8, 28, 28, 24, 22] : [8, 28, 28, 24, 40, 24]).map((width) => ({ width }));
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    sheet.autoFilter = people ? 'A1:E1' : 'A1:F1';
    const buffer = await workbook.xlsx.writeBuffer();
    return new Response(new Uint8Array(buffer), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${base}${suffix}.xlsx"`,
      },
    });
  }
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${base}${suffix}.csv"`,
    },
  });
}
