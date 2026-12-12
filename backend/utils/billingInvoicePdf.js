const PDFDocument = require("pdfkit");
const {
  DEFAULT_ISSUER,
  DEFAULT_BANK,
  DEFAULT_FOOTER_TERMS,
  DEFAULT_FOOTER_NOTE,
  DEFAULT_PREPARED_BY,
} = require("./billingInvoiceConstants");

const fontBold = "Helvetica-Bold";
const fontNormal = "Helvetica";

const PAGE_MARGIN = 20;
const PAGE_FOOTER_RESERVE = 16;
const TABLE_CELL_PAD_X = 2;
const ROW_PAD_Y = 3;
const MIN_BODY_ROW_HEIGHT = 12;

const FS = {
  title: 15,
  boxTitle: 10.5,
  boxBody: 9,
  boxSmall: 9,
  tableHeader: 9.75,
  tableBody: 9,
  stateRow: 9,
  summary: 9,
  footerBold: 9.5,
  footer: 9,
  page: 8.5,
};

/** PDF-optimized column weights (MODE/WEIGHT headers single-line; space from AMT). */
const PDF_WIDTH_WEIGHTS_WITHOUT_INV = [
  22, 90, 40, 104, 38, 28, 32, 32, 30, 40, 56,
];
const PDF_WIDTH_WEIGHTS_WITH_INV = [
  20, 82, 50, 36, 78, 36, 28, 30, 30, 28, 40, 50,
];

const formatDisplayDate = (isoDate) => {
  if (!isoDate) return "";
  const parts = String(isoDate).slice(0, 10).split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const {
  resolveInvoiceTableLayout,
  lineToTableRow,
  formatMoney,
} = require("./billingInvoiceTable");
const { resolveStateCode } = require("./indianStateCodes");

const destinationColumnIndex = (layout) =>
  layout.columns.findIndex((c) => c.label === "DES");

const resolvePdfTableLayout = (invoice, printWidth) => {
  const showInv = (invoice.lines || []).some((l) =>
    String(l.rowInvoiceNo ?? "").trim()
  );
  return resolveInvoiceTableLayout(invoice, {
    targetWidth: printWidth,
    widthTemplate: showInv ? PDF_WIDTH_WEIGHTS_WITH_INV : PDF_WIDTH_WEIGHTS_WITHOUT_INV,
  });
};

const measureTextBlockHeight = (doc, text, fontName, fontSize, width) => {
  if (!text) return 0;
  doc.font(fontName).fontSize(fontSize);
  return doc.heightOfString(String(text), { width }) + 3;
};

const computeHeaderLayout = (doc, invoice, margin, printWidth) => {
  const meta = invoice.invoiceMeta || {};
  const company = invoice.company || {};
  const issuer = DEFAULT_ISSUER;
  const billGstin = String(company.gstin || "").trim();
  const billName = company.companyName || "";
  const billCityLine = [company.city, company.state, company.zip_code]
    .filter(Boolean)
    .join(" ");
  const periodFrom = meta.billPeriodFrom || "";
  const periodTo = meta.billPeriodTo || "";
  const periodText =
    meta.billPeriod ||
    (periodFrom && periodTo ? `${periodFrom} To ${periodTo}` : periodFrom || periodTo || "");

  const titleBlockH = 20;
  const gap = 5;
  const boxW = (printWidth - gap) / 2;
  const pad = 5;
  const innerW = boxW - pad * 2;
  const stateRowH = 17;
  const invoiceMetaRowH = 18;
  const boxTop = margin + titleBlockH;

  doc.font(fontNormal).fontSize(FS.boxBody);
  const emailLine = `E-mail: ${issuer.email}`;
  const emailH = doc.heightOfString(emailLine, { width: innerW });

  const leftBodyH =
    pad +
    measureTextBlockHeight(doc, issuer.name, fontBold, FS.boxTitle, innerW) +
    measureTextBlockHeight(doc, issuer.addressLine1, fontNormal, FS.boxBody, innerW) +
    measureTextBlockHeight(doc, issuer.cityPin, fontNormal, FS.boxBody, innerW) +
    measureTextBlockHeight(doc, `TEL: ${issuer.phone}`, fontNormal, FS.boxBody, innerW) +
    emailH +
    2 +
    measureTextBlockHeight(doc, `GST No.: ${issuer.gstin}`, fontBold, FS.boxBody, innerW) +
    measureTextBlockHeight(doc, "HSN No. – 9968", fontNormal, FS.boxBody, innerW) +
    stateRowH +
    pad;

  let rightBodyH = pad;
  rightBodyH += measureTextBlockHeight(doc, `Bill To.: ${billName}`, fontBold, FS.boxBody, innerW);
  if (company.address) {
    rightBodyH += measureTextBlockHeight(doc, company.address, fontNormal, FS.boxBody, innerW);
  }
  if (billCityLine) {
    rightBodyH += measureTextBlockHeight(doc, billCityLine, fontNormal, FS.boxBody, innerW);
  }
  if (billGstin) {
    rightBodyH += measureTextBlockHeight(doc, `GST No.: ${billGstin}`, fontBold, FS.boxBody, innerW);
  }
  if (periodText) {
    rightBodyH += measureTextBlockHeight(
      doc,
      `Invoice Period: ${periodText}`,
      fontBold,
      FS.boxBody,
      innerW
    );
  }
  rightBodyH += invoiceMetaRowH + stateRowH + pad;

  const boxH = Math.max(leftBodyH, rightBodyH, 104);
  const headerEndY = boxTop + boxH + 4;

  return {
    meta,
    company,
    issuer,
    billGstin,
    billName,
    billCityLine,
    periodText,
    gap,
    boxW,
    pad,
    innerW,
    stateRowH,
    invoiceMetaRowH,
    boxTop,
    boxH,
    headerEndY,
    emailLine,
    emailH,
    titleBlockH,
  };
};

const measureTableHeaderHeight = (doc, columns) => {
  let maxLabelH = 0;
  columns.forEach((col) => {
    doc.font(fontBold).fontSize(FS.tableHeader);
    const innerW = col.width - TABLE_CELL_PAD_X * 2;
    maxLabelH = Math.max(
      maxLabelH,
      doc.heightOfString(String(col.label), { width: innerW, lineBreak: false })
    );
  });
  return Math.max(17, maxLabelH + 7);
};

const measureInvoiceRowHeight = (doc, rowValues, columns, desIndex) => {
  let maxTextH = MIN_BODY_ROW_HEIGHT - ROW_PAD_Y * 2;
  columns.forEach((col, colIndex) => {
    const innerW = col.width - TABLE_CELL_PAD_X * 2;
    const text = String(rowValues[colIndex] ?? "");
    doc.font(fontNormal).fontSize(FS.tableBody);
    const opts = { width: innerW, align: col.align };
    const h =
      colIndex === desIndex
        ? doc.heightOfString(text, opts)
        : doc.heightOfString(text, { ...opts, lineBreak: false });
    maxTextH = Math.max(maxTextH, h);
  });
  return maxTextH + ROW_PAD_Y * 2;
};

const drawTableHeader = (doc, x, y, columns, headerHeight) => {
  const tableWidth = columns.reduce((sum, col) => sum + col.width, 0);
  doc.rect(x, y, tableWidth, headerHeight).strokeColor("#000000").lineWidth(0.5).stroke();

  let colX = x;
  columns.forEach((col) => {
    const innerW = col.width - TABLE_CELL_PAD_X * 2;
    doc
      .font(fontBold)
      .fontSize(FS.tableHeader)
      .fillColor("#000000")
      .text(col.label, colX + TABLE_CELL_PAD_X, y + 4, {
        width: innerW,
        height: headerHeight - 6,
        align: col.align,
        lineBreak: false,
      });
    colX += col.width;
  });

  return y + headerHeight;
};

const drawTableRow = (doc, x, y, rowValues, columns, desIndex, rowH) => {
  let colX = x;
  columns.forEach((col, colIndex) => {
    const innerW = col.width - TABLE_CELL_PAD_X * 2;
    const text = String(rowValues[colIndex] ?? "");
    const allowWrap = colIndex === desIndex;
    doc.font(fontNormal).fontSize(FS.tableBody).fillColor("#000000");
    doc.text(text, colX + TABLE_CELL_PAD_X, y + ROW_PAD_Y, {
      width: innerW,
      height: rowH - ROW_PAD_Y * 2,
      align: col.align,
      lineBreak: allowWrap,
      ellipsis: false,
    });
    colX += col.width;
  });
};

const strokeTableOutline = (doc, x, topY, bottomY, tableWidth) => {
  if (bottomY <= topY) return;
  doc
    .rect(x, topY, tableWidth, bottomY - topY)
    .strokeColor("#000000")
    .lineWidth(0.5)
    .stroke();
};

const drawPageFooter = (doc, margin, printWidth, pageNo, pageCount) => {
  const y = doc.page.height - PAGE_MARGIN - PAGE_FOOTER_RESERVE + 2;
  doc.font(fontNormal).fontSize(FS.page).fillColor("#000000");
  doc.text(`Page ${pageNo} of ${pageCount}`, margin, y, {
    width: printWidth,
    align: "left",
    lineBreak: false,
  });
};

const drawStateFooterRow = (doc, boxX, footerRowY, boxW, pad, state, stateCode) => {
  const innerW = boxW - pad * 2;
  const textX = boxX + pad;
  doc
    .moveTo(boxX, footerRowY)
    .lineTo(boxX + boxW, footerRowY)
    .strokeColor("#000000")
    .lineWidth(0.75)
    .stroke();
  doc.font(fontBold).fontSize(FS.stateRow).fillColor("#000000");
  doc.text(`STATE: ${state}`, textX, footerRowY + 4, { width: innerW / 2, align: "left" });
  doc.text(`STATE Code: ${stateCode}`, textX, footerRowY + 4, { width: innerW, align: "right" });
};

const drawHeader = (doc, invoice, margin, printWidth) => {
  const layout = computeHeaderLayout(doc, invoice, margin, printWidth);
  const {
    meta,
    company,
    issuer,
    billGstin,
    billName,
    billCityLine,
    periodText,
    gap,
    boxW,
    pad,
    innerW,
    stateRowH,
    invoiceMetaRowH,
    boxTop,
    boxH,
    headerEndY,
    emailLine,
    emailH,
    titleBlockH,
  } = layout;

  doc.font(fontBold).fontSize(FS.title).fillColor("#000000").text("-TAX INVOICE", margin, margin, {
    width: printWidth,
    align: "center",
    lineBreak: false,
  });

  const leftX = margin + pad;
  const rightBoxX = margin + boxW + gap;
  const rightX = rightBoxX + pad;

  doc.rect(margin, boxTop, boxW, boxH).strokeColor("#000000").lineWidth(0.75).stroke();
  doc.rect(rightBoxX, boxTop, boxW, boxH).strokeColor("#000000").lineWidth(0.75).stroke();

  let ly = boxTop + pad;
  doc.font(fontBold).fontSize(FS.boxTitle).text(issuer.name, leftX, ly, { width: innerW });
  ly += 10;
  doc.font(fontNormal).fontSize(FS.boxBody);
  doc.text(issuer.addressLine1, leftX, ly, { width: innerW });
  ly += 9;
  doc.text(issuer.cityPin, leftX, ly, { width: innerW });
  ly += 9;
  doc.text(`TEL: ${issuer.phone}`, leftX, ly, { width: innerW });
  ly += 9;
  doc.text(emailLine, leftX, ly, { width: innerW });
  ly += emailH + 2;
  doc.font(fontBold).text(`GST No.: ${issuer.gstin}`, leftX, ly, { width: innerW });
  ly += 10;
  doc.font(fontNormal).fontSize(FS.boxBody).text("HSN No. – 9968", leftX, ly, { width: innerW });
  drawStateFooterRow(
    doc,
    margin,
    boxTop + boxH - stateRowH,
    boxW,
    pad,
    issuer.state,
    issuer.stateCode
  );

  const drawMeasuredLine = (text, fontName, fontSize) => {
    doc.font(fontName).fontSize(fontSize).text(String(text), rightX, ry, { width: innerW });
    ry += doc.heightOfString(String(text), { width: innerW }) + 3;
  };

  let ry = boxTop + pad;
  drawMeasuredLine(`Bill To.: ${billName}`, fontBold, FS.boxBody);
  doc.font(fontNormal).fontSize(FS.boxBody);
  if (company.address) drawMeasuredLine(company.address, fontNormal, FS.boxBody);
  if (billCityLine) drawMeasuredLine(billCityLine, fontNormal, FS.boxBody);
  if (billGstin) {
    drawMeasuredLine(`GST No.: ${billGstin}`, fontBold, FS.boxBody);
    doc.font(fontNormal).fontSize(FS.boxBody);
  }
  if (periodText) {
    drawMeasuredLine(`Invoice Period: ${periodText}`, fontBold, FS.boxBody);
    doc.font(fontNormal).fontSize(FS.boxBody);
  }

  const billStateCode = resolveStateCode(company.state) || company.stateCode || "";
  const midDividerY = boxTop + boxH - stateRowH - invoiceMetaRowH;
  doc.moveTo(rightBoxX, midDividerY).lineTo(rightBoxX + boxW, midDividerY).stroke();

  doc
    .font(fontBold)
    .fontSize(FS.boxSmall)
    .text(`Invoice No.: ${meta.invoiceNumber || ""}`, rightX, midDividerY + 5, {
      width: innerW / 2,
      align: "left",
      lineBreak: false,
    });
  doc.text(`Invoice Date: ${formatDisplayDate(meta.invoiceDate)}`, rightX, midDividerY + 5, {
    width: innerW,
    align: "right",
    lineBreak: false,
  });

  drawStateFooterRow(
    doc,
    rightBoxX,
    boxTop + boxH - stateRowH,
    boxW,
    pad,
    company.state ? String(company.state).toUpperCase() : "",
    billStateCode
  );

  return headerEndY;
};

const measureFooterBlockHeight = (doc, printWidth) => {
  const pad = 7;
  const note = DEFAULT_FOOTER_NOTE;
  const textW = printWidth - pad * 2 - 210;
  doc.font(fontNormal).fontSize(FS.footer);
  let h = pad + 66;
  h += 11;
  h += DEFAULT_FOOTER_TERMS.length * 11;
  h += doc.heightOfString(note, { width: textW }) + 12;
  h += 12;
  h += pad;
  return h;
};

const drawFooterBorderBlock = (doc, margin, printWidth, blockTop) => {
  const bank = DEFAULT_BANK;
  const issuer = DEFAULT_ISSUER;
  const note = DEFAULT_FOOTER_NOTE;
  const pad = 7;
  const blockH = measureFooterBlockHeight(doc, printWidth);
  const innerW = printWidth - pad * 2;
  const signBoxW = 210;
  const signBoxH = 62;
  const textX = margin + pad;
  const signX = margin + printWidth - pad - signBoxW;

  doc.rect(margin, blockTop, printWidth, blockH).strokeColor("#000000").lineWidth(0.75).stroke();

  let y = blockTop + pad;
  doc.font(fontBold).fontSize(FS.footerBold).fillColor("#000000");
  doc.text(`Bank Details: ${bank.bankName}`, textX, y, {
    width: innerW - signBoxW - 10,
    lineBreak: false,
  });
  y += 11;
  doc.font(fontNormal).fontSize(FS.footer);
  doc.text("A/C Name : ", textX, y, { continued: true });
  doc.font(fontBold).text(bank.accountName);
  y += 10;
  doc.font(fontNormal).text("A/C No : ", textX, y, { continued: true });
  doc.font(fontBold).text(bank.accountNo);
  y += 10;
  doc.font(fontNormal).text("IFSC : ", textX, y, { continued: true });
  doc.font(fontBold).text(bank.ifsc);

  const signY = blockTop + pad;
  doc.rect(signX, signY, signBoxW, signBoxH).stroke();
  doc.font(fontBold).fontSize(FS.footerBold).text(`For M/S ${issuer.name}`, signX + 5, signY + 7, {
    width: signBoxW - 10,
  });
  doc.font(fontNormal).fontSize(FS.footer).text("(Auth. Signatory)", signX, signY + signBoxH - 18, {
    width: signBoxW,
    align: "center",
  });

  y = blockTop + pad + signBoxH + 8;
  doc.font(fontNormal).fontSize(FS.footer).text("E.&O. E", textX, y);
  y += 10;

  DEFAULT_FOOTER_TERMS.forEach((term, index) => {
    if (index === 0) {
      doc
        .font(fontNormal)
        .text(`${index + 1}. Please pay by Cheque/ Draft in favour of `, textX, y, {
          continued: true,
        });
      doc.font(fontBold).text(issuer.name);
      y += 10;
      return;
    }
    doc.font(fontNormal).text(`${index + 1}. ${term}`, textX, y, { width: innerW });
    y += 10;
  });

  y += 3;
  doc.font(fontBold).fontSize(FS.footer).text("Note: -", textX, y, { continued: true });
  doc.font(fontNormal).text(` ${note}`, { width: innerW - 40 });
  y = doc.y + 8;

  doc.font(fontBold).fontSize(FS.footer).text("PREPARED BY: - ", textX, y, { continued: true });
  doc.font(fontNormal).text(DEFAULT_PREPARED_BY);

  return blockTop + blockH;
};

const measureSummaryFooterHeight = (doc, invoice, printWidth) => {
  const totals = invoice.totals || {};
  const meta = invoice.invoiceMeta || {};
  doc.font(fontNormal).fontSize(FS.summary);
  let h = 6 + 12;
  const summaryRows = 2 + (totals.cgstPercent ? 1 : 0) + (totals.sgstPercent ? 1 : 0);
  h += summaryRows * 12;
  h += 8 + 12 + 12;
  const words = totals.amountInWords || meta.amountInWords || "";
  h += doc.heightOfString(words || " ", { width: printWidth - 220, lineBreak: false }) + 10;
  h += measureFooterBlockHeight(doc, printWidth);
  return h;
};

const drawSummaryFooter = (doc, invoice, margin, printWidth, startY) => {
  const totals = invoice.totals || {};
  const meta = invoice.invoiceMeta || {};

  let y = startY + 5;

  doc.font(fontBold).fontSize(FS.summary).fillColor("#000000");
  doc.text(`Count: ${totals.lineCount || invoice.lines?.length || 0}`, margin, y, {
    lineBreak: false,
  });
  y += 12;

  const summaryX = margin + printWidth - 215;
  const labelW = 115;
  const valueW = 88;

  const summaryRows = [
    ["Amount:", formatMoney(totals.linesSubtotal ?? totals.subtotalBeforeFuel ?? 0)],
    [
      `Fuel Surcharge@ ${Number(totals.fuelSurchargePercent || 0)} %`,
      formatMoney(totals.fuelSurcharge),
    ],
    ...(totals.cgstPercent
      ? [[`CGST@ ${Number(totals.cgstPercent)} %`, formatMoney(totals.cgstAmount)]]
      : []),
    ...(totals.sgstPercent
      ? [[`SGST@ ${Number(totals.sgstPercent)} %`, formatMoney(totals.sgstAmount)]]
      : []),
  ];

  summaryRows.forEach(([label, value]) => {
    doc.font(fontNormal).fontSize(FS.summary).text(label, summaryX, y, {
      width: labelW,
      align: "right",
      lineBreak: false,
    });
    doc.text(value, summaryX + labelW + 4, y, { width: valueW, align: "right", lineBreak: false });
    y += 12;
  });

  y += 7;
  const words = totals.amountInWords || meta.amountInWords || "";
  const billAmount = formatMoney(Math.round(Number(totals.billAmount || 0)));
  const lineY = y;

  doc.moveTo(margin, lineY).lineTo(margin + printWidth, lineY).strokeColor("#000000").lineWidth(0.5).stroke();

  const textY = lineY + 5;
  doc.font(fontBold).fontSize(FS.summary).text("Amount in Words:", margin, textY, { lineBreak: false });
  doc
    .font(fontNormal)
    .fontSize(FS.summary)
    .text(words, margin + 86, textY, { width: printWidth - 215, lineBreak: false });
  doc.font(fontBold).text("Bill Amount:", margin + printWidth - 112, textY, {
    width: 54,
    align: "left",
    lineBreak: false,
  });
  doc.font(fontNormal).text(billAmount, margin + printWidth - 56, textY, {
    width: 52,
    align: "right",
    lineBreak: false,
  });

  const lineY2 = textY + 12;
  doc.moveTo(margin, lineY2).lineTo(margin + printWidth, lineY2).strokeColor("#000000").lineWidth(0.5).stroke();
  y = lineY2 + 8;

  const footerBlockH = measureFooterBlockHeight(doc, printWidth);
  const pageBottom = doc.page.height - PAGE_MARGIN - PAGE_FOOTER_RESERVE;
  if (y + footerBlockH > pageBottom) {
    doc.addPage();
    y = PAGE_MARGIN + 4;
  }

  return drawFooterBorderBlock(doc, margin, printWidth, y);
};

const bottomContentLimit = (doc) =>
  doc.page.height - PAGE_MARGIN - PAGE_FOOTER_RESERVE;

const renderInvoiceBody = (doc, invoice, margin, printWidth, tableLayout) => {
  const lines = invoice.lines || [];
  const columns = tableLayout.columns;
  const tableWidth = tableLayout.tableWidth;
  const desIndex = destinationColumnIndex(tableLayout);
  const tableHeaderH = measureTableHeaderHeight(doc, columns);
  const closingH = measureSummaryFooterHeight(doc, invoice, printWidth);

  let tableTop = null;
  let y = PAGE_MARGIN;
  let lineIndex = 0;

  const finishTableSegment = () => {
    if (tableTop != null) {
      strokeTableOutline(doc, margin, tableTop, y, tableWidth);
      tableTop = null;
    }
  };

  const startContinuationTable = () => {
    doc.addPage();
    tableTop = PAGE_MARGIN + 2;
    y = drawTableHeader(doc, margin, tableTop, columns, tableHeaderH);
  };

  if (!lines.length) {
    const headerEnd = drawHeader(doc, invoice, margin, printWidth);
    drawSummaryFooter(doc, invoice, margin, printWidth, headerEnd);
    return;
  }

  const headerEnd = drawHeader(doc, invoice, margin, printWidth);
  tableTop = headerEnd;
  y = drawTableHeader(doc, margin, tableTop, columns, tableHeaderH);

  while (lineIndex < lines.length) {
    const rowValues = lineToTableRow(lines[lineIndex], lineIndex, tableLayout);
    const rowH = measureInvoiceRowHeight(doc, rowValues, columns, desIndex);
    const isLastRow = lineIndex === lines.length - 1;
    const spaceNeeded = isLastRow ? rowH + closingH : rowH;

    if (y + spaceNeeded > bottomContentLimit(doc)) {
      finishTableSegment();
      startContinuationTable();
      continue;
    }

    drawTableRow(doc, margin, y, rowValues, columns, desIndex, rowH);
    y += rowH;
    lineIndex += 1;
  }

  finishTableSegment();

  if (y + closingH > bottomContentLimit(doc)) {
    doc.addPage();
    y = PAGE_MARGIN + 4;
  }

  drawSummaryFooter(doc, invoice, margin, printWidth, y);
};

const countPdfPages = (buffer) => {
  const text = buffer.toString("latin1");
  const matches = text.match(/\/Type\s*\/Page\b/g);
  return matches ? matches.length : 0;
};

const buildPdfBuffer = (invoice) =>
  new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: "A4",
        margin: PAGE_MARGIN,
        autoFirstPage: true,
        bufferPages: true,
      });
      const chunks = [];
      doc.on("data", (chunk) => chunks.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);

      const margin = PAGE_MARGIN;
      const printWidth = doc.page.width - margin * 2;
      const tableLayout = resolvePdfTableLayout(invoice, printWidth);

      renderInvoiceBody(doc, invoice, margin, printWidth, tableLayout);

      const pageRange = doc.bufferedPageRange();
      const pageCount = pageRange.count;
      for (let i = 0; i < pageCount; i += 1) {
        doc.switchToPage(pageRange.start + i);
        drawPageFooter(doc, margin, printWidth, i + 1, pageCount);
      }

      doc.end();
    } catch (error) {
      reject(error);
    }
  });

module.exports = {
  buildPdfBuffer,
  measureInvoiceRowHeight,
  measureTableHeaderHeight,
  resolvePdfTableLayout,
  countPdfPages,
  destinationColumnIndex,
};