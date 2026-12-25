module.exports = {
  testEnvironment: "node",
  moduleFileExtensions: ["ts", "js", "json"],
  // Only .ts goes through a transform. Existing .js tests still run untransformed, so in a .js
  // test `jest.mock(...)` is NOT hoisted and must stay above the `require` it affects. In a .ts
  // test ts-jest hoists it above the imports.
  // Types are checked by `yarn typecheck`, not here: tsconfig.json sets isolatedModules, so
  // ts-jest only transpiles, with the same compiler `yarn build` uses.
  transform: {
    "^.+\\.ts$": ["ts-jest", { tsconfig: "<rootDir>/tsconfig.json", diagnostics: false }],
  },
  testMatch: ["<rootDir>/**/__tests__/**/*.test.{js,ts}", "<rootDir>/**/*.{spec,test}.{js,ts}"],
  testPathIgnorePatterns: ["/node_modules/", "<rootDir>/dist/"],
  modulePathIgnorePatterns: ["<rootDir>/dist/"],
  setupFiles: ["./__tests__/setup.js"],
};
