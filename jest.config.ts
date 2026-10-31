import type { Config } from "jest"

const config: Config = {
  preset: "ts-jest",
  testEnvironment: "node",
  roots: ["<rootDir>/tests"],
  setupFiles: ["<rootDir>/tests/setup-env.ts"],
  globalSetup: "<rootDir>/tests/global-setup.ts",
  testTimeout: 30000,
  maxWorkers: 1,
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/src/$1",
  },
  transformIgnorePatterns: [
    "node_modules/(?!(jose|@prisma)/)",
  ],
  transform: {
    "^.+\\.[tj]sx?$": [
      "ts-jest",
      {
        useESM: false,
        tsconfig: {
          allowJs: true,
          module: "commonjs",
          target: "es2022",
          esModuleInterop: true,
          jsx: "preserve",
        },
      },
    ],
  },
}

export default config
