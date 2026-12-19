import { Link, useLoaderData } from 'react-router';
import { Icon } from '@iconify/react';
import MarkdownBody from '../components/MarkdownBody';

const CATEGORY_LABELS = {
  box_office: 'Box Office',
  streaming: 'Streaming',
  cinema: 'In Cinemas',
  stage: 'Stage & Theatre',
  spotlight: 'Spotlight',
  news: 'News',
};

function formatDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export default function JournalDetail() {
  const loaderData = useLoaderData();
  const post = loaderData?.post;
  const related = loaderData?.related || [];

  if (!post) {
    return (
      <div className="min-h-screen bg-background text-text-primary flex flex-col items-center justify-center px-4 text-center">
        <h1 className="text-3xl font-heading font-bold mb-2">Story not found</h1>
        <p className="text-text-muted mb-6">
          This article may have been unpublished or moved.
        </p>
        <Link
          to="/journal"
          className="px-5 py-2.5 rounded-full bg-primary text-white text-sm font-semibold hover:opacity-90 transition-opacity"
        >
          Back to Journal
        </Link>
      </div>
    );
  }

  const entities = Array.isArray(post.related_entities) ? post.related_entities.slice(0, 6) : [];
  const readingMinutes = Math.max(
    2,
    Math.round(String(post.content_markdown || '').split(/\s+/).filter(Boolean).length / 220)
  );

  return (
    <div className="min-h-screen bg-background text-text-primary">
      <article className="max-w-3xl mx-auto px-4 sm:px-6 pt-24 pb-16">
        <nav className="flex items-center gap-2 text-xs text-text-muted mb-6">
          <Link to="/" className="hover:text-text-primary transition-colors">Home</Link>
          <span>/</span>
          <Link to="/journal" className="hover:text-text-primary transition-colors">Journal</Link>
          <span>/</span>
          <span className="text-primary font-semibold">{CATEGORY_LABELS[post.category] || post.category}</span>
        </nav>

        <header className="mb-8">
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-heading font-bold tracking-tight leading-[1.12] mb-4">
            {post.title}
          </h1>
          {post.subtitle && (
            <p className="text-lg sm:text-xl text-text-muted leading-relaxed mb-5">
              {post.subtitle}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm text-text-muted border-y border-border/60 py-3">
            <span className="font-semibold text-text-primary">MuviDB Editorial</span>
            <span>•</span>
            <time dateTime={post.published_at || post.created_at}>
              {formatDate(post.published_at || post.created_at)}
            </time>
            <span>•</span>
            <span>{readingMinutes} min read</span>
          </div>
        </header>

        {post.cover_image_url && (
          <div className="mb-10 rounded-2xl overflow-hidden border border-border/60 aspect-[16/9] bg-surface">
            <img
              src={post.cover_image_url}
              alt={post.title}
              className="w-full h-full object-cover"
            />
          </div>
        )}

        <div className="prose-container">
          <MarkdownBody source={post.content_markdown} />
        </div>

        {entities.length > 0 && (
          <section className="mt-12 pt-8 border-t border-border/60">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-text-muted mb-4">
              Mentioned in this story
            </h2>
            <div className="flex flex-wrap gap-2.5">
              {entities.map((ent, idx) => (
                <Link
                  key={`${ent.type}-${ent.id || idx}`}
                  to={ent.path || '/browse'}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-surface-elevated border border-border/60 hover:border-primary/50 text-sm text-text-primary transition-colors"
                >
                  <Icon
                    icon={
                      ent.type === 'person'
                        ? 'solar:user-circle-linear'
                        : ent.type === 'play'
                          ? 'solar:masks-linear'
                          : 'solar:clapperboard-linear'
                    }
                    className="w-4 h-4 text-primary"
                  />
                  <span>{ent.title}</span>
                </Link>
              ))}
            </div>
          </section>
        )}
      </article>

      {related.length > 0 && (
        <section className="max-w-5xl mx-auto px-4 sm:px-6 pb-20 pt-8 border-t border-border/60">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-heading font-bold">More from MuviDB Journal</h2>
            <Link to="/journal" className="text-sm font-semibold text-primary hover:underline">
              View all
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            {related.map((item) => (
              <Link
                key={item.id}
                to={`/journal/${item.slug}`}
                className="group rounded-xl overflow-hidden border border-border/60 bg-surface-elevated/30 hover:border-primary/40 transition-colors p-4"
              >
                <p className="text-[11px] font-semibold uppercase tracking-wider text-primary mb-1.5">
                  {CATEGORY_LABELS[item.category] || item.category}
                </p>
                <h3 className="text-base font-heading font-bold text-text-primary group-hover:text-primary transition-colors line-clamp-2 mb-2">
                  {item.title}
                </h3>
                <p className="text-xs text-text-muted line-clamp-2">{item.excerpt}</p>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
