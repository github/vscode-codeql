const childProcess = require("node:child_process");
const { appendFileSync } = require("node:fs");
const { basename, dirname, join, relative } = require("node:path");

let tracing = false;
function traceLaunches(directory) {
  if (tracing) {
    return;
  }
  tracing = true;
  const spawn = childProcess.spawn;
  childProcess.spawn = function (file, args, options) {
    const jestOptions = options?.env?.PARENT_JEST_OPTIONS;
    if (basename(file).toLowerCase() !== "code.exe" || !jestOptions) {
      return Reflect.apply(spawn, this, arguments);
    }

    // The runner starts one VS Code process per test directory.
    const { testPaths } = JSON.parse(jestOptions);
    const suite = relative(process.cwd(), dirname(testPaths[0]));
    function record(event) {
      const line = `${new Date().toISOString()} ${event}: ${suite}\n`;
      appendFileSync(join(directory, "launches.txt"), line);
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

module.exports = { traceLaunches };
