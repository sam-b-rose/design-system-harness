import { dirname } from "node:path";
import ts from "typescript";

export function loadCompilerOptions(configPath: string): ts.CompilerOptions {
  const { config, error } = ts.readConfigFile(configPath, ts.sys.readFile);
  if (error) {
    throw new Error(ts.flattenDiagnosticMessageText(error.messageText, "\n"));
  }
  const parsed = ts.parseJsonConfigFileContent(config, ts.sys, dirname(configPath));
  return { ...parsed.options, noEmit: true };
}
