import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import ts from "typescript";

// Use the project's JSX runtime for actual server-rendered markup. Node's
// built-in type stripping handles .ts dependencies, but not .tsx components.
const src = new URL("../../src/", import.meta.url);
export const hooks = registerHooks({
  resolve(specifier, context, next) {
    const path = specifier.startsWith("@/") ? new URL(specifier.slice(2), src)
      : specifier.startsWith(".") && context.parentURL?.startsWith(src.href)
        ? new URL(specifier, context.parentURL) : null;
    if (path) {
      for (const ext of [".ts", ".tsx"]) {
        const url = new URL(path.href + ext);
        if (existsSync(url)) return next(url.href, context);
      }
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === new URL("app/platform-pages.module.css", src).href) {
      return { format: "module", source: "export default {};", shortCircuit: true };
    }
    if (!url.startsWith(src.href) || !url.endsWith(".tsx")) return next(url, context);
    const { outputText } = ts.transpileModule(readFileSync(new URL(url), "utf8"), {
      fileName: url,
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    });
    return { format: "module", source: outputText, shortCircuit: true };
  },
});
