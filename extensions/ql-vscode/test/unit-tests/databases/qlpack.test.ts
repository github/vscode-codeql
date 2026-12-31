import { join } from "path";
import { dirSync } from "tmp-promise";
import type { DirResult } from "tmp";
import { outputFile } from "fs-extra";
import { dump } from "js-yaml";
import type { CodeQLCliServer } from "../../../src/codeql-cli/cli";
import { getQlPackForDbscheme } from "../../../src/databases/qlpack";

jest.mock(
  "vscode",
  () => ({
    window: {
      showErrorMessage: jest.fn(),
    },
  }),
  { virtual: true },
);

jest.mock("../../../src/common/logging/vscode", () => ({
  extLogger: {
    log: jest.fn(),
  },
}));

jest.mock("../../../src/common/vscode/workspace-folders", () => ({
  getOnDiskWorkspaceFolders: () => [],
}));

describe("getQlPackForDbscheme", () => {
  let tmpDir: DirResult;
  let actionsPackDir: string;
  let javascriptPackDir: string;

  beforeEach(async () => {
    tmpDir = dirSync({
      prefix: "qlpack_",
      keep: false,
      unsafeCleanup: true,
    });
    actionsPackDir = join(tmpDir.name, "actions");
    javascriptPackDir = join(tmpDir.name, "javascript");

    // Actions inherits the JavaScript dbscheme and does not declare it.
    await writeQlPack(actionsPackDir, "codeql/actions-all");
    await writeQlPack(
      javascriptPackDir,
      "codeql/javascript-all",
      "semmlecode.javascript.dbscheme",
    );
  });

  afterEach(() => {
    tmpDir.removeCallback();
  });

  function makeCli(qlpacks: Record<string, string[]>) {
    return {
      resolveQlpacks: jest.fn().mockResolvedValue({
        ...qlpacks,
        "codeql/javascript-queries": ["/queries/javascript"],
        "codeql/actions-queries": ["/queries/actions"],
      }),
    } as unknown as Pick<CodeQLCliServer, "resolveQlpacks">;
  }

  it("prefers the pack for the database language when languages share a dbscheme", async () => {
    // JavaScript is listed first; Actions inherits its dbscheme without declaring it.
    const cli = makeCli({
      "codeql/javascript-all": [javascriptPackDir],
      "codeql/actions-all": [actionsPackDir],
    });

    const result = await getQlPackForDbscheme(
      cli,
      "/database/semmlecode.javascript.dbscheme",
      "actions",
    );

    expect(result).toEqual({
      dbschemePack: "codeql/actions-all",
      dbschemePackIsLibraryPack: true,
      queryPack: "codeql/actions-queries",
    });
  });

  it("keeps the first matching pack when no language is given", async () => {
    const cli = makeCli({
      "codeql/javascript-all": [javascriptPackDir],
      "codeql/actions-all": [actionsPackDir],
    });

    const result = await getQlPackForDbscheme(
      cli,
      "/database/semmlecode.javascript.dbscheme",
    );

    expect(result).toEqual({
      dbschemePack: "codeql/javascript-all",
      dbschemePackIsLibraryPack: true,
      queryPack: "codeql/javascript-queries",
    });
  });

  it("falls back to the first matching pack if the language pack is absent", async () => {
    const cli = makeCli({
      "codeql/javascript-all": [javascriptPackDir],
    });

    const result = await getQlPackForDbscheme(
      cli,
      "/database/semmlecode.javascript.dbscheme",
      "actions",
    );

    expect(result.dbschemePack).toBe("codeql/javascript-all");
  });
});

async function writeQlPack(
  dir: string,
  name: string,
  dbscheme?: string,
): Promise<void> {
  await outputFile(
    join(dir, "qlpack.yml"),
    dump({
      name,
      version: "0.0.0",
      library: true,
      ...(dbscheme === undefined ? {} : { dbscheme }),
    }),
  );
}
