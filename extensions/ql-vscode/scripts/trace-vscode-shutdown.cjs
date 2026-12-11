const { appendFileSync, readFileSync, writeFileSync } = require("node:fs");
const { dirname, join } = require("node:path");

function trace(event) {
  const directory = process.env.VSCODE_DIAGNOSTIC_DIR;
  if (directory) {
    appendFileSync(
      join(directory, "shutdown.txt"),
      `${new Date().toISOString()} pid=${process.pid} ${event}\n`,
    );
  }
}

function instrumentRunner(childDirectory) {
  const drain =
    'await Promise.all(__classPrivateFieldGet(this, _IPCClient_promises, "f"));';
  const disconnect =
    '__classPrivateFieldGet(this, _IPCClient_ipc, "f").disconnect(__classPrivateFieldGet(this, _IPCClient_ipcChannel, "f"));';
  const acknowledge =
    "__classPrivateFieldGet(this, _IPCClient_emitter, \"f\").emit('disconnect');";
  const patches = {
    "entry-point.js": [
      [
        "async function run() {",
        `async function run() {
    traceShutdown("VS Code " + require("vscode").version + " test entry point started");`,
      ],
      [
        "await require('./runner').run();",
        `await require('./runner').run();
    traceShutdown("VS Code test entry point returning");`,
      ],
    ],
    "environment.js": [
      [
        "async teardown() {",
        `async teardown() {
        traceShutdown("Jest environment teardown started");`,
      ],
      [
        "await super.teardown();",
        `await super.teardown();
        traceShutdown("Jest environment teardown finished");`,
      ],
    ],
    "reporter.js": [
      [
        "async onRunComplete(contexts, results) {",
        `async onRunComplete(contexts, results) {
        traceShutdown("Jest reporter onRunComplete started");`,
      ],
      [
        'await __classPrivateFieldGet(this, _ChildReporter_ipc, "f").disconnect();',
        `await __classPrivateFieldGet(this, _ChildReporter_ipc, "f").disconnect();
        traceShutdown("Jest reporter onRunComplete finished");`,
      ],
    ],
    "runner.js": [
      [
        "await (0, core_1.runCLI)(argv, [...projects]);",
        `await (0, core_1.runCLI)(argv, [...projects]);
        traceShutdown("Jest runCLI returned");`,
      ],
      [
        "await Promise.race([disconnected, ipc.disconnect()]);",
        `traceShutdown("VS Code runner final IPC wait started");
    await Promise.race([disconnected, ipc.disconnect()]);
    traceShutdown("VS Code runner final IPC wait finished");`,
      ],
    ],
    "ipc-client.js": [
      [
        "async disconnect() {",
        `async disconnect() {
        const traceId = __classPrivateFieldGet(this, _IPCClient_ipc, "f").config.id;
        const pending = __classPrivateFieldGet(this, _IPCClient_promises, "f").size;
        traceShutdown(traceId + " disconnect requested; pending writes=" + pending);`,
      ],
      [
        drain,
        `${drain}
        traceShutdown(traceId + " pending writes drained");`,
      ],
      [
        disconnect,
        `traceShutdown(traceId + " calling node-ipc disconnect");
        ${disconnect}
        traceShutdown(traceId + " node-ipc disconnect returned");`,
      ],
      [
        acknowledge,
        `traceShutdown(__classPrivateFieldGet(this, _IPCClient_ipc, "f").config.id + " disconnect event received");
                        ${acknowledge}`,
      ],
    ],
  };

  const files = Object.entries(patches).map(([name, replacements]) => {
    const file = join(childDirectory, name);
    let source = readFileSync(file, "utf8");
    if (source.includes("const { trace: traceShutdown }")) {
      throw new Error(`Shutdown hooks already installed in ${name}`);
    }
    for (const [needle, replacement] of replacements) {
      if (source.split(needle).length !== 2) {
        throw new Error(
          `Expected exactly one shutdown hook in ${name}: ${needle}`,
        );
      }
      source = source.replace(needle, replacement);
    }
    return [
      file,
      source.replace(
        '"use strict";',
        `"use strict";\nconst { trace: traceShutdown } = require(${JSON.stringify(__filename)});`,
      ),
    ];
  });
  for (const [file, source] of files) {
    writeFileSync(file, source);
  }
}

if (require.main === module) {
  instrumentRunner(
    join(dirname(require.resolve("jest-runner-vscode")), "child"),
  );
}

module.exports = { instrumentRunner, trace };
