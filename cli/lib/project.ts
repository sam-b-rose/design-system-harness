import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import config from "../../ds.config";

export const projectRoot = process.cwd();

const projectConfigFile = join(projectRoot, "ds.config.ts");
const projectConfig: { include?: string[] } = existsSync(projectConfigFile)
  ? (await import(pathToFileURL(projectConfigFile).href)).default
  : {};

export const include = projectConfig.include ?? config.include;
