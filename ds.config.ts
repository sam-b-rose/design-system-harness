import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const COMPONENTS_DIR = "packages/ds/src/components";

const examples = readdirSync(join(import.meta.dirname, COMPONENTS_DIR))
  .map((name) => `${COMPONENTS_DIR}/${name}/examples`)
  .filter((dir) => existsSync(join(import.meta.dirname, dir)));

export default { include: examples };
