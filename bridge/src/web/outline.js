// What a file is made of: its functions, classes and headings with their lines, found line by line. Close enough to jump by; it is no parser.
const NAME = '([A-Za-z_$][\\w$]*)';
const JS = [
  new RegExp(`^(\\s*)(?:export\\s+)?(?:default\\s+)?(?:async\\s+)?function\\s*\\*?\\s*${NAME}`),
  new RegExp(`^(\\s*)(?:export\\s+)?(?:default\\s+)?(?:abstract\\s+)?(?:class|interface|enum|type)\\s+${NAME}`),
  new RegExp(`^()(?:export\\s+)?(?:const|let|var)\\s+${NAME}\\s*(?::[^=]+)?=\\s*(?:async\\s*)?(?:function\\b|\\([^)]*\\)\\s*(?::[^=]+)?=>|[A-Za-z_$][\\w$]*\\s*=>)`),
  new RegExp(`^(\\s{2,4})(?:(?:public|private|protected|static|async|get|set|override|readonly)\\s+)*(#?[A-Za-z_$][\\w$]*)\\s*\\([^)]*\\)\\s*(?::[^{]+)?\\{\\s*$`),
];
const KINDS = {
  js: JS, mjs: JS, cjs: JS, jsx: JS, ts: JS, tsx: JS, mts: JS, vue: JS, svelte: JS,
  py: [new RegExp(`^(\\s*)(?:async\\s+)?(?:def|class)\\s+${NAME}`)],
  go: [new RegExp(`^()func\\s+(?:\\([^)]*\\)\\s*)?${NAME}`), new RegExp(`^()type\\s+${NAME}`)],
  rs: [new RegExp(`^(\\s*)(?:pub(?:\\([^)]*\\))?\\s+)?(?:async\\s+)?(?:unsafe\\s+)?(?:fn|struct|enum|trait|mod)\\s+${NAME}`), /^()impl(?:<[^>]*>)?\s+([\w:<>, ]+?)\s*(?:where\b.*)?\{/],
  rb: [/^(\s*)(?:def|class|module)\s+([\w.?!:]+)/],
  php: [new RegExp(`^(\\s*)(?:(?:public|private|protected|static|abstract|final)\\s+)*(?:function|class|interface|trait)\\s+${NAME}`)],
  swift: [new RegExp(`^(\\s*)(?:(?:public|private|internal|static|final|override|open)\\s+)*(?:func|class|struct|enum|protocol|extension)\\s+${NAME}`)],
  kt: [new RegExp(`^(\\s*)(?:(?:public|private|internal|protected|override|open|data|sealed|abstract|suspend|inline)\\s+)*(?:fun|class|object|interface)\\s+(?:<[^>]*>\\s*)?${NAME}`)],
  java: [/^(\s*)(?:(?:public|private|protected|static|final|abstract)\s+)*(?:class|interface|enum|record)\s+(\w+)/, /^(\s*)(?:(?:public|private|protected|static|final|abstract|synchronized)\s+)+[\w<>[\], ]+\s+(\w+)\s*\([^)]*\)?[^;]*$/],
  c: [/^()(?:[A-Za-z_][\w:<>,*& ]*[ *&])([A-Za-z_~][\w:~]*)\s*\([^;]*$/, /^(\s*)(?:struct|class|enum|namespace)\s+(\w+)[^;]*$/],
  sh: [/^(\s*)(?:function\s+)?([A-Za-z_][\w-]*)\s*\(\)\s*\{/],
  md: [/^(#{1,4})\s+(.+?)\s*#*$/],
};
Object.assign(KINDS, { cs: KINDS.java, kts: KINDS.kt, h: KINDS.c, hpp: KINDS.c, cc: KINDS.c, cpp: KINDS.c, ino: KINDS.c, pyi: KINDS.py, markdown: KINDS.md, bash: KINDS.sh });
const NOT_A_NAME = /^(?:if|for|while|switch|catch|return|else|do|with|function|new|await|constructor)$/;
const MOST = 400;

// [{line, name, depth}]: depth from 0, for the indent.
export function outline(text, ending) {
  const kinds = KINDS[String(ending).toLowerCase()];
  if (!kinds) return [];
  const heads = kinds === KINDS.md;
  const out = [];
  let fenced = false;
  for (const [i, line] of text.split('\n').entries()) {
    if (heads && /^\s*(?:```|~~~)/.test(line)) fenced = !fenced;
    if (fenced || line.length > 400) continue;
    for (const kind of kinds) {
      const m = kind.exec(line);
      if (!m || (NOT_A_NAME.test(m[2]) && m[2] !== 'constructor')) continue;
      out.push({ line: i + 1, name: m[2], depth: heads ? m[1].length - 1 : Math.min(3, Math.floor(m[1].replace(/\t/g, '  ').length / 2)) });
      break;
    }
    if (out.length >= MOST) break;
  }
  return out;
}
