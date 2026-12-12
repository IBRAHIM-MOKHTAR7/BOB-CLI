import chalk from "chalk";
import { marked } from "marked";
import { markedTerminal } from "marked-terminal";

let configured = false;

interface MarkedTerminalFactory {
  (options: Record<string, unknown>): Parameters<typeof marked.use>[0];
}

function configureRenderer(): void {
  if (configured) return;
  configured = true;

  const factory = markedTerminal as unknown as MarkedTerminalFactory;
  marked.use(

    factory({
      code: chalk.cyan,
      blockquote: chalk.gray.italic,
      heading: chalk.green.bold,
      firstHeading: chalk.magenta.underline.bold,
      hr: chalk.reset,
      listitem: chalk.reset,
      list: chalk.reset,
      paragraph: chalk.reset,
      strong: chalk.bold,
      em: chalk.italic,
      codespan: chalk.yellow.bgBlack,
      del: chalk.dim.gray.strikethrough,
      link: chalk.blue.underline,
      href: chalk.blue.underline,
    })
  );
}

export function renderMarkdown(text: string): string {
  if (!text) return "";
  configureRenderer();

  const rendered: unknown = marked.parse(text, { async: false });
  return typeof rendered === "string" ? rendered : text;
}
