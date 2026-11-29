import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { projectRoot } from "./paths";

const DEFAULT_INCLUDE = ["src"];

const projectConfigFile = join(projectRoot, "ds.config.ts");
const projectConfig: { include?: string[] } = existsSync(projectConfigFile)
  ? (await import(pathToFileURL(projectConfigFile).href)).default
  : {};

export const include = projectConfig.include ?? DEFAULT_INCLUDE;
