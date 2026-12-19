import { Link } from 'react-router-dom';

/**
 * Lightweight markdown renderer used for job descriptions and MuviDB Journal articles.
 * Supports headings (##, ###), blockquotes (>), bullet lists (-/*), paragraphs,
 * **bold**, *italic*, and [label](url) links without adding a heavy dependency.
 */
export default function MarkdownBody({ source = '' }) {
  const blocks = parseBlocks(String(source || '').replace(/\r\n/g, '\n').trim());

  return (
    <div className="space-y-5 text-base md:text-lg text-text-muted leading-relaxed">
      {blocks.map((block, i) => {
        if (block.type === 'h2') {
          return (
            <h2 key={i} className="text-2xl md:text-3xl font-heading font-bold text-text-primary pt-5">
              {inline(block.text)}
            </h2>
          );
        }
        if (block.type === 'h3') {
          return (
            <h3 key={i} className="text-xl md:text-2xl font-heading font-bold text-text-primary pt-3">
              {inline(block.text)}
            </h3>
          );
        }
        if (block.type === 'blockquote') {
          return (
            <blockquote
              key={i}
              className="border-l-4 border-primary pl-5 py-1 my-4 italic text-text-primary/90 bg-surface-elevated/40 rounded-r-lg"
            >
              {inline(block.text)}
            </blockquote>
          );
        }
        if (block.type === 'ul') {
          return (
            <ul key={i} className="list-disc pl-6 space-y-2">
              {block.items.map((item, j) => (
                <li key={j}>{inline(item)}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={i}>{inline(block.text)}</p>
        );
      })}
    </div>
  );
}

const INLINE_TOKEN_RE = /(\[[^\]]+\]\([^)\s]+\)|\*\*[^*]+\*\*|\*[^*\n]+\*)/g;

function inline(text) {
  const parts = String(text).split(INLINE_TOKEN_RE);
  return parts.map((part, i) => {
    if (!part) return null;

    // [label](href)
    if (part.startsWith('[') && part.endsWith(')')) {
      const m = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
      if (m) {
        const [, label, href] = m;
        if (href.startsWith('/') && !href.startsWith('//')) {
          return (
            <Link
              key={i}
              to={href}
              className="text-primary font-medium underline decoration-primary/40 underline-offset-2 hover:decoration-primary transition-colors"
            >
              {label}
            </Link>
          );
        }
        if (/^https?:\/\//i.test(href)) {
          return (
            <a
              key={i}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary font-medium underline decoration-primary/40 underline-offset-2 hover:decoration-primary transition-colors"
            >
              {label}
            </a>
          );
        }
        return <span key={i}>{label}</span>;
      }
    }

    // **bold**
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={i} className="text-text-primary font-semibold">
          {inline(part.slice(2, -2))}
        </strong>
      );
    }

    // *italic*
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={i} className="italic text-text-primary/90">
          {part.slice(1, -1)}
        </em>
      );
    }

    return <span key={i}>{part}</span>;
  });
}

function parseBlocks(md) {
  const lines = md.split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith('### ')) {
      blocks.push({ type: 'h3', text: trimmed.slice(4) });
      i += 1;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      blocks.push({ type: 'h2', text: trimmed.slice(3) });
      i += 1;
      continue;
    }
    if (trimmed.startsWith('# ')) {
      blocks.push({ type: 'h2', text: trimmed.slice(2) });
      i += 1;
      continue;
    }

    if (trimmed.startsWith('> ')) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith('> ')) {
        quoteLines.push(lines[i].trim().slice(2));
        i += 1;
      }
      blocks.push({ type: 'blockquote', text: quoteLines.join(' ') });
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Paragraph: gather consecutive non-empty, non-heading, non-list, non-quote lines
    const para = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('> ') &&
      !/^[-*]\s+/.test(lines[i].trim())
    ) {
      para.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ type: 'p', text: para.join(' ') });
  }

  return blocks;
}
