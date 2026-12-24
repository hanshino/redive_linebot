const js = require("@eslint/js");
const globals = require("globals");
const prettier = require("eslint-config-prettier");
const prettierPlugin = require("eslint-plugin-prettier");

// 女神石 is money, not a 物品: every read or change of a 餘額 goes through the 帳本
// (src/service/StoneLedger.js). See docs/adr/0001-currency-ledger-separate-from-items.md.
// The itemId 999 rows in `inventory` are the frozen pre-2026-12 history: nothing reads or
// writes them any more. Leaving them OUT of an item query (whereNot / "<>") stays allowed.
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

// The 帳本's own tables: 分錄 are append-only and the 餘額 row moves with them, which only
// holds while one module writes both.
const ledgerTablesOnly = {
  selector: "Literal[value=/^stone_(ledger_entry|balance)$/]",
  message: LEDGER_ONLY,
};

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
    ignores: ["**/*.test.js", "**/__tests__/**"],
    rules: {
      "no-restricted-syntax": [...stoneLedgerOnly, ledgerTablesOnly],
    },
  },
  {
    // The 帳本 itself and its reconciliation are the two readers of the 帳本 tables.
    files: ["src/service/StoneLedger.js", "bin/ReconcileStoneLedger.js"],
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
