import { createLowlight } from "lowlight";

import type { LanguageFn } from "highlight.js";

import type { CodeLanguage, ExcalidrawElement } from "./types";

export const CODE_LANGUAGES: readonly {
  id: CodeLanguage;
  label: string;
  aliases: readonly string[];
}[] = [
  { id: "plaintext", label: "Plain text", aliases: ["text", "txt", "plain"] },
  {
    id: "typescript",
    label: "TypeScript",
    aliases: ["ts", "tsx", "mts", "cts"],
  },
  {
    id: "javascript",
    label: "JavaScript",
    aliases: ["js", "jsx", "mjs", "cjs"],
  },
  { id: "python", label: "Python", aliases: ["py", "py3", "python3"] },
  { id: "html", label: "HTML", aliases: ["htm", "xhtml"] },
  { id: "css", label: "CSS", aliases: [] },
  { id: "json", label: "JSON", aliases: ["jsonc"] },
  { id: "bash", label: "Bash", aliases: ["sh", "shell", "zsh"] },
  { id: "sql", label: "SQL", aliases: [] },
  { id: "go", label: "Go", aliases: ["golang"] },
  { id: "rust", label: "Rust", aliases: ["rs"] },
  { id: "java", label: "Java", aliases: [] },
  { id: "c", label: "C", aliases: ["h"] },
  { id: "cpp", label: "C++", aliases: ["c++", "cc", "cxx", "hpp"] },
  { id: "csharp", label: "C#", aliases: ["cs", "c#"] },
  { id: "php", label: "PHP", aliases: [] },
  { id: "ruby", label: "Ruby", aliases: ["rb"] },
  { id: "yaml", label: "YAML", aliases: ["yml"] },
  { id: "markdown", label: "Markdown", aliases: ["md", "mkdown"] },
  { id: "dockerfile", label: "Dockerfile", aliases: ["docker"] },
  { id: "diff", label: "Diff", aliases: ["patch"] },
  { id: "graphql", label: "GraphQL", aliases: ["gql"] },
  { id: "kotlin", label: "Kotlin", aliases: ["kt", "kts"] },
  { id: "swift", label: "Swift", aliases: [] },
  { id: "xml", label: "XML", aliases: ["svg"] },
];

export const getCodeLanguageLabel = (language: CodeLanguage): string =>
  CODE_LANGUAGES.find(({ id }) => id === language)?.label ??
  CODE_LANGUAGES[0].label;

export const normalizeCodeLanguage = (
  language?: string | null,
): CodeLanguage => {
  const name = language?.trim().toLowerCase() ?? "";
  return (
    CODE_LANGUAGES.find(
      ({ id, aliases }) => id === name || aliases.includes(name),
    )?.id ?? "plaintext"
  );
};

export const normalizeCodeString = (code: string) =>
  code.replace(/\r\n?/g, "\n");

export type CodeTokenType =
  | "plain"
  | "keyword"
  | "string"
  | "comment"
  | "number"
  | "function"
  | "type"
  | "variable"
  | "operator"
  | "meta"
  | "addition"
  | "deletion";

export type CodeToken = Readonly<{ text: string; type: CodeTokenType }>;
export type CodeTokenLine = readonly CodeToken[];

const lowlight = createLowlight();
const loaders: Record<
  Exclude<CodeLanguage, "plaintext">,
  () => Promise<{ default: LanguageFn }>
> = {
  typescript: () => import("highlight.js/lib/languages/typescript"),
  javascript: () => import("highlight.js/lib/languages/javascript"),
  python: () => import("highlight.js/lib/languages/python"),
  html: () => import("highlight.js/lib/languages/xml"),
  css: () => import("highlight.js/lib/languages/css"),
  json: () => import("highlight.js/lib/languages/json"),
  bash: () => import("highlight.js/lib/languages/bash"),
  sql: () => import("highlight.js/lib/languages/sql"),
  go: () => import("highlight.js/lib/languages/go"),
  rust: () => import("highlight.js/lib/languages/rust"),
  java: () => import("highlight.js/lib/languages/java"),
  c: () => import("highlight.js/lib/languages/c"),
  cpp: () => import("highlight.js/lib/languages/cpp"),
  csharp: () => import("highlight.js/lib/languages/csharp"),
  php: () => import("highlight.js/lib/languages/php"),
  ruby: () => import("highlight.js/lib/languages/ruby"),
  yaml: () => import("highlight.js/lib/languages/yaml"),
  markdown: () => import("highlight.js/lib/languages/markdown"),
  dockerfile: () => import("highlight.js/lib/languages/dockerfile"),
  diff: () => import("highlight.js/lib/languages/diff"),
  graphql: () => import("highlight.js/lib/languages/graphql"),
  kotlin: () => import("highlight.js/lib/languages/kotlin"),
  swift: () => import("highlight.js/lib/languages/swift"),
  xml: () => import("highlight.js/lib/languages/xml"),
};

const loading = new Map<CodeLanguage, Promise<boolean>>();
const listeners = new Set<(language: CodeLanguage) => void>();

export const subscribeCodeLanguageLoaded = (
  listener: (language: CodeLanguage) => void,
): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const isCodeLanguageLoaded = (language: CodeLanguage) =>
  language === "plaintext" || lowlight.registered(language);

export const loadCodeLanguage = (language: CodeLanguage): Promise<boolean> => {
  if (language === "plaintext" || isCodeLanguageLoaded(language)) {
    return Promise.resolve(true);
  }
  const pending = loading.get(language);
  if (pending) {
    return pending;
  }
  const promise = loaders[language]()
    .then(({ default: grammar }) => {
      lowlight.register(language, grammar);
      for (const listener of listeners) {
        listener(language);
      }
      return true;
    })
    .catch(() => false)
    .finally(() => loading.delete(language));
  loading.set(language, promise);
  return promise;
};

export const ensureCodeLanguagesLoaded = async (
  elements: readonly ExcalidrawElement[],
): Promise<void> => {
  const languages = new Set<CodeLanguage>();
  for (const element of elements) {
    if (element.type === "code" && !element.isDeleted) {
      languages.add(element.language);
    }
  }
  await Promise.all(Array.from(languages, loadCodeLanguage));
};

const tokenTypes: Record<string, CodeTokenType> = {
  keyword: "keyword",
  literal: "keyword",
  "selector-tag": "keyword",
  name: "keyword",
  string: "string",
  regexp: "string",
  symbol: "string",
  comment: "comment",
  quote: "comment",
  number: "number",
  title: "function",
  function: "function",
  section: "function",
  type: "type",
  built_in: "type",
  class: "type",
  variable: "variable",
  property: "variable",
  attr: "variable",
  attribute: "variable",
  params: "variable",
  "selector-class": "variable",
  operator: "operator",
  meta: "meta",
  doctag: "meta",
  addition: "addition",
  deletion: "deletion",
};

type HighlightNode = ReturnType<typeof lowlight.highlight>["children"][number];

const highlightedLines = (
  code: string,
  language: CodeLanguage,
): CodeTokenLine[] => {
  const lines: CodeToken[][] = [[]];
  const visit = (node: HighlightNode, type: CodeTokenType) => {
    if (node.type === "text") {
      const parts = node.value.split("\n");
      for (const [index, text] of parts.entries()) {
        if (index) {
          lines.push([]);
        }
        if (text) {
          lines[lines.length - 1].push({ text, type });
        }
      }
    } else if (node.type === "element") {
      const classes = node.properties.className;
      if (Array.isArray(classes)) {
        for (const name of classes) {
          if (name === "class_") {
            type = "type";
          } else if (typeof name === "string" && name.startsWith("hljs-")) {
            type = tokenTypes[name.slice(5)] ?? type;
          }
        }
      }
      for (const child of node.children) {
        visit(child, type);
      }
    }
  };
  for (const node of lowlight.highlight(language, code).children) {
    visit(node, "plain");
  }
  return lines;
};

const plainLines = (code: string): CodeTokenLine[] =>
  code.split("\n").map((text) => (text ? [{ text, type: "plain" }] : []));

const tokenCache = new Map<string, readonly CodeTokenLine[]>();
const MAX_CACHE_ENTRIES = 250;

export const tokenizeCodeSync = (
  code: string,
  language: CodeLanguage,
): readonly CodeTokenLine[] => {
  const normalized = normalizeCodeString(code);
  if (language === "plaintext") {
    return plainLines(normalized);
  }
  if (!isCodeLanguageLoaded(language)) {
    void loadCodeLanguage(language);
    return plainLines(normalized);
  }
  const key = `${language}\0${normalized}`;
  const cached = tokenCache.get(key);
  if (cached) {
    return cached;
  }
  try {
    const lines = highlightedLines(normalized, language);
    if (tokenCache.size >= MAX_CACHE_ENTRIES) {
      tokenCache.delete(tokenCache.keys().next().value!);
    }
    tokenCache.set(key, lines);
    return lines;
  } catch {
    return plainLines(normalized);
  }
};
