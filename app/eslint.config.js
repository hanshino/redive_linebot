const js = require("@eslint/js");
const globals = require("globals");
const prettier = require("eslint-config-prettier");
const prettierPlugin = require("eslint-plugin-prettier");

// 女神石 is money, not a 物品: every read or change of a 餘額 goes through the 帳本
// (src/service/StoneLedger.js). See docs/adr/0001-currency-ledger-separate-from-items.md.
// Leaving the currency rows OUT of an item query (whereNot / "<>") stays allowed.
const LEDGER_ONLY = "女神石 rows belong to the 帳本: use src/service/StoneLedger.js instead.";
const stoneLedgerOnly = [
  "error",
  { selector: "Property[key.name='itemId'][value.value=999]", message: LEDGER_ONLY },
  { selector: "Property[key.name='itemId'][value.name=/STONE_ITEM_ID/]", message: LEDGER_ONLY },
  {
    selector:
      "CallExpression[callee.property.name=/^(where|andWhere|orWhere)$/][arguments.length=2][arguments.0.value=/itemId$/][arguments.1.value=999]",
    message: LEDGER_ONLY,
  },
  {
    selector:
      "CallExpression[callee.property.name=/^(where|andWhere|orWhere)$/][arguments.length=2][arguments.0.value=/itemId$/][arguments.1.name=/STONE_ITEM_ID/]",
    message: LEDGER_ONLY,
  },
  {
    selector: "Property[key.value=/itemId$/][value.value=999]",
    message: LEDGER_ONLY,
  },
  {
    selector: "Property[key.value=/itemId$/][value.name=/STONE_ITEM_ID/]",
    message: LEDGER_ONLY,
  },
  {
    selector:
      "CallExpression[callee.property.name=/^(where|andWhere|orWhere)$/][arguments.length=3][arguments.0.value=/itemId$/][arguments.1.value=/^(=|>=|<=|in)$/i]",
    message: LEDGER_ONLY,
  },
  {
    selector:
      "CallExpression[callee.property.name=/^(whereIn|orWhereIn)$/][arguments.0.value=/itemId$/] > ArrayExpression > :matches(Literal[value=999], Identifier[name=/STONE_ITEM_ID/])",
    message: LEDGER_ONLY,
  },
  {
    selector: "VariableDeclarator[init.value=999]",
    message: "Import src/service/stoneItemId.js instead of repeating the 女神石 item id.",
  },
  {
    selector: "CallExpression[arguments.0.value=/itemId$/] > Literal[value=999]",
    message: "Import src/service/stoneItemId.js instead of repeating the 女神石 item id.",
  },
];

module.exports = [
  js.configs.recommended,
  prettier,
  {
    plugins: {
      prettier: prettierPlugin,
    },
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "commonjs",
      globals: {
        ...globals.node,
      },
    },
    rules: {
      "prettier/prettier": [
        "error",
        {
          trailingComma: "es5",
          singleQuote: false,
        },
      ],
    },
  },
  {
    files: ["src/**/*.js", "bin/**/*.js"],
    ignores: [
      "**/*.test.js",
      "**/__tests__/**",
      "src/service/StoneLedger.js",
      // Manual one-off compaction of legacy rows; obsolete once the 帳本 has its own table.
      "bin/ShapeInventory.js",
    ],
    rules: {
      "no-restricted-syntax": stoneLedgerOnly,
    },
  },
  {
    files: ["**/*.test.js", "**/__tests__/**/*.js"],
    languageOptions: {
      globals: {
        ...globals.jest,
      },
    },
  },
];
