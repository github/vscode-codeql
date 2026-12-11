const childProcess = require("node:child_process");
const { appendFileSync, mkdirSync } = require("node:fs");
const { dirname, join, relative } = require("node:path");

async function prepareExecutable() {
  const { downloadAndUnzipVSCode } = require("@vscode/test-electron");
  const { GITHUB_ENV, RUNNER_TEMP, VSCODE_DIAGNOSTIC_VERSION } = process.env;
  const directory = join(RUNNER_TEMP, "vscode-diagnostics");
  mkdirSync(directory, { recursive: true });

  const executable = await downloadAndUnzipVSCode({
    version: VSCODE_DIAGNOSTIC_VERSION,
    platform: "win32-x64-archive",
  });
  appendFileSync(
    GITHUB_ENV,
    `VSCODE_DIAGNOSTIC_EXECUTABLE=${executable}\nVSCODE_DIAGNOSTIC_DIR=${directory}\n`,
  );
}

let tracing = false;
function traceLaunches(executable, directory) {
  if (tracing) {
    return;
  }
  tracing = true;
  const spawn = childProcess.spawn;
  childProcess.spawn = function (file, args, options) {
    const jestOptions = options?.env?.PARENT_JEST_OPTIONS;
    if (file !== executable || !jestOptions) {
      return Reflect.apply(spawn, this, arguments);
    }

    // The runner starts one VS Code process per test directory.
    const { testPaths } = JSON.parse(jestOptions);
    const suite = relative(process.cwd(), dirname(testPaths[0]));
    function record(event) {
      const line = `${new Date().toISOString()} ${event}: ${suite}\n`;
      appendFileSync(join(directory, "launches.txt"), line);
      process.stderr.write(line);
    }
    record("Launching VS Code");
    const child = Reflect.apply(spawn, this, arguments);
    child.once("spawn", () => record(`Spawned pid=${child.pid}`));
    child.once("error", (error) => record(`Spawn error ${error.code}`));
    child.once("exit", (code, signal) =>
      record(`Exited pid=${child.pid} code=${code} signal=${signal}`),
    );
    child.once("close", () => record(`Closed pid=${child.pid}`));
    return child;
  };
}

if (require.main === module) {
  prepareExecutable().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = { traceLaunches };
