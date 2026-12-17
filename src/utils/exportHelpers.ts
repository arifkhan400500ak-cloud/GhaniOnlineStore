import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export function escapeHtml(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, (m) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;',
    };
    return map[m] || m;
  });
}

export function exportToExcel(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: (string | number)[][]
): void {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportToPdf(
  filename: string,
  title: string,
  headers: string[],
  rows: (string | number)[][],
  summaryPairs?: { label: string; value: string }[],
  storeName = 'Ghani Online Store'
): void {
  const doc = new jsPDF({ orientation: headers.length > 6 ? 'landscape' : 'portrait' });
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(storeName, 14, 16);
  doc.setFontSize(12);
  doc.setTextColor(51, 65, 85);
  doc.text(title, 14, 23);
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated: ${new Date().toLocaleString('en-PK')}`, 14, 29);

  let startY = 34;
  if (summaryPairs && summaryPairs.length > 0) {
    const text = summaryPairs.map((s) => `${s.label}: ${s.value}`).join('   |   ');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    const wrapped = doc.splitTextToSize(text, doc.internal.pageSize.getWidth() - 28);
    doc.text(wrapped, 14, startY);
    startY += wrapped.length * 5 + 4;
  }

  autoTable(doc, {
    startY,
    head: [headers],
    body: rows,
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export function buildPrintableReportHtml(
  title: string,
  bodyHtml: string,
  storeName = 'Ghani Online Store'
): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const logoUrl = `${origin}/store-logo.jpg`;
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(storeName)} - ${escapeHtml(title)}</title>
<style>
  body { font-family: Arial, sans-serif; padding: 24px; color: #111; margin: 0; background: #fff; }
  h2 { margin: 4px 0 12px; }
  h3 { margin: 4px 0 12px; }
  table { width: 100%; border-collapse: collapse; margin-top: 16px; }
  th, td { border: 1px solid #ddd; padding: 7px 8px; text-align: left; font-size: 13px; vertical-align: top; }
  th { background: #f3f4f6; }
  .summary, .s { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; margin-top: 10px; }
  .box, .b { border: 1px solid #ddd; padding: 10px; border-radius: 6px; }
  .box b, .b strong { display: block; font-size: 17px; margin-top: 4px; }
  .credit { color: #15803d; font-weight: 700; }
  .debit { color: #b91c1c; font-weight: 700; }
  .footer { border-top: 1px dashed #111; margin-top: 14px; padding-top: 8px; text-align: center; font-size: 11px; line-height: 1.5; }
  @media print {
    body { padding: 8px; }
  }
</style>
</head>
<body>
  <img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(storeName)}" style="height:80px;display:block;margin-bottom:6px;-webkit-print-color-adjust:exact;print-color-adjust:exact">
  ${bodyHtml}
  <div class="footer">
    <b>${escapeHtml(storeName)}</b><br>
    Shop No. 39/40, MZ Mobile Market, Metroville SITE, Karachi<br>
    03432012981<br>
    Thank you for your business!
  </div>
</body>
</html>`;
}
