import React from "react";

interface RichTextProps {
  text: string;
}

// Safely renders inline educational markup (<span dir="ltr"...>, <sub>, <sup>)
// without ever invoking dangerouslySetInnerHTML.
export const RichText: React.FC<RichTextProps> = ({ text }) => {
  const raw = String(text || "");
  if (!raw.includes("<")) {
    return <>{raw}</>;
  }

  const tokens = raw.split(/(<\/?(?:span|sub|sup)\b[^>]*>)/gi);
  const stack: Array<{ tag: string; dir?: "ltr" | "rtl"; children: React.ReactNode[] }> = [
    { tag: "root", children: [] },
  ];

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!tok) continue;
    const openMatch = tok.match(/^<(span|sub|sup)\b([^>]*)>$/i);
    const closeMatch = tok.match(/^<\/(span|sub|sup)>$/i);

    if (openMatch) {
      const tag = openMatch[1].toLowerCase();
      const attrs = openMatch[2] || "";
      const dirMatch = attrs.match(/dir\s*=\s*["']?(ltr|rtl)["']?/i);
      stack.push({
        tag,
        dir: dirMatch ? (dirMatch[1].toLowerCase() as "ltr" | "rtl") : undefined,
        children: [],
      });
    } else if (closeMatch) {
      const tag = closeMatch[1].toLowerCase();
      if (stack.length > 1 && stack[stack.length - 1].tag === tag) {
        const node = stack.pop()!;
        const key = `n-${i}`;
        let el: React.ReactNode;
        if (node.tag === "sub") {
          el = <sub key={key}>{node.children}</sub>;
        } else if (node.tag === "sup") {
          el = <sup key={key}>{node.children}</sup>;
        } else {
          el = (
            <span key={key} dir={node.dir} style={node.dir ? { unicodeBidi: "isolate" } : undefined}>
              {node.children}
            </span>
          );
        }
        stack[stack.length - 1].children.push(el);
      }
    } else {
      stack[stack.length - 1].children.push(tok);
    }
  }

  while (stack.length > 1) {
    const stray = stack.pop()!;
    stack[stack.length - 1].children.push(...stray.children);
  }

  return <>{stack[0].children}</>;
};
