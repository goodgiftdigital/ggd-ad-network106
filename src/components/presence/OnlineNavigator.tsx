import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Radio,
  Search,
  MessageCircle,
  User,
  RefreshCw,
  MapPin,
  Store,
  Eye,
  EyeOff,
  Users,
  Settings,
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { usePresence } from '@/contexts/PresenceContext';
import { OnlineStatusDot, OnlineStatusPill } from '@/components/presence/OnlineStatusBadge';
import { CallButton } from '@/components/call/CallButton';
import { dispatchOpenDirectChat } from '@/lib/callChatNavigation';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { toast } from 'sonner';

interface NavigatorMember {
  user_id: string;
  display_name: string;
  business_name?: string | null;
  avatar_url?: string | null;
  business_category?: string | null;
  state?: string | null;
}

interface OnlineNavigatorPanelProps {
  compact?: boolean;
  onClose?: () => void;
  onChatWithUser?: (targetId: string, targetName: string, targetAvatar?: string) => void;
  onOpenSettings?: () => void;
}

export const OnlineNavigatorPanel: React.FC<OnlineNavigatorPanelProps> = ({
  compact = false,
  onClose,
  onChatWithUser,
  onOpenSettings,
}) => {
  const {
    currentUserId,
    myVisibility,
    isSelfOnline,
    savingVisibility,
    onlineUserIds,
    onlineCount,
    isUserOnline,
    setMyVisibility,
    refreshPresence,
  } = usePresence();

  const [members, setMembers] = useState<NavigatorMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'online' | 'all' | 'offline'>('online');

  const loadMembers = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await supabase
        .from('profiles')
        .select('user_id, display_name, business_name, avatar_url, business_category, state')
        .order('updated_at', { ascending: false })
        .limit(120);

      const list: NavigatorMember[] = (data || [])
        .filter((row: any) => row?.user_id)
        .map((row: any) => ({
          user_id: row.user_id,
          display_name: row.business_name || row.display_name || 'GGD Member',
          business_name: row.business_name,
          avatar_url: row.avatar_url,
          business_category: row.business_category,
          state: row.state,
        }));

      setMembers(list);
    } catch {
      // Non-blocking
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMembers();
    void refreshPresence();
  }, [loadMembers, refreshPresence]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([refreshPresence(), loadMembers()]);
    } finally {
      setRefreshing(false);
    }
  };

  const handleToggleSelfVisibility = async (checked: boolean) => {
    const next = checked ? 'online' : 'offline';
    const ok = await setMyVisibility(next);
    if (ok) {
      toast.success(
        checked
          ? 'You are now Online — other members can see you are available.'
          : 'You are now Offline — you appear offline to other members.'
      );
    } else {
      toast.error('Could not update online visibility setting.');
    }
  };

  const handleOpenChat = (member: NavigatorMember) => {
    const name = member.business_name || member.display_name || 'Member';
    const avatar = member.avatar_url || undefined;
    if (onChatWithUser) {
      onChatWithUser(member.user_id, name, avatar);
    } else {
      dispatchOpenDirectChat({
        userId: member.user_id,
        name,
        avatar,
      });
    }
    if (onClose) onClose();
  };

  const otherMembers = useMemo(() => {
    const map = new Map<string, NavigatorMember>();
    for (const m of members) {
      if (m.user_id !== currentUserId) {
        map.set(m.user_id, m);
      }
    }
    // Include any online userId present in realtime presence even if not in the top 120 recent profiles
    for (const uid of onlineUserIds) {
      if (uid && uid !== currentUserId && !map.has(uid)) {
        map.set(uid, {
          user_id: uid,
          display_name: 'GGD Member',
        });
      }
    }
    const arr = Array.from(map.values());
    arr.sort((a, b) => {
      const aOnline = isUserOnline(a.user_id) ? 1 : 0;
      const bOnline = isUserOnline(b.user_id) ? 1 : 0;
      if (aOnline !== bOnline) return bOnline - aOnline;
      return (a.display_name || '').localeCompare(b.display_name || '');
    });
    return arr;
  }, [members, currentUserId, onlineUserIds, isUserOnline]);

  const onlineMembers = useMemo(
    () => otherMembers.filter((m) => isUserOnline(m.user_id)),
    [otherMembers, isUserOnline]
  );

  const offlineMembers = useMemo(
    () => otherMembers.filter((m) => !isUserOnline(m.user_id)),
    [otherMembers, isUserOnline]
  );

  const visibleMembers = useMemo(() => {
    const pool =
      filter === 'online'
        ? onlineMembers
        : filter === 'offline'
        ? offlineMembers
        : otherMembers;

    const q = search.trim().toLowerCase();
    if (!q) return pool;
    return pool.filter(
      (m) =>
        m.display_name.toLowerCase().includes(q) ||
        (m.business_name && m.business_name.toLowerCase().includes(q)) ||
        (m.business_category && m.business_category.toLowerCase().includes(q)) ||
        (m.state && m.state.toLowerCase().includes(q))
    );
  }, [filter, onlineMembers, offlineMembers, otherMembers, search]);

  return (
    <div className="space-y-3 min-w-0">
      {/* Your Live Online / Offline Status Card */}
      <Card className="border border-emerald-500/25 inbox-card-3d rounded-2xl overflow-hidden">
        <CardContent className={`${compact ? 'p-3' : 'p-4'} space-y-3`}>
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
                  isSelfOnline
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                {isSelfOnline ? <Eye className="h-5 w-5" /> : <EyeOff className="h-5 w-5" />}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-black tracking-tight">Online Navigator</h3>
                  <OnlineStatusPill online={isSelfOnline} size="sm" />
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {myVisibility === 'online'
                    ? 'Your status is Online (default). Others can see when you are active.'
                    : 'You set your status to Offline. Other members see you as Offline.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="flex items-center gap-2 rounded-xl border border-border/70 bg-muted/40 px-2.5 py-1.5">
                <span className="text-[11px] font-bold">
                  {myVisibility === 'online' ? 'Online' : 'Offline'}
                </span>
                <Switch
                  aria-label="Toggle your Online or Offline visibility"
                  checked={myVisibility === 'online'}
                  disabled={savingVisibility}
                  onCheckedChange={handleToggleSelfVisibility}
                />
              </div>

              <Button
                type="button"
                size="icon"
                variant="outline"
                onClick={handleRefresh}
                disabled={refreshing}
                className="h-9 w-9 rounded-xl"
                title="Refresh Online Navigator"
                aria-label="Refresh Online Navigator"
              >
                <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              </Button>

              {onOpenSettings && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    onOpenSettings();
                    if (onClose) onClose();
                  }}
                  className="h-9 px-2.5 rounded-xl text-xs font-semibold gap-1"
                >
                  <Settings className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Settings</span>
                </Button>
              )}
            </div>
          </div>

          {/* Search & Filter Tabs */}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search online members, businesses, or state..."
                className="pl-9 h-10 rounded-xl text-xs"
              />
            </div>

            <Tabs value={filter} onValueChange={(v) => setFilter(v as any)} className="shrink-0">
              <TabsList className="grid grid-cols-3 h-10 p-1 rounded-xl bg-muted/70 w-full sm:w-auto">
                <TabsTrigger value="online" className="text-xs font-bold px-2.5 rounded-lg gap-1">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  <span>Online ({onlineMembers.length})</span>
                </TabsTrigger>
                <TabsTrigger value="all" className="text-xs font-bold px-2.5 rounded-lg">
                  All ({otherMembers.length})
                </TabsTrigger>
                <TabsTrigger value="offline" className="text-xs font-bold px-2.5 rounded-lg">
                  Offline ({offlineMembers.length})
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        </CardContent>
      </Card>

      {/* Live Status Strip */}
      <div className="flex items-center justify-between px-1 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1.5 font-semibold">
          <Radio className="h-3.5 w-3.5 text-emerald-500 animate-pulse" />
          {onlineCount} active user{onlineCount === 1 ? '' : 's'} online right now
        </span>
        <span>Real-time presence</span>
      </div>

      {/* Members Directory */}
      <div className="space-y-1.5 max-h-[60vh] overflow-y-auto pr-0.5">
        {loading ? (
          <div className="py-10 text-center text-xs text-muted-foreground inbox-card-3d rounded-2xl">
            <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2 text-emerald-500" />
            Checking who is online...
          </div>
        ) : visibleMembers.length === 0 ? (
          <div className="py-10 text-center space-y-2 inbox-card-3d rounded-2xl px-4">
            <Users className="h-8 w-8 mx-auto text-muted-foreground/40" />
            <p className="text-xs font-bold text-foreground">
              {filter === 'online'
                ? 'No other members are online right now'
                : 'No matching members found'}
            </p>
            <p className="text-[11px] text-muted-foreground max-w-xs mx-auto">
              {filter === 'online'
                ? 'Switch to All to see offline members or send a direct message or missed call alert.'
                : 'Try clearing your search or switching tabs.'}
            </p>
            {filter === 'online' && otherMembers.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setFilter('all')}
                className="rounded-xl text-xs font-semibold"
              >
                Show All Members ({otherMembers.length})
              </Button>
            )}
          </div>
        ) : (
          visibleMembers.map((member) => {
            const online = isUserOnline(member.user_id);
            const displayName = member.business_name || member.display_name || 'Member';
            return (
              <div
                key={member.user_id}
                className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 p-2.5 rounded-2xl inbox-card-3d"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="relative shrink-0">
                    <Avatar className="h-10 w-10 border border-border">
                      <AvatarImage src={member.avatar_url || undefined} />
                      <AvatarFallback className="bg-orange-100 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300 text-xs font-bold">
                        {displayName.slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <OnlineStatusDot
                      online={online}
                      size="sm"
                      className="absolute -bottom-0.5 -right-0.5"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="text-xs sm:text-sm font-bold truncate">{displayName}</p>
                      <OnlineStatusPill online={online} />
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-muted-foreground mt-0.5 truncate">
                      {member.business_category && (
                        <span className="truncate">{member.business_category}</span>
                      )}
                      {member.state && (
                        <span className="inline-flex items-center gap-0.5 shrink-0">
                          <MapPin className="h-3 w-3 text-orange-500" />
                          {member.state}
                        </span>
                      )}
                      {!member.business_category && !member.state && (
                        <span>{online ? 'Available for calls & chat' : 'Currently offline'}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                  <CallButton
                    calleeId={member.user_id}
                    calleeName={displayName}
                    calleeAvatar={member.avatar_url || undefined}
                    callType="audio"
                    variant="ghost"
                    className="h-10 w-10 min-h-[40px] min-w-[40px] inbox-key-3d-emerald"
                  />
                  <CallButton
                    calleeId={member.user_id}
                    calleeName={displayName}
                    calleeAvatar={member.avatar_url || undefined}
                    callType="video"
                    variant="ghost"
                    className="h-10 w-10 min-h-[40px] min-w-[40px] inbox-key-3d-blue"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => handleOpenChat(member)}
                    className="h-10 min-h-[40px] px-3 rounded-xl inbox-key-3d-orange text-xs font-bold gap-1.5"
                    title={`Chat with ${displayName}`}
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Chat</span>
                  </Button>
                  <a
                    href={`/user/${member.user_id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-10 w-10 min-h-[40px] min-w-[40px] rounded-xl inbox-key-3d flex items-center justify-center text-orange-600"
                    title={`View ${displayName} profile`}
                    aria-label={`View ${displayName} profile`}
                  >
                    {member.business_name ? <Store className="h-4 w-4" /> : <User className="h-4 w-4" />}
                  </a>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

interface OnlineNavigatorHeaderButtonProps {
  onNavigateTab?: (tab: string) => void;
  className?: string;
}

export const OnlineNavigatorHeaderButton: React.FC<OnlineNavigatorHeaderButtonProps> = ({
  onNavigateTab,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const { isSelfOnline, onlineCount } = usePresence();

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open Online Navigator"
        title={isSelfOnline ? `Online Navigator (${onlineCount} online)` : 'Online Navigator (You are set to Offline)'}
        className={`relative flex items-center justify-center shrink-0 h-8 w-8 min-[400px]:w-auto min-[400px]:h-9 min-[400px]:gap-1.5 min-[400px]:px-2.5 rounded-full transition-all text-xs font-bold shadow-xs cursor-pointer border ${
          isSelfOnline
            ? 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
            : 'bg-muted hover:bg-muted/80 border-border text-muted-foreground'
        } ${className}`}
      >
        <span
          className={`h-2.5 w-2.5 rounded-full shrink-0 ${
            isSelfOnline ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
          }`}
        />
        <span className="hidden min-[400px]:inline font-black text-[11px] sm:text-xs">
          {isSelfOnline ? 'Online' : 'Offline'}
        </span>
        {onlineCount > 0 && (
          <span className="hidden lg:inline text-[10px] font-bold opacity-80">
            ({onlineCount})
          </span>
        )}
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl w-[95vw] max-h-[88vh] overflow-y-auto p-4 sm:p-5 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-black">
              <Radio className="h-4 w-4 text-emerald-500" />
              <span>Online Navigator</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              See who is currently online or offline, place instant voice/video calls, or switch your own visibility.
            </DialogDescription>
          </DialogHeader>

          <OnlineNavigatorPanel
            compact
            onClose={() => setOpen(false)}
            onOpenSettings={onNavigateTab ? () => onNavigateTab('profile') : undefined}
          />
        </DialogContent>
      </Dialog>
    </>
  );
};
