const PDFDocument = require('pdfkit');
const ExcelJS = require('exceljs');

function formatETB(val) {
  return `${Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`;
}

/**
 * Streams a formatted PDF report directly to the Express response.
 */
function streamReportPDF(res, { systemName, title, periodLabel, summaryRows = [], tableTitle, columns = [], rows = [] }) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${title.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf"`);

  const doc = new PDFDocument({ margin: 40, size: 'A4' });
  doc.pipe(res);

  // Blue header bar
  doc.rect(0, 0, doc.page.width, 72).fill('#0F4C81');
  doc.fillColor('#FFFFFF').fontSize(18).font('Helvetica-Bold').text(systemName || 'Kayo Business System', 40, 20);
  doc.fontSize(11).font('Helvetica').text(`${title}  |  ${periodLabel || ''}`, 40, 44);

  doc.moveDown(2.5);
  doc.fillColor('#111827');

  // Generated timestamp
  doc.fontSize(8).fillColor('#6B7280').text(`Generated: ${new Date().toISOString()} (UTC)  |  Currency: ETB`, 40, 84);
  let y = 104;

  // Summary KPI grid
  if (summaryRows.length > 0) {
    doc.fontSize(12).fillColor('#0F4C81').font('Helvetica-Bold').text('Financial Summary', 40, y);
    y += 18;
    doc.strokeColor('#E5E7EB').lineWidth(0.5).moveTo(40, y).lineTo(555, y).stroke();
    y += 8;

    summaryRows.forEach((item, idx) => {
      const colX = idx % 2 === 0 ? 40 : 305;
      if (idx % 2 === 0 && idx > 0) y += 22;
      doc.font('Helvetica').fontSize(9.5).fillColor('#374151').text(`${item.label}:`, colX, y, { width: 140 });
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#111827').text(
        item.isCurrency ? formatETB(item.value) : String(item.value),
        colX + 140,
        y,
        { width: 115, align: 'right' }
      );
    });
    y += 32;
  }

  // Detail Table
  if (columns.length > 0 && rows.length > 0) {
    if (y > 680) {
      doc.addPage();
      y = 40;
    }
    doc.fontSize(12).fillColor('#0F4C81').font('Helvetica-Bold').text(tableTitle || 'Details', 40, y);
    y += 20;

    const totalWidth = 515;
    const colWidth = totalWidth / columns.length;

    // Header row
    doc.rect(40, y, totalWidth, 20).fill('#1E3A8A');
    columns.forEach((col, i) => {
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8).text(
        col.label,
        44 + i * colWidth,
        y + 6,
        { width: colWidth - 8, ellipsis: true }
      );
    });
    y += 22;

    // Data rows
    rows.forEach((row, rIdx) => {
      if (y > 760) {
        doc.addPage();
        y = 40;
      }
      if (rIdx % 2 === 1) {
        doc.rect(40, y - 2, totalWidth, 18).fill('#F3F4F6');
      }
      columns.forEach((col, i) => {
        const raw = row[col.key];
        const text = col.isCurrency ? formatETB(raw) : String(raw ?? '');
        doc.fillColor('#111827').font('Helvetica').fontSize(7.5).text(
          text,
          44 + i * colWidth,
          y + 2,
          { width: colWidth - 8, ellipsis: true }
        );
      });
      y += 18;
    });
  }

  doc.end();
}

/**
 * Streams a formatted Excel (.xlsx) workbook directly to the Express response.
 */
async function streamReportExcel(res, { systemName, title, periodLabel, summaryRows = [], tableTitle, columns = [], rows = [] }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = systemName || 'Kayo Business System';
  wb.created = new Date();

  const summarySheet = wb.addWorksheet('Summary');
  summarySheet.mergeCells('A1:C1');
  summarySheet.getCell('A1').value = `${systemName || 'Kayo Business System'} — ${title}`;
  summarySheet.getCell('A1').font = { size: 15, bold: true, color: { argb: 'FFFFFFFF' } };
  summarySheet.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F4C81' } };
  summarySheet.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left' };
  summarySheet.getRow(1).height = 28;

  summarySheet.addRow(['Period', periodLabel || '', 'Currency: ETB']);
  summarySheet.addRow(['Generated (UTC)', new Date().toISOString(), '']);
  summarySheet.addRow([]);
  summarySheet.addRow(['Metric', 'Value', 'Unit']);
  summarySheet.getRow(5).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  summarySheet.getRow(5).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };

  summaryRows.forEach((item) => {
    summarySheet.addRow([item.label, Number(item.value) || item.value, item.isCurrency ? 'ETB' : '']);
  });
  summarySheet.columns = [{ width: 34 }, { width: 22 }, { width: 14 }];

  if (columns.length > 0) {
    const detailSheet = wb.addWorksheet((tableTitle || 'Details').slice(0, 30));
    detailSheet.columns = columns.map((c) => ({
      header: c.label,
      key: c.key,
      width: c.width || 18,
    }));
    const headerRow = detailSheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F4C81' } };

    rows.forEach((r) => detailSheet.addRow(r));
  }

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${title.replace(/[^a-zA-Z0-9_-]/g, '_')}.xlsx"`);
  await wb.xlsx.write(res);
  res.end();
}

module.exports = {
  streamReportPDF,
  streamReportExcel,
};
