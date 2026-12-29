export type TextNode = {
  type: string;
  value?: string;
  children?: TextNode[];
  data?: { hName: string };
};

export const KEY_TAG = "flux-key";

const UNTOUCHED = new Set(["fluxKey", "link", "linkReference", "definition", "code", "inlineCode"]);
const KEY = String.raw`(?<![\p{L}\p{N}_/.#=&?@-])(?:EP-(?:0|[1-9]\d*)|[TBP]-[1-9]\d*)(?![\p{L}\p{N}_/-]|\.\p{L})`;
const EXTENSIONS =
  "tsx?|jsx?|[cm][jt]s|php|sql|py|go|rs|java|kt|rb|css|scss|html|vue|json|ya?ml|md|sh|xml|toml|swift|cs|cpp|[ch]";
const FILE_LINE = String.raw`(?<![\p{L}\p{N}_/.@:-])[\w@.-]*(?:/[\w@.-]+)*\.(?:${EXTENSIONS}):\d+(?:-\d+)?(?![\p{L}\p{N}_/])`;
const REFERENCE = new RegExp(`(${FILE_LINE})|(${KEY})`, "gu");

function rewrite(node: TextNode, change: (child: TextNode) => TextNode[]): void {
  if (!node.children || UNTOUCHED.has(node.type)) return;
  node.children = node.children.flatMap(change);
  for (const child of node.children) rewrite(child, change);
}

function withReferences({ value = "" }: TextNode): TextNode[] {
  const parts: TextNode[] = [];
  let end = 0;
  for (const match of value.matchAll(REFERENCE)) {
    const [whole, fileLine] = match;
    if (match.index > end) parts.push({ type: "text", value: value.slice(end, match.index) });
    parts.push(
      fileLine === undefined
        ? { type: "fluxKey", data: { hName: KEY_TAG }, children: [{ type: "text", value: whole }] }
        : { type: "inlineCode", value: whole },
    );
    end = match.index + whole.length;
  }
  if (end < value.length) parts.push({ type: "text", value: value.slice(end) });
  return parts;
}

const COMMENT = /<!--[\s\S]*?(?:-->|$)/g;

export function remarkVisibleHtml() {
  return (tree: TextNode) => {
    const change =
      (isBlock: boolean) =>
      (node: TextNode): TextNode[] => {
        if (node.type !== "html") return [node];
        const value = (node.value ?? "").replace(COMMENT, "");
        if (/^<br\s*\/?>$/i.test(value.trim())) return [{ type: "break" }];
        if (!value.trim()) return [];
        const text = { type: "text", value };
        return [isBlock ? { type: "paragraph", children: [text] } : text];
      };
    const visit = (node: TextNode) => {
      const isBlock = ["root", "blockquote", "listItem", "footnoteDefinition"].includes(node.type);
      if (node.children) node.children = node.children.flatMap(change(isBlock));
      for (const child of node.children ?? []) visit(child);
    };
    visit(tree);
  };
}

export function remarkReferences() {
  return (tree: TextNode) =>
    rewrite(tree, (node) =>
      node.type === "text" && node.value !== undefined ? withReferences(node) : [node],
    );
}
