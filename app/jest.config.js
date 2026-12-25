module.exports = {
  testEnvironment: "node",
  moduleFileExtensions: ["ts", "js", "json"],
  // ts-jest hoists `jest.mock(...)` above the imports of a test.
  // Types are checked by `yarn typecheck`, not here: tsconfig.json sets isolatedModules, so
  // ts-jest only transpiles, with the same compiler `yarn build` uses.
  transform: {
    "^.+\\.ts$": ["ts-jest", { tsconfig: "<rootDir>/tsconfig.json", diagnostics: false }],
  },
  testMatch: ["<rootDir>/**/__tests__/**/*.test.ts", "<rootDir>/**/*.{spec,test}.ts"],
  testPathIgnorePatterns: ["/node_modules/", "<rootDir>/dist/"],
  modulePathIgnorePatterns: ["<rootDir>/dist/"],
  setupFiles: ["./__tests__/setup.ts"],
};
