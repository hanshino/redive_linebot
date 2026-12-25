const js = require("@eslint/js");
const globals = require("globals");
const prettier = require("eslint-config-prettier");
const prettierPlugin = require("eslint-plugin-prettier");
const tseslint = require("typescript-eslint");
const arch = require("./eslint/arch-plugin");
const architecture = require("./eslint/architecture");

// 女神石 is money, not a 物品: every read or change of a 餘額 goes through the 帳本
// (src/service/stone/StoneLedger). See docs/adr/0001-currency-ledger-separate-from-items.md.
// The itemId 999 rows in `inventory` are the frozen pre-2026-12 history: nothing reads or
// writes them any more. Leaving them OUT of an item query (whereNot / "<>") stays allowed.
const LEDGER_ONLY = "女神石 rows belong to the 帳本: use src/service/stone/StoneLedger instead.";
const stoneItemIdDeclared = {
  selector: "VariableDeclarator[init.value=999]",
  message:
    "Import STONE_ITEM_ID from src/util/stoneItemId instead of repeating the 女神石 item id.",
};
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
  stoneItemIdDeclared,
  {
    selector: "CallExpression[arguments.0.value=/itemId$/] > Literal[value=999]",
    message:
      "Import STONE_ITEM_ID from src/util/stoneItemId instead of repeating the 女神石 item id.",
  },
];

// The 帳本's own tables: 分錄 are append-only and the 餘額 row moves with them, which only
// holds while one module writes both.
const ledgerTablesOnly = {
  selector: "Literal[value=/^stone_(ledger_entry|balance)$/]",
  message: LEDGER_ONLY,
};

// TypeScript is held to the strictest stock presets from its first file: nothing written in .ts is
// ever added to eslint-suppressions.json.
const typescript = tseslint.config(
  {
    files: ["**/*.ts"],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      sourceType: "module",
      parserOptions: { projectService: true, tsconfigRootDir: __dirname },
    },
    plugins: { arch },
    rules: {
      "arch/no-default-export": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/consistent-type-exports": "error",
      "@typescript-eslint/no-import-type-side-effects": "error",
      "@typescript-eslint/explicit-module-boundary-types": "error",
      "@typescript-eslint/explicit-member-accessibility": "error",
      "@typescript-eslint/strict-boolean-expressions": "error",
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "@typescript-eslint/prefer-readonly": "error",
      "@typescript-eslint/no-shadow": "error",
      "@typescript-eslint/require-array-sort-compare": "error",
      "@typescript-eslint/method-signature-style": "error",
      "@typescript-eslint/default-param-last": "error",
    },
  },
  {
    // A test hands a function partial objects and jest mocks on purpose. What a mock returns is
    // `any`, and a test reads it without saying what it is: the compiler still checks every call
    // into real code, which is the part a test can get wrong.
    files: ["**/*.test.ts", "**/__tests__/**/*.ts"],
    rules: {
      "@typescript-eslint/unbound-method": "off",
      "@typescript-eslint/explicit-module-boundary-types": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
    },
  }
);

module.exports = [
  // schema.generated.ts is written by `yarn db:types`.
  { ignores: ["dist/**", "doc/**", "src/model/schema.generated.ts"] },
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
    files: ["src/**/*.{js,ts}", "bin/**/*.{js,ts}"],
    ignores: ["**/*.test.{js,ts}", "**/__tests__/**"],
    rules: {
      "no-restricted-syntax": [...stoneLedgerOnly, ledgerTablesOnly],
    },
  },
  {
    // The one model behind the 帳本 (and its reconciliation) names the 帳本 tables.
    files: ["src/model/stone/StoneLedger.ts"],
    rules: {
      "no-restricted-syntax": stoneLedgerOnly,
    },
  },
  {
    // The one place the 女神石 item id is written down.
    files: ["src/util/stoneItemId.ts"],
    rules: {
      "no-restricted-syntax": [
        ...stoneLedgerOnly.filter(rule => rule !== stoneItemIdDeclared),
        ledgerTablesOnly,
      ],
    },
  },
  {
    files: ["**/*.test.{js,ts}", "**/__tests__/**/*.{js,ts}"],
    languageOptions: {
      globals: {
        ...globals.jest,
      },
    },
  },
  ...typescript,
  ...architecture,
];
