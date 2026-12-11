const { config: baseConfig } = require("../jest-runner-vscode.config.base");

/** @type import("jest-runner-vscode").RunnerOptions */
const config = {
  ...baseConfig,
  launchArgs: [...(baseConfig.launchArgs ?? []), "--disable-extensions"],
  retries: 1,
};

if (process.env.VSCODE_DIAGNOSTIC_EXECUTABLE) {
  const {
    traceLaunches,
  } = require("../../../scripts/diagnose-vscode-windows.cjs");
  config.vscodeExecutablePath = process.env.VSCODE_DIAGNOSTIC_EXECUTABLE;
  config.filterOutput = false;
  config.quiet = false;
  traceLaunches(config.vscodeExecutablePath, process.env.VSCODE_DIAGNOSTIC_DIR);
}

module.exports = config;
