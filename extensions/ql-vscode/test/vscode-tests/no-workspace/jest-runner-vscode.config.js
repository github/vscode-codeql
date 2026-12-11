const { config: baseConfig } = require("../jest-runner-vscode.config.base");

/** @type import("jest-runner-vscode").RunnerOptions */
const config = {
  ...baseConfig,
  launchArgs: [...(baseConfig.launchArgs ?? []), "--disable-extensions"],
  retries: 1,
};

if (process.env.VSCODE_DIAGNOSTIC_DIR) {
  const {
    traceLaunches,
  } = require("../../../scripts/diagnose-vscode-windows.cjs");
  traceLaunches(process.env.VSCODE_DIAGNOSTIC_DIR);
}

module.exports = config;
