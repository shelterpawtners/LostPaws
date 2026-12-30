// A spreadsheet runs a cell that starts with one of these as a formula. Names
// come from businesses, so such text gets a leading apostrophe; plain numbers
// (including negative ones) stay numbers.
const formula = /^[=+\-@\t\r]/;
const number = /^-?\d+(\.\d+)?$/;

function cell(value: string | number) {
  const text = String(value);
  const safe = formula.test(text) && !number.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** Quoted CSV with a header line; every line ends with CRLF. */
export function toCsv(rows: (string | number)[][]) {
  return rows.map((row) => row.map(cell).join(",") + "\r\n").join("");
}

export function downloadCsv(name: string, csv: string) {
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
