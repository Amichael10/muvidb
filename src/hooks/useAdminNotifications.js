import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { authHeaders } from '../lib/apiAuth';

export function useAdminNotifications(enabled) {
  const [state, setState] = useState({
    totalCount: 0,
    cinemaCount: 0,
    claimCount: 0,
    actorCreditCount: 0,
    contributionCount: 0,
    pendingMediaCount: 0,
    marketplaceCount: 0,
    notifications: [],
    loading: Boolean(enabled),
  });

  const refresh = useCallback(async () => {
    if (!enabled || !supabase) {
      setState({
        totalCount: 0,
        cinemaCount: 0,
        claimCount: 0,
        actorCreditCount: 0,
        contributionCount: 0,
        pendingMediaCount: 0,
        marketplaceCount: 0,
        notifications: [],
        loading: false,
      });
      return;
    }

    const [
      cinemaCountResult,
      cinemaResult,
      claimCountResult,
      claimResult,
      criticClaimCountResult,
      criticClaimResult,
      actorCreditCountResult,
      contribCountResult,
      mediaCountResult,
      oppCountResult,
      eqCountResult,
    ] = await Promise.all([
      supabase.from('pending_cinema_films').select('id', { count: 'exact', head: true }).is('admin_decision', null),
      supabase.from('pending_cinema_films').select('id,title,source,last_seen_at,showtime_count').is('admin_decision', null).order('last_seen_at', { ascending: false }).limit(4),
      supabase.from('profile_claims').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('profile_claims')
        .select('id,created_at,social_platform,social_handle,verification_status,people!profile_claims_person_id_fkey(name)')
        .eq('status', 'pending').order('created_at', { ascending: false }).limit(4),
      supabase.from('critic_claims').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('critic_claims')
        .select('id,created_at,social_platform,social_handle,verification_status,critics!critic_claims_critic_id_fkey(name)')
        .eq('status', 'pending').order('created_at', { ascending: false }).limit(4),
      supabase.from('actor_credit_requests').select('id', { count: 'exact', head: true }).in('status', ['submitted', 'in_review', 'needs_information', 'auto_published']),
      supabase.from('contributions').select('id', { count: 'exact', head: true }).in('status', ['pending', 'auto_published']),
      supabase.from('person_media').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('marketplace_opportunities').select('id', { count: 'exact', head: true }).eq('moderation_status', 'pending_review'),
      supabase.from('marketplace_equipment').select('id', { count: 'exact', head: true }).eq('is_verified', false).neq('moderation_status', 'rejected'),
    ]);

    const coreError = cinemaCountResult.error || cinemaResult.error || claimCountResult.error || claimResult.error;
    if (coreError) {
      console.error('Unable to load admin notifications:', coreError);
    }

    const cinemaCount = cinemaCountResult.count ?? 0;
    const actorClaimCount = claimCountResult.count ?? 0;
    const criticClaimCount = criticClaimCountResult.error ? 0 : (criticClaimCountResult.count ?? 0);
    const claimCount = actorClaimCount + criticClaimCount;
    const actorCreditCount = actorCreditCountResult.error ? 0 : (actorCreditCountResult.count ?? 0);
    const pendingContribs = contribCountResult.error ? 0 : (contribCountResult.count ?? 0);
    const pendingMediaCount = mediaCountResult.error ? 0 : (mediaCountResult.count ?? 0);
    const contributionCount = pendingContribs + pendingMediaCount;
    const marketplaceCount =
      (oppCountResult.error ? 0 : (oppCountResult.count ?? 0)) +
      (eqCountResult.error ? 0 : (eqCountResult.count ?? 0));

    const notifications = [
      ...(claimResult.data || []).map((item) => ({
        id: `claim-${item.id}`,
        type: 'actor_claim',
        title: item.people?.name || 'Actor profile claim',
        detail: `${item.social_handle} on ${item.social_platform}`,
        time: item.created_at,
        href: '/admin/claims',
      })),
      ...(criticClaimResult.data || []).map((item) => ({
        id: `critic-claim-${item.id}`,
        type: 'critic_claim',
        title: item.critics?.name || 'Critic claim',
        detail: `${item.social_handle} on ${item.social_platform}`,
        time: item.created_at,
        href: '/admin/claims',
      })),
      ...(cinemaResult.data || []).map((item) => ({
        id: `cinema-${item.id}`,
        type: 'cinema',
        title: item.title,
        detail: item.source?.replace(/[_-]+/g, ' ') || 'Cinema scraper',
        badge: item.showtime_count || 0,
        time: item.last_seen_at,
        href: '/admin/cinema-films',
      })),
    ].sort((a, b) => new Date(b.time || 0) - new Date(a.time || 0)).slice(0, 6);

    const totalCount = cinemaCount + claimCount + actorCreditCount + contributionCount + marketplaceCount;
    setState({
      totalCount,
      cinemaCount,
      claimCount,
      actorCreditCount,
      contributionCount,
      pendingMediaCount,
      marketplaceCount,
      notifications,
      loading: false,
    });
  }, [enabled]);

  useEffect(() => {
    refresh();
    if (!enabled || !supabase) return undefined;

    const channelName = `admin-dashboard-notifications-${Math.random().toString(36).slice(2, 8)}`;
    const channel = supabase
      .channel(channelName)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pending_cinema_films' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profile_claims' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'critic_claims' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'actor_credit_requests' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'contributions' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'person_media' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'marketplace_opportunities' }, refresh)
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [enabled, refresh]);

  useEffect(() => {
    if (!enabled) return;
    void authHeaders()
      .then((headers) => fetch('/api/actor-claims', {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'notify-pending-claims' }),
      }))
      .catch((error) => console.warn('Unable to retry pending claim alerts:', error));
  }, [enabled]);

  return { ...state, refresh };
}
