const XLSX = require("xlsx");
const { resolveInvoiceTableLayout, lineToTableRow, formatMoney } = require("./billingInvoiceTable");
const {
  DEFAULT_ISSUER,
  DEFAULT_BANK,
  DEFAULT_FOOTER_TERMS,
  DEFAULT_FOOTER_NOTE,
  DEFAULT_PREPARED_BY,
} = require("./billingInvoiceConstants");
const { resolveStateCode } = require("./indianStateCodes");

const formatDisplayDate = (isoDate) => {
  if (!isoDate) return "";
  const parts = String(isoDate).slice(0, 10).split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const formatBillAmount = (value) => formatMoney(Math.round(Number(value || 0)));

const emptyRow = (colCount) => Array(colCount).fill("");

const dualRow = (left, right, colCount, rightCol) => {
  const row = emptyRow(colCount);
  row[0] = left;
  row[rightCol] = right;
  return row;
};

const buildExcelBuffer = (invoice) => {
  const meta = invoice.invoiceMeta || {};
  const company = {
    ...(invoice.company || {}),
    stateCode: resolveStateCode(invoice.company?.state) || invoice.company?.stateCode || "",
  };
  const issuer = DEFAULT_ISSUER;
  const bank = DEFAULT_BANK;
  const totals = invoice.totals || {};
  const note = DEFAULT_FOOTER_NOTE;
  const billGstin = String(company.gstin || "").trim();

  const tableLayout = resolveInvoiceTableLayout(invoice);
  const COL_COUNT = tableLayout.headers.length;
  const RIGHT_COL = Math.ceil(COL_COUNT / 2);

  const periodFrom = meta.billPeriodFrom || "";
  const periodTo = meta.billPeriodTo || "";
  const periodText =
    meta.billPeriod ||
    (periodFrom && periodTo ? `${periodFrom} To ${periodTo}` : periodFrom || periodTo || "");

  const billCityLine = [company.city, company.state, company.zip_code].filter(Boolean).join(" ");

  const rows = [];
  rows.push(["TAX INVOICE", ...emptyRow(COL_COUNT).slice(1)]);
  rows.push(emptyRow(COL_COUNT));
  rows.push(dualRow(issuer.name, `Bill To.: ${company.companyName || ""}`, COL_COUNT, RIGHT_COL));
  rows.push(dualRow(issuer.addressLine1, company.address || "", COL_COUNT, RIGHT_COL));
  rows.push(dualRow(issuer.cityPin, billCityLine, COL_COUNT, RIGHT_COL));
  if (billGstin) {
    rows.push(dualRow(`TEL: ${issuer.phone}`, `GST No.: ${billGstin}`, COL_COUNT, RIGHT_COL));
  } else {
    rows.push(
      dualRow(
        `TEL: ${issuer.phone}`,
        periodText ? `Invoice Period: ${periodText}` : "",
        COL_COUNT,
        RIGHT_COL
      )
    );
  }
  rows.push(
    dualRow(
      `E-mail: ${issuer.email}`,
      billGstin && periodText
        ? `Invoice Period: ${periodText}`
        : `Invoice No.: ${meta.invoiceNumber || ""}`,
      COL_COUNT,
      RIGHT_COL
    )
  );
  rows.push(
    dualRow(
      `GST No.: ${issuer.gstin}`,
      billGstin
        ? `Invoice No.: ${meta.invoiceNumber || ""}`
        : `Invoice Date: ${formatDisplayDate(meta.invoiceDate)}`,
      COL_COUNT,
      RIGHT_COL
    )
  );
  if (billGstin) {
    rows.push(
      dualRow(
        "",
        `Invoice Date: ${formatDisplayDate(meta.invoiceDate)}`,
        COL_COUNT,
        RIGHT_COL
      )
    );
  } else if (periodText) {
    rows.push(
      dualRow(
        "",
        `Invoice Date: ${formatDisplayDate(meta.invoiceDate)}`,
        COL_COUNT,
        RIGHT_COL
      )
    );
  }
  const stateRow = emptyRow(COL_COUNT);
  stateRow[0] = `STATE: ${issuer.state}`;
  stateRow[1] = `STATE Code: ${issuer.stateCode}`;
  stateRow[RIGHT_COL] = `STATE: ${company.state || ""}`;
  stateRow[RIGHT_COL + 1] = `STATE Code: ${company.stateCode || ""}`;
  rows.push(stateRow);
  rows.push(emptyRow(COL_COUNT));

  rows.push([...tableLayout.headers]);
  (invoice.lines || []).forEach((line, index) => {
    rows.push(lineToTableRow(line, index, tableLayout));
  });
  rows.push(emptyRow(COL_COUNT));

  rows.push([`Count: ${totals.lineCount || invoice.lines?.length || 0}`, ...emptyRow(COL_COUNT).slice(1)]);

  const summaryLabelCol = COL_COUNT - 3;
  const summaryValueCol = COL_COUNT - 1;
  const summaryRow = (label, value) => {
    const row = emptyRow(COL_COUNT);
    row[summaryLabelCol] = label;
    row[summaryValueCol] = value;
    return row;
  };

  rows.push(
    summaryRow(
      "Amount:",
      formatMoney(totals.linesSubtotal ?? totals.subtotalBeforeFuel ?? 0)
    )
  );
  rows.push(
    summaryRow(
      `Fuel Surcharge@ ${Number(totals.fuelSurchargePercent || 0)} %`,
      formatMoney(totals.fuelSurcharge)
    )
  );
  if (totals.cgstPercent) {
    rows.push(
      summaryRow(`CGST@ ${Number(totals.cgstPercent)} %`, formatMoney(totals.cgstAmount))
    );
  }
  if (totals.sgstPercent) {
    rows.push(
      summaryRow(`SGST@ ${Number(totals.sgstPercent)} %`, formatMoney(totals.sgstAmount))
    );
  }

  const wordsRow = emptyRow(COL_COUNT);
  wordsRow[0] = `Amount in Words: ${totals.amountInWords || ""}`;
  wordsRow[summaryLabelCol] = "Bill Amount:";
  wordsRow[summaryValueCol] = formatBillAmount(totals.billAmount);
  rows.push(wordsRow);
  rows.push(emptyRow(COL_COUNT));

  rows.push([`Bank Details: ${bank.bankName || ""}`, ...emptyRow(COL_COUNT).slice(1)]);
  if (bank.accountName) rows.push([`A/C Name : ${bank.accountName}`, ...emptyRow(COL_COUNT).slice(1)]);
  if (bank.accountNo) rows.push([`A/C No : ${bank.accountNo}`, ...emptyRow(COL_COUNT).slice(1)]);
  if (bank.ifsc) rows.push([`IFSC : ${bank.ifsc}`, ...emptyRow(COL_COUNT).slice(1)]);
  rows.push(emptyRow(COL_COUNT));
  rows.push(dualRow("E.&O. E", `For M/S ${issuer.name}`, COL_COUNT, RIGHT_COL));
  DEFAULT_FOOTER_TERMS.forEach((term, index) => {
    rows.push([`${index + 1}. ${term}`, ...emptyRow(COL_COUNT).slice(1)]);
  });
  rows.push(emptyRow(COL_COUNT));
  rows.push([`Note: - ${note}`, ...emptyRow(COL_COUNT).slice(1)]);
  rows.push(dualRow(`PREPARED BY: - ${DEFAULT_PREPARED_BY}`, "(Auth. Signatory)", COL_COUNT, RIGHT_COL));

  const worksheet = XLSX.utils.aoa_to_sheet(rows);
  const colWidths = tableLayout.columns.map((col) => ({
    wch: Math.max(6, Math.round(col.width / 6)),
  }));
  worksheet["!cols"] = colWidths;
  worksheet["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: COL_COUNT - 1 } }];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Invoice");
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
};

module.exports = { buildExcelBuffer };