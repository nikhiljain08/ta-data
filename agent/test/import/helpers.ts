import ExcelJS from "exceljs";
export const LH = ["Name", "Group", "Opening Balance", "Dr/Cr", "GSTIN", "GST Type", "Address", "State"];
export const VH = ["Ref", "Date", "Type", "Number", "Ledger", "Debit", "Credit", "Narration"];
export async function book(ledgers: unknown[][], vouchers: unknown[][]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet("Ledgers").addRows([LH, ...ledgers]);
  wb.addWorksheet("Vouchers").addRows([VH, ...vouchers]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
export const sale = (ref = "V1", number = "S-1"): unknown[][] => [
  [ref, "01-12-2026", "Sales", number, "ABC Traders", 1180, ""],
  [ref, "", "", "", "Sales", "", 1000],
  [ref, "", "", "", "CGST", "", 90],
  [ref, "", "", "", "SGST", "", 90],
];
