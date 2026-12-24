import { window } from "vscode";
import { glob } from "fs/promises";
import { basename } from "path";
import { load } from "js-yaml";
import { readFile } from "fs-extra";
import { getQlPackFilePath } from "../common/ql";
import type { CodeQLCliServer, QlpacksInfo } from "../codeql-cli/cli";
import { extLogger } from "../common/logging/vscode";
import { getOnDiskWorkspaceFolders } from "../common/vscode/workspace-folders";

export interface QlPacksForLanguage {
  /** The name of the pack containing the dbscheme. */
  dbschemePack: string;
  /** `true` if `dbschemePack` is a library pack. */
  dbschemePackIsLibraryPack: boolean;
  /**
   * The name of the corresponding standard query pack.
   * Only defined if `dbschemePack` is a library pack.
   */
  queryPack?: string;
}

interface QlPackWithPath {
  packName: string;
  packDir: string | undefined;
}

async function findDbschemePack(
  packs: QlPackWithPath[],
  dbschemePath: string,
  preferredPackName?: string,
): Promise<{ name: string; isLibraryPack: boolean }> {
  let fallback: { name: string; isLibraryPack: boolean } | undefined;
  for (const { packDir, packName } of packs) {
    if (packDir !== undefined) {
      const qlpackPath = await getQlPackFilePath(packDir);

      if (qlpackPath !== undefined) {
        const qlpack = load(await readFile(qlpackPath, "utf8")) as {
          dbscheme?: string;
          library?: boolean;
        };
        const matchesDbscheme =
          qlpack.dbscheme !== undefined &&
          basename(qlpack.dbscheme) === basename(dbschemePath);
        const isPreferredPack = packName === preferredPackName;
        if (
          matchesDbscheme ||
          (isPreferredPack && qlpack.dbscheme === undefined)
        ) {
          const match = {
            name: packName,
            isLibraryPack: qlpack.library === true,
          };
          if (
            isPreferredPack ||
            !packs.some(
              ({ packName, packDir }) =>
                packName === preferredPackName && packDir !== undefined,
            )
          ) {
            return match;
          }
          fallback ??= match;
        }
      }
    }
  }
  if (fallback !== undefined) {
    return fallback;
  }
  throw new Error(`Could not find qlpack file for dbscheme ${dbschemePath}`);
}

function findStandardQueryPack(
  qlpacks: QlpacksInfo,
  dbschemePackName: string,
): string | undefined {
  const matches = dbschemePackName.match(/^codeql\/(?<language>[a-z]+)-all$/);
  if (matches) {
    const queryPackName = `codeql/${matches.groups!.language}-queries`;
    if (qlpacks[queryPackName] !== undefined) {
      return queryPackName;
    }
  }

  // Either the dbscheme pack didn't look like one where the queries might be in the query pack, or
  // no query pack was found in the search path. Either is OK.
  return undefined;
}

/**
 * Finds the QL packs containing a database's dbscheme.
 *
 * Multiple languages can share a dbscheme filename. When `language` is given,
 * prefer the standard library pack for that language, including a pack that
 * omits `dbscheme` because it inherits another language's dbscheme.
 */
export async function getQlPackForDbscheme(
  cliServer: Pick<CodeQLCliServer, "resolveQlpacks">,
  dbschemePath: string,
  language?: string,
): Promise<QlPacksForLanguage> {
  const qlpacks = await cliServer.resolveQlpacks(getOnDiskWorkspaceFolders());
  const packs: QlPackWithPath[] = Object.entries(qlpacks).map(
    ([packName, dirs]) => {
      if (dirs.length < 1) {
        void extLogger.log(
          `In getQlPackFor ${dbschemePath}, qlpack ${packName} has no directories`,
        );
        return { packName, packDir: undefined };
      }
      if (dirs.length > 1) {
        void extLogger.log(
          `In getQlPackFor ${dbschemePath}, qlpack ${packName} has more than one directory; arbitrarily choosing the first`,
        );
      }
      return {
        packName,
        packDir: dirs[0],
      };
    },
  );
  const preferredPackName = language ? `codeql/${language}-all` : undefined;
  const dbschemePack = await findDbschemePack(
    packs,
    dbschemePath,
    preferredPackName,
  );
  const queryPack = dbschemePack.isLibraryPack
    ? findStandardQueryPack(qlpacks, dbschemePack.name)
    : undefined;
  return {
    dbschemePack: dbschemePack.name,
    dbschemePackIsLibraryPack: dbschemePack.isLibraryPack,
    queryPack,
  };
}

export async function getPrimaryDbscheme(
  datasetFolder: string,
): Promise<string> {
  const dbschemes: string[] = [];
  for await (const file of glob("*.dbscheme", {
    cwd: datasetFolder,
  })) {
    dbschemes.push(file);
  }

  if (dbschemes.length < 1) {
    throw new Error(
      `Can't find dbscheme for current database in ${datasetFolder}`,
    );
  }

  dbschemes.sort();
  const dbscheme = dbschemes[0];

  if (dbschemes.length > 1) {
    void window.showErrorMessage(
      `Found multiple dbschemes in ${datasetFolder} during quick query; arbitrarily choosing the first, ${dbscheme}, to decide what library to use.`,
    );
  }
  return dbscheme;
}
