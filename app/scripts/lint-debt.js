// Prints what is left in eslint-suppressions.json: the architecture violations that existed
// before the rules did. Rows are rules, columns are where the file lives.
//
//   yarn lint:debt              the table
//   yarn lint:debt <rule>       the files still carrying that rule, worst first
const path = require("path");
const suppressions = require("../eslint-suppressions.json");

const areaOf = file => {
  const parts = file.split("/");
  if (parts.includes("__tests__") || /\.(test|spec)\./.test(file)) return "tests";
  if (parts.length === 1) return "root";
  return parts[0] === "src" ? (parts.length === 2 ? "root" : parts[1]) : parts[0];
};

const table = {};
const areas = new Set();
const perFile = {};
for (const [file, rules] of Object.entries(suppressions)) {
  const area = areaOf(file);
  areas.add(area);
  for (const [rule, { count }] of Object.entries(rules)) {
    table[rule] ??= {};
    table[rule][area] = (table[rule][area] ?? 0) + count;
    (perFile[rule] ??= []).push([file, count]);
  }
}

const only = process.argv[2];
if (only) {
  const files = (perFile[only] ?? []).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (files.length === 0) {
    console.log(
      `No suppressed "${only}" violations. Rules with debt: ${Object.keys(table).join(", ")}`
    );
    process.exit(0);
  }
  for (const [file, count] of files) console.log(String(count).padStart(4), file);
  console.log(`\n${files.reduce((sum, [, count]) => sum + count, 0)} in ${files.length} files`);
  process.exit(0);
}

const columns = [...areas].sort();
const rows = Object.keys(table).sort((a, b) => total(table[b]) - total(table[a]));
function total(row) {
  return Object.values(row).reduce((sum, n) => sum + n, 0);
}

const width = Math.max(...rows.map(rule => rule.length), 5);
const cell = value => String(value || "·").padStart(13);
console.log("rule".padEnd(width) + columns.map(cell).join("") + cell("total"));
for (const rule of rows) {
  console.log(
    rule.padEnd(width) + columns.map(c => cell(table[rule][c])).join("") + cell(total(table[rule]))
  );
}
const sum = column => rows.reduce((n, rule) => n + (table[rule][column] ?? 0), 0);
console.log(
  "total".padEnd(width) +
    columns.map(c => cell(sum(c))).join("") +
    cell(rows.reduce((n, r) => n + total(table[r]), 0))
);
console.log(`\n${path.basename(__dirname)}/lint-debt.js <rule> lists the files for one rule.`);
