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

function traceChildProcess(child, filtered) {
  const label = `Code.exe pid=${child.pid}`;
  function buffered() {
    return `stdout=${child.stdout.readableLength}/${child.stdout.readableHighWaterMark} stderr=${child.stderr.readableLength}/${child.stderr.readableHighWaterMark}`;
  }
  trace(`${label} spawned; filtered=${filtered}; ${buffered()}`);

  let countOut = 0;
  let countErr = 0;
  function drain() {
    trace(`${label} starting pipe drain; ${buffered()}`);
    child.stdout.on("data", (chunk) => {
      countOut += chunk.length;
    });
    child.stderr.on("data", (chunk) => {
      countErr += chunk.length;
    });
  }
  let delayed;
  if (filtered) {
    switch (process.env.VSCODE_DIAGNOSTIC_DRAIN) {
      case "immediate":
        drain();
        break;
      case "delayed":
        delayed = setTimeout(drain, 60_000).unref();
        break;
    }
  }
  const samples = setInterval(() => {
    trace(
      `${label} pipe sample; ${buffered()}; drained=${countOut}/${countErr}`,
    );
  }, 10_000).unref();
  child.once("exit", (code, signal) => {
    clearInterval(samples);
    clearTimeout(delayed);
    trace(
      `${label} exit code=${code} signal=${signal}; drained=${countOut}/${countErr}`,
    );
  });
  child.once("close", () => trace(`${label} closed`));
  child.once("error", (error) => trace(`${label} spawn error ${error.code}`));
}

function instrumentRunner(childDirectory) {
  const drain =
    'await Promise.all(__classPrivateFieldGet(this, _IPCClient_promises, "f"));';
  const disconnect =
    '__classPrivateFieldGet(this, _IPCClient_ipc, "f").disconnect(__classPrivateFieldGet(this, _IPCClient_ipcChannel, "f"));';
  const acknowledge =
    "__classPrivateFieldGet(this, _IPCClient_emitter, \"f\").emit('disconnect');";
  const patches = {
    "../run-vscode.js": [
      [
        "const vscode = child_process_1.default.spawn(vscodePath, launchArgs, { env: environment });",
        `traceShutdown("parent launching test group: " + tests.map(test => path_1.default.basename(test.path)).join(", "));
        const vscode = child_process_1.default.spawn(vscodePath, launchArgs, { env: environment });
        traceChildProcess(vscode, silent || filterOutput);`,
      ],
      [
        "fs_1.default.rm(tempUserDir, { recursive: true }, () => {",
        `traceShutdown("parent removing VS Code temporary profile");
            fs_1.default.rm(tempUserDir, { recursive: true }, (error) => {
                traceShutdown("parent temporary profile removal completed; error=" + (error?.code ?? "none"));`,
      ],
      [
        "const onTestFileResult = async ({ test, testResult, }) => {",
        `const onTestFileResult = async ({ test, testResult, }) => {
            traceShutdown("parent received test-file result: " + require("node:path").basename(test.path));`,
      ],
    ],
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
        `handleTestEvent(event) {
        if (event.name === "test_start" || event.name === "test_done") {
            traceShutdown(event.name + ": " + event.test.name);
        } else if (event.name === "hook_start" || event.name === "hook_success" || event.name === "hook_failure") {
            traceShutdown(event.name + ": " + event.hook.type + " " + (event.test?.name ?? event.hook.parent.name));
        }
    }
    async teardown() {`,
      ],
      [
        "async setup() {",
        `async setup() {
        traceShutdown("Jest environment setup started");`,
      ],
      [
        "await ipc.connect();",
        `traceShutdown("Jest environment connecting to IPC");
        await ipc.connect();
        traceShutdown("Jest environment connected to IPC");`,
      ],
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
        "onTestFileStart(test) {",
        `onTestFileStart(test) {
        traceShutdown("child starting test file: " + require("node:path").basename(test.path));`,
      ],
      [
        "onTestFileResult(test, testResult, aggregatedResult) {",
        `onTestFileResult(test, testResult, aggregatedResult) {
        traceShutdown("child produced test-file result: " + require("node:path").basename(test.path));`,
      ],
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
        "const argv = await buildArgv(jestOptions);",
        `traceShutdown("building Jest arguments");
        const argv = await buildArgv(jestOptions);
        traceShutdown("Jest arguments ready");`,
      ],
      [
        "await (0, core_1.runCLI)(argv, [...projects]);",
        `traceShutdown("calling Jest runCLI: " + options.testPaths.map(p => path_1.default.basename(p)).join(", "));
        await (0, core_1.runCLI)(argv, [...projects]);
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
      [
        "async connect() {",
        `async connect() {
        const traceId = __classPrivateFieldGet(this, _IPCClient_ipc, "f").config.id;
        traceShutdown(traceId + " connect requested");`,
      ],
      [
        '__classPrivateFieldSet(this, _IPCClient_connected, true, "f");',
        `traceShutdown(traceId + " transport connected");
                __classPrivateFieldSet(this, _IPCClient_connected, true, "f");`,
      ],
      [
        "__classPrivateFieldGet(this, _IPCClient_emitter, \"f\").emit('connect');",
        `traceShutdown(traceId + " connected; queued writes drained");
                    __classPrivateFieldGet(this, _IPCClient_emitter, "f").emit('connect');`,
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
        `"use strict";\nconst { trace: traceShutdown, traceChildProcess } = require(${JSON.stringify(__filename)});`,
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

module.exports = { instrumentRunner, trace, traceChildProcess };
