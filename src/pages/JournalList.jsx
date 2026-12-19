import { Link, useLoaderData } from 'react-router';
import { useState } from 'react';
import { Icon } from '@iconify/react';

const CATEGORY_LABELS = {
  all: 'All Stories',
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
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export default function JournalList() {
  const loaderData = useLoaderData();
  const posts = loaderData?.posts || [];
  const [selectedCategory, setSelectedCategory] = useState('all');

  const filtered =
    selectedCategory === 'all'
      ? posts
      : posts.filter((p) => p.category === selectedCategory);

  const [lead, ...rest] = filtered;

  return (
    <div className="min-h-screen bg-background text-text-primary">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-24 pb-20">
        <header className="mb-10 border-b border-border/60 pb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary mb-2">
            MuviDB Journal
          </p>
          <h1 className="text-3xl sm:text-5xl font-heading font-bold tracking-tight mb-3">
            Stories, Box Office & Culture
          </h1>
          <p className="text-base sm:text-lg text-text-muted max-w-2xl">
            Fresh takes on Nigerian box office weekends, streaming releases, stage productions, and the people behind African cinema.
          </p>

          <div className="flex flex-wrap gap-2 mt-6">
            {Object.entries(CATEGORY_LABELS).map(([key, label]) => {
              const active = selectedCategory === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedCategory(key)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-primary text-white'
                      : 'bg-surface-elevated text-text-muted hover:text-text-primary border border-border/60'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </header>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-border/60 bg-surface-elevated/40 p-12 text-center">
            <Icon icon="solar:document-text-linear" className="w-10 h-10 mx-auto text-text-muted mb-3" />
            <p className="text-lg font-medium text-text-primary">No published stories here yet</p>
            <p className="text-sm text-text-muted mt-1">
              Check back soon for fresh dispatches on Nollywood and African stage.
            </p>
          </div>
        ) : (
          <div className="space-y-12">
            {lead && (
              <Link
                to={`/journal/${lead.slug}`}
                className="group grid grid-cols-1 md:grid-cols-12 gap-6 rounded-2xl overflow-hidden border border-border/60 bg-surface-elevated/40 hover:border-primary/40 transition-colors"
              >
                <div className="md:col-span-7 aspect-[16/10] bg-surface overflow-hidden">
                  {lead.cover_image_url ? (
                    <img
                      src={lead.cover_image_url}
                      alt={lead.title}
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-500"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-primary/20 to-surface-elevated">
                      <Icon icon="solar:clapperboard-open-play-bold" className="w-14 h-14 text-primary/60" />
                    </div>
                  )}
                </div>
                <div className="md:col-span-5 p-6 md:p-8 flex flex-col justify-center">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary mb-3">
                    <span>{CATEGORY_LABELS[lead.category] || lead.category}</span>
                    <span className="text-text-muted">•</span>
                    <span className="text-text-muted">{formatDate(lead.published_at || lead.created_at)}</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-heading font-bold text-text-primary group-hover:text-primary transition-colors mb-3">
                    {lead.title}
                  </h2>
                  <p className="text-sm sm:text-base text-text-muted leading-relaxed mb-5 line-clamp-3">
                    {lead.excerpt}
                  </p>
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary">
                    Read story
                    <Icon icon="solar:arrow-right-linear" className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </div>
              </Link>
            )}

            {rest.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {rest.map((post) => (
                  <Link
                    key={post.id}
                    to={`/journal/${post.slug}`}
                    className="group flex flex-col rounded-2xl overflow-hidden border border-border/60 bg-surface-elevated/30 hover:border-primary/40 transition-colors"
                  >
                    <div className="aspect-[16/10] bg-surface overflow-hidden">
                      {post.cover_image_url ? (
                        <img
                          src={post.cover_image_url}
                          alt={post.title}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-primary/15 to-surface-elevated">
                          <Icon icon="solar:document-text-bold" className="w-10 h-10 text-primary/50" />
                        </div>
                      )}
                    </div>
                    <div className="p-5 flex flex-col flex-1">
                      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-primary mb-2">
                        <span>{CATEGORY_LABELS[post.category] || post.category}</span>
                        <span className="text-text-muted">•</span>
                        <span className="text-text-muted">{formatDate(post.published_at || post.created_at)}</span>
                      </div>
                      <h3 className="text-lg font-heading font-bold text-text-primary group-hover:text-primary transition-colors mb-2 line-clamp-2">
                        {post.title}
                      </h3>
                      <p className="text-sm text-text-muted line-clamp-3 flex-1">
                        {post.excerpt}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
