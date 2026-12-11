import { version } from "vscode";

test("runs under the pinned VS Code test host", () => {
  expect(version).toBe(process.env.VSCODE_DIAGNOSTIC_VERSION);
});
