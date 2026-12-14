import { print } from "ziran";
import { homeTools } from "../../host/catalog";

export function main() {
  for (const tool of homeTools) {
    print(tool.id + "\t" + tool.name);
  }
}
