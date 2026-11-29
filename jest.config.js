module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  testMatch: ["<rootDir>/tests/**/*.test.ts"],
  collectCoverage: true,
  collectCoverageFrom: ["cdk/**/*.ts"],
  coverageThreshold: {
    global: { statements: 50, branches: 50, functions: 50, lines: 50 },
  },
};
