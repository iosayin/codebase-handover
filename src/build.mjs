import fs from 'node:fs';
import path from 'node:path';
import { createSlugger, escapeHtml, renderMarkdown, slugify } from './markdown.mjs';
import { CliError, compareStrings } from './util.mjs';

/** Order: root documents by name, then sub-folders (chapters/), with inventory.md last. */
export function orderDocuments(files) {
  const weight = (f) => (f === 'inventory.md' ? 2 : f.includes('/') ? 1 : 0);
  return [...files].sort((a, b) => weight(a) - weight(b) || compareStrings(a, b));
}

/**
 * Build a self-contained HTML page from Markdown documents.
 * docs: [{ file, text }]; options: { title, mermaid: { inline?: string, src?: string } | null }
 */
export function buildHtml(docs, options = {}) {
  const toc = [];
  const sections = [];
  const usedDocIds = new Set();
  const idByFile = new Map();
  for (const doc of docs) {
    let docId = `doc-${slugify(doc.file.replace(/\.md$/i, ''))}`;
    while (usedDocIds.has(docId)) docId += '-x';
    usedDocIds.add(docId);
    idByFile.set(doc.file, docId);
  }
  let firstH1 = null;
  for (const doc of docs) {
    const docId = idByFile.get(doc.file);
    const headings = [];
    const rendered = renderMarkdown(doc.text, {
      slugger: createSlugger(`${docId}--`),
      mermaid: !!options.mermaid,
      onHeading: (h) => headings.push(h),
    });
    const html = rewriteDocLinks(rendered, doc.file, idByFile);
    const title = (headings.find((h) => h.level === 1) || headings[0] || { text: doc.file }).text;
    if (!firstH1 && headings.some((h) => h.level === 1)) firstH1 = title;
    toc.push({ docId, title, file: doc.file, headings: headings.filter((h) => h.level >= 2 && h.level <= 3) });
    sections.push(`<section class="doc" id="${escapeHtml(docId)}" data-file="${escapeHtml(doc.file)}">\n<p class="doc-file">${escapeHtml(doc.file)}</p>\n${html}\n</section>`);
  }
  const pageTitle = options.title || firstH1 || 'Handover guide';
  const nav = toc
    .map((t) => {
      const sub = t.headings.length
        ? `<ul>${t.headings.map((h) => `<li class="l${h.level}"><a href="#${escapeHtml(h.id)}">${escapeHtml(h.text)}</a></li>`).join('')}</ul>`
        : '';
      return `<li><a class="doc-link" href="#${escapeHtml(t.docId)}">${escapeHtml(t.title)}</a>${sub}</li>`;
    })
    .join('\n');

  let mermaidTag = '';
  if (options.mermaid) {
    const init = `<script>(function(){var d=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches;if(window.mermaid){window.mermaid.initialize({startOnLoad:true,theme:d?'dark':'default',securityLevel:'strict'});}})();</script>`;
    if (options.mermaid.src) mermaidTag = `<script src="${escapeHtml(options.mermaid.src)}"></script>\n${init}`;
    else mermaidTag = `<script>${String(options.mermaid.inline).replace(/<\/script/gi, '<\\/script')}</script>\n${init}`;
  }

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="codebase-handover">
<title>${escapeHtml(pageTitle)}</title>
<style>${CSS}</style>
</head>
<body>
<header class="top">
  <button class="menu" type="button" aria-controls="toc" aria-expanded="false">Contents</button>
  <span class="title">${escapeHtml(pageTitle)}</span>
  <input id="q" type="search" placeholder="Search" aria-label="Search the guide" autocomplete="off">
</header>
<div class="layout">
<nav id="toc" aria-label="Contents"><ul>
${nav}
</ul></nav>
<main>
<div id="results" hidden></div>
${sections.join('\n')}
</main>
</div>
<script>${JS}</script>
${mermaidTag}
</body>
</html>
`;
}

/** Point relative links to other bundled Markdown files at their section in the page. */
export function rewriteDocLinks(html, fromFile, idByFile) {
  const dir = path.posix.dirname(fromFile);
  return html.replace(/href="([^"#:?]+\.md)(?:#[^"]*)?"/gi, (whole, target) => {
    const resolved = path.posix.normalize(path.posix.join(dir, target.replace(/&amp;/g, '&')));
    const id = idByFile.get(resolved);
    return id ? `href="#${escapeHtml(id)}"` : whole;
  });
}

export function readMermaidOption(value, baseDir = process.cwd()) {
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return { src: value };
  const file = path.resolve(baseDir, value);
  try {
    return { inline: fs.readFileSync(file, 'utf8') };
  } catch {
    throw new CliError(`Cannot read --mermaid script: ${value}`);
  }
}

const CSS = `
:root{--bg:#fbfbfa;--fg:#1d1f21;--muted:#5f6368;--line:#e2e2df;--accent:#1f6feb;--code:#f1f1ee;--mark:#fff3b0;--side:#f4f4f1}
@media (prefers-color-scheme: dark){:root{--bg:#121416;--fg:#e6e6e3;--muted:#a0a4a8;--line:#2c3034;--accent:#6ea8fe;--code:#1d2124;--mark:#5c4b00;--side:#171a1d}}
*{box-sizing:border-box}
html{scroll-padding-top:64px}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:var(--accent)}
.top{position:sticky;top:0;z-index:5;display:flex;gap:12px;align-items:center;padding:10px 16px;background:var(--bg);border-bottom:1px solid var(--line)}
.top .title{font-weight:600;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.top input{width:min(320px,45vw);padding:6px 10px;border:1px solid var(--line);border-radius:6px;background:var(--bg);color:var(--fg);font:inherit}
.menu{display:none;padding:6px 10px;border:1px solid var(--line);border-radius:6px;background:var(--side);color:var(--fg);font:inherit}
.layout{display:grid;grid-template-columns:290px minmax(0,1fr)}
nav{position:sticky;top:53px;align-self:start;max-height:calc(100vh - 53px);overflow:auto;padding:16px;border-right:1px solid var(--line);background:var(--side);font-size:14px}
nav ul{list-style:none;margin:0;padding:0}
nav li{margin:4px 0}
nav ul ul{margin:2px 0 8px 10px}
nav li.l3{margin-left:12px}
nav a{text-decoration:none;color:var(--fg)}
nav a.doc-link{font-weight:600}
nav a:hover{color:var(--accent)}
main{padding:24px clamp(16px,4vw,48px) 80px;max-width:980px;min-width:0}
.doc{padding-bottom:32px;margin-bottom:32px;border-bottom:1px solid var(--line)}
.doc-file{margin:0;color:var(--muted);font:12px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
h1,h2,h3,h4{line-height:1.25;margin:1.4em 0 .5em}
h1{font-size:1.8em;margin-top:.3em}
code,pre{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.9em}
code{background:var(--code);padding:.1em .3em;border-radius:4px;overflow-wrap:anywhere}
pre{background:var(--code);padding:12px 14px;border-radius:6px;overflow:auto}
pre code{background:none;padding:0;overflow-wrap:normal}
pre.mermaid{background:none;text-align:center}
blockquote{margin:1em 0;padding:.2em 1em;border-left:4px solid var(--line);color:var(--muted)}
.table-wrap{overflow-x:auto;margin:1em 0}
table{border-collapse:collapse;min-width:50%}
th,td{border:1px solid var(--line);padding:6px 10px;vertical-align:top}
th{background:var(--side);text-align:left}
hr{border:0;border-top:1px solid var(--line)}
#results{margin-bottom:24px;padding:12px 16px;border:1px solid var(--line);border-radius:8px;background:var(--side)}
#results ol{margin:8px 0 0;padding-left:20px}
#results li{margin:6px 0}
#results small{display:block;color:var(--muted)}
.hit{background:var(--mark);transition:background 1.5s}
@media (max-width:860px){
  .layout{display:block}
  .menu{display:inline-block}
  nav{display:none;position:static;max-height:none;border-right:0;border-bottom:1px solid var(--line)}
  nav.open{display:block}
  .top{flex-wrap:wrap}
  .top input{width:100%;order:3}
}
@media print{.top,nav,#results{display:none}.layout{display:block}}
`;

const JS = `
(function(){
  var toc=document.getElementById('toc');
  var menu=document.querySelector('.menu');
  menu.addEventListener('click',function(){var o=toc.classList.toggle('open');menu.setAttribute('aria-expanded',o?'true':'false');});
  toc.addEventListener('click',function(e){if(e.target.tagName==='A'&&window.innerWidth<=860){toc.classList.remove('open');menu.setAttribute('aria-expanded','false');}});
  var blocks=[].slice.call(document.querySelectorAll('.doc h1,.doc h2,.doc h3,.doc h4,.doc p,.doc li,.doc td,.doc pre,.doc blockquote'));
  var index=blocks.map(function(el,i){if(!el.id)el.id='b-'+i;var doc=el.closest('.doc');var h=doc.querySelector('h1,h2');return{el:el,text:el.textContent,low:el.textContent.toLowerCase(),doc:h?h.textContent:doc.getAttribute('data-file')};});
  var input=document.getElementById('q');
  var box=document.getElementById('results');
  var timer=null;
  function run(){
    var q=input.value.trim().toLowerCase();
    box.textContent='';
    if(q.length<2){box.hidden=true;return;}
    var hits=index.filter(function(x){return x.low.indexOf(q)!==-1;});
    var head=document.createElement('strong');
    head.textContent=hits.length+' match'+(hits.length===1?'':'es')+(hits.length>100?' (first 100 shown)':'');
    box.appendChild(head);
    var ol=document.createElement('ol');
    hits.slice(0,100).forEach(function(x){
      var li=document.createElement('li');
      var a=document.createElement('a');
      a.href='#'+x.el.id;
      var at=x.low.indexOf(q);var s=Math.max(0,at-60);
      a.textContent=(s>0?'\\u2026':'')+x.text.slice(s,at+q.length+80).replace(/\\s+/g,' ')+(at+q.length+80<x.text.length?'\\u2026':'');
      a.addEventListener('click',function(){x.el.classList.add('hit');setTimeout(function(){x.el.classList.remove('hit');},1600);});
      var small=document.createElement('small');small.textContent=x.doc;
      li.appendChild(a);li.appendChild(small);ol.appendChild(li);
    });
    box.appendChild(ol);
    box.hidden=false;
  }
  input.addEventListener('input',function(){clearTimeout(timer);timer=setTimeout(run,120);});
  input.addEventListener('keydown',function(e){if(e.key==='Escape'){input.value='';run();}});
})();
`;
