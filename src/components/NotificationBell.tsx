import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Bell, ExternalLink, MailOpen, Trash2, Volume2, ArrowRight,
  ArrowDownLeft, BookOpen, ShieldCheck, Receipt, Sparkles, Check, Mail, Minimize2, ClipboardList,
  Phone, Video, PhoneMissed, MessageCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { playNotificationChime, cancelOngoingSpeech } from "@/utils/audio";
import { showPushNotification } from "@/services/pushNotificationService";
import TransactionReceiptModal, { ReceiptData } from '@/components/TransactionReceiptModal';
import { parseTaskSubmissionNotification, navigateToTaskManagement } from '@/lib/taskNotificationLink';
import {
  dispatchOpenDirectChat,
  extractMissedCallContact,
  isMissedCallNotification,
} from '@/lib/callChatNavigation';
import { useWebRTCCall } from '@/contexts/CallContext';


const NotificationBell = () => {
  const { startCall, callStatus } = useWebRTCCall();
  const [notifications, setNotifications] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [userId, setUserId] = useState<string>('');
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptData | null>(null);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const lastNotifIdRef = useRef<string>('');
  const unreadCount = notifications.filter(n => !n.is_read).length;

  const playSound = useCallback(() => {
    playNotificationChime();
  }, []);

  const speakNotification = useCallback((title: string, message: string) => {
    // Graceful, non-repeating notification speech: cancel previous utterance first
    if ('speechSynthesis' in window) {
      cancelOngoingSpeech();
    }
  }, []);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        setUserId(user.id);
        fetchNotifications(user.id);
      }
    })();
  }, []);

  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel('user-notifications-bell')
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'notifications',
        filter: `user_id=eq.${userId}`,
      }, (payload) => {
        const n = payload.new as any;
        setNotifications(prev => prev.some(item => item.id === n.id) ? prev : [n, ...prev]);
        if (lastNotifIdRef.current !== n.id && n.type !== 'call' && n.type !== 'call_incoming') {
          lastNotifIdRef.current = n.id;
          showPushNotification({
            id: n.id,
            userId,
            title: n.title || 'Notification',
            body: n.message || '',
            url: n.link_url || '/',
            type: n.type || 'system',
          });
        }
      })
      .on('broadcast', { event: 'admin-notification' }, (payload: any) => {
        const n = payload?.payload;
        if (n && (!n.targetUserId || n.targetUserId === userId)) {
          setNotifications(prev => prev.some(item => item.id === n.id) ? prev : [n, ...prev]);
          if (lastNotifIdRef.current !== n.id) {
            lastNotifIdRef.current = n.id;
            showPushNotification({
              id: n.id,
              userId,
              title: n.title || '📢 Admin Announcement',
              body: n.message || '',
              url: n.link_url || '/',
              type: n.type || 'admin',
              priority: n.priority,
            });
          }
        }
      })
      .subscribe();

    const globalAdminChannel = supabase
      .channel('admin-global-broadcast')
      .on('broadcast', { event: 'admin-notification' }, (payload: any) => {
        const n = payload?.payload;
        if (n && (!n.targetUserId || n.targetUserId === userId)) {
          setNotifications(prev => prev.some(item => item.id === n.id) ? prev : [n, ...prev]);
          if (lastNotifIdRef.current !== n.id) {
            lastNotifIdRef.current = n.id;
            showPushNotification({
              id: n.id,
              userId,
              title: n.title || '📢 Admin Announcement',
              body: n.message || '',
              url: n.link_url || '/',
              type: n.type || 'admin',
              priority: n.priority,
            });
          }
        }
      })
      .subscribe();

    return () => { 
      cancelOngoingSpeech();
      supabase.removeChannel(channel); 
      supabase.removeChannel(globalAdminChannel);
    };
  }, [userId]);

  const fetchNotifications = async (uid: string) => {
    const { data } = await supabase
      .from('notifications').select('*')
      .eq('user_id', uid).order('created_at', { ascending: false }).limit(25);
    setNotifications(data || []);
  };

  const extractLink = (msg: string | null) => {
    if (!msg) return null;
    const m = msg.match(/🔗\s*(https?:\/\/\S+)/);
    return m ? m[1] : null;
  };

  const markAsRead = async (id: string) => {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: true } : n));
    await supabase.from('notifications').update({ is_read: true }).eq('id', id);
  };

  const markAsUnread = async (id: string) => {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: false } : n));
    await supabase.from('notifications').update({ is_read: false }).eq('id', id);
  };

  const markAllRead = async () => {
    if (!userId) return;
    await supabase.from('notifications').update({ is_read: true })
      .eq('user_id', userId).eq('is_read', false);
    setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
  };

  const removeNotification = async (id: string) => {
    setNotifications(prev => prev.filter(n => n.id !== id));
    await supabase.from('notifications').delete().eq('id', id);
  };

  const handleOpenReceipt = async (n: any) => {
    markAsRead(n.id);
    let amount = 0;
    let senderName = 'Sender';
    let senderHandle = '';
    let receiverName = 'You';
    let receiverHandle = '';

    const amountMatch = n.message?.match(/(\d+[\d,]*)\s*GGG credits/i) || n.message?.match(/(\d+[\d,]*)\s*credits/i);
    if (amountMatch) {
      amount = parseInt(amountMatch[1].replace(/,/g, ''), 10) || 0;
    }
    const fromMatch = n.message?.match(/from\s+([^.]+)/i);
    if (fromMatch) {
      senderName = fromMatch[1].trim();
    }

    const rawTrxId = n.nav_target?.replace('receipt:', '').trim();
    const transferId = rawTrxId || `TRX-${n.id.slice(0, 8).toUpperCase()}`;

    // Query credit_transfers record for authenticated sender info
    if (rawTrxId) {
      try {
        const { data: ct } = await supabase.from('credit_transfers').select('*').eq('id', rawTrxId).maybeSingle();
        if (ct) {
          if (ct.amount) amount = ct.amount;
          const [senderRes, recvRes] = await Promise.all([
            supabase.from('profiles').select('display_name, business_name, business_slug, referral_code').eq('user_id', ct.sender_id).maybeSingle(),
            supabase.from('profiles').select('display_name, business_name, business_slug, referral_code').eq('user_id', ct.receiver_id).maybeSingle(),
          ]);
          if (senderRes.data) {
            senderName = senderRes.data.business_name || senderRes.data.display_name || senderName;
            senderHandle = senderRes.data.business_slug ? `@${senderRes.data.business_slug}` : senderRes.data.referral_code ? `@${senderRes.data.referral_code}` : '';
          }
          if (recvRes.data) {
            receiverName = recvRes.data.business_name || recvRes.data.display_name || 'You';
            receiverHandle = recvRes.data.business_slug ? `@${recvRes.data.business_slug}` : recvRes.data.referral_code ? `@${recvRes.data.referral_code}` : '';
          }
        }
      } catch (err) {
        console.warn('Failed to load deep transfer receipt:', err);
      }
    }

    setSelectedReceipt({
      transferId,
      amount: amount || 100,
      direction: 'received',
      counterpartyName: senderName,
      senderName,
      senderHandle,
      receiverName,
      receiverHandle,
      timestamp: n.created_at,
      status: 'Settled & Verified',
    });
    setReceiptModalOpen(true);
  };

  const handleClick = (n: any) => {
    markAsRead(n.id);
    const link: string | null = n.link_url || extractLink(n.message);
    let navTarget: string | null = n.nav_target || null;

    setOpen(false);

    // Admin portal update notifications -> route straight to exact Admin Portal destination
    if (link?.startsWith('/admin') || navTarget?.startsWith('admin:')) {
      if (link && link.startsWith('/admin')) {
        window.location.assign(link);
        return;
      }
      const parts = (navTarget || '').split(':');
      const params = new URLSearchParams();
      params.set('section', parts[1] || 'admin-alerts');
      if (parts[2]) params.set('tab', parts[2]);
      if (parts[3]) params.set('id', parts[3]);
      window.location.assign(`/admin?${params.toString()}`);
      return;
    }

    // Task creator submission alert -> route straight to Creator Task Management for that task
    if (parseTaskSubmissionNotification(n).isTaskSubmission) {
      navigateToTaskManagement(n);
      return;
    }

    // Missed call notification -> direct chat with caller
    const missedContact = extractMissedCallContact(n);
    if (missedContact) {
      dispatchOpenDirectChat({
        userId: missedContact.callerId,
        name: missedContact.callerName,
        avatar: missedContact.callerAvatar,
      });
      return;
    }

    // Transfer receipt handling
    if (
      n.type === 'credit_transfer' ||
      n.type === 'credit' ||
      n.type === 'transfer_credited' ||
      navTarget?.startsWith('receipt:')
    ) {
      handleOpenReceipt(n);
      return;
    }

    // Direct navigate to this exact message on the Notifications Page & open full message
    try {
      localStorage.setItem('ggd_active_tab', 'notifications');
      localStorage.setItem('ggd_selected_notification_id', n.id);
      const url = new URL(window.location.href);
      url.searchParams.set('tab', 'notifications');
      url.searchParams.set('notificationId', n.id);
      window.history.pushState(null, '', url.toString());
    } catch {}

    if (window.location.pathname === '/') {
      window.dispatchEvent(new CustomEvent('ggd-nav', { detail: 'notifications' }));
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('ggd-open-notification-detail', { detail: n }));
      }, 50);
    } else if (window.location.pathname.startsWith('/notifications')) {
      window.dispatchEvent(new CustomEvent('ggd-open-notification-detail', { detail: n }));
    } else {
      window.location.assign(`/?tab=notifications&notificationId=${encodeURIComponent(n.id)}`);
    }
  };

  const navigateToAllNotifications = () => {
    setOpen(false);
    if (window.location.pathname === '/') {
      window.dispatchEvent(new CustomEvent('ggd-nav', { detail: 'notifications' }));
    } else {
      window.location.assign('/notifications');
    }
  };


  return (
    <div className="relative shrink-0">
      {/* Scaled down Notification Button to match user avatar */}
      <button
        type="button"
        className="relative h-8 w-8 min-[400px]:h-9 min-[400px]:w-9 sm:h-9 sm:w-9 rounded-full flex items-center justify-center transition-all duration-200 cursor-pointer
          bg-card hover:bg-muted border border-border/80 text-foreground shadow-xs shrink-0
          focus:outline-none focus:ring-2 focus:ring-orange-500"
        onClick={() => setOpen(o => !o)}
        aria-label="Open notifications"
      >
        <div className="relative flex items-center justify-center">
          <Bell className={`h-4 w-4 sm:h-4.5 sm:w-4.5 text-foreground/80 ${unreadCount > 0 ? 'text-orange-600 animate-bounce' : ''}`} strokeWidth={2.2} />
          {unreadCount > 0 && (
            <span className="absolute -top-1.5 -right-2 h-4 min-w-[16px] px-1 bg-red-600 text-white text-[9px] rounded-full flex items-center justify-center font-black ring-2 ring-card shadow-xs tabular-nums">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </div>
      </button>


      {/* Popover Dropdown */}
      {open && (
        <>
          <div className="fixed inset-0 bg-black/35 z-40 sm:hidden backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div className="fixed sm:absolute right-2 sm:right-0 left-2 sm:left-auto top-16 sm:top-12 sm:w-[420px] z-50 max-h-[80vh] flex flex-col rounded-3xl border border-neutral-200/90 dark:border-neutral-800 bg-card shadow-[0_20px_50px_rgba(0,0,0,0.25),0_8px_16px_rgba(0,0,0,0.1)] overflow-hidden animate-in fade-in-50 zoom-in-95 duration-150">
            {/* Header */}
            <div className="p-4 border-b border-border/70 flex items-center justify-between bg-gradient-to-r from-neutral-50 to-neutral-100 dark:from-neutral-900 dark:to-neutral-850">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-xl bg-orange-500/15 text-orange-600 flex items-center justify-center font-bold">
                  <Bell className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-black text-sm text-foreground tracking-tight">Notifications</h3>
                  <p className="text-[10px] text-muted-foreground font-medium">
                    {unreadCount > 0 ? `${unreadCount} unread update${unreadCount > 1 ? 's' : ''}` : 'All caught up'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-1.5 text-muted-foreground hover:text-foreground rounded-lg hover:bg-muted/80 transition-colors"
                  title="Minimize notification popup"
                >
                  <Minimize2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={playSound}
                  className="p-1.5 text-muted-foreground hover:text-foreground rounded-lg hover:bg-muted/80 transition-colors"
                  title="Test notification sound chime"
                >
                  <Volume2 className="h-4 w-4" />
                </button>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="text-xs text-orange-600 hover:text-orange-700 font-bold flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-orange-50 dark:hover:bg-orange-950/30 transition-colors"
                  >
                    <MailOpen className="h-3.5 w-3.5" /> Mark all read
                  </button>
                )}
              </div>
            </div>

            {/* Notification items */}
            <div className="flex-1 overflow-y-auto divide-y divide-border/50 max-h-[50vh]">
              {notifications.length === 0 ? (
                <div className="py-14 px-6 text-center text-sm text-muted-foreground space-y-2">
                  <div className="h-12 w-12 rounded-2xl bg-muted/60 text-muted-foreground flex items-center justify-center mx-auto">
                    <Bell className="h-6 w-6 opacity-40" />
                  </div>
                  <p className="font-bold text-foreground text-sm">No notifications yet</p>
                  <p className="text-xs text-muted-foreground max-w-xs mx-auto">
                    Incoming transfers, guide completions, tasks, and system alerts will show here.
                  </p>
                </div>
              ) : (
                notifications.map(n => {
                  const link = n.link_url || extractLink(n.message);
                  const isTaskSubmission = parseTaskSubmissionNotification(n).isTaskSubmission;
                  const isTransfer =
                    !isTaskSubmission &&
                    (n.type === 'credit_transfer' ||
                    n.type === 'credit' ||
                    n.type === 'transfer_credited' ||
                    n.title?.toLowerCase().includes('credit'));

                  const isMissedCall = isMissedCallNotification(n);
                  const missedContact = isMissedCall ? extractMissedCallContact(n) : null;

                  const isGuide =
                    !isTaskSubmission &&
                    !isMissedCall &&
                    (n.type === 'guide_step_completion' ||
                    n.title?.toLowerCase().includes('guide') ||
                    n.nav_target?.toLowerCase().includes('guide'));

                  return (
                    <div
                      key={n.id}
                      className={`p-3.5 transition-colors relative group ${
                        !n.is_read
                          ? 'bg-gradient-to-r from-orange-50/90 via-card to-card dark:from-orange-950/25 dark:via-card dark:to-card'
                          : 'hover:bg-muted/40'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        {/* Icon */}
                        <div
                          className={`h-9 w-9 rounded-xl flex items-center justify-center flex-shrink-0 mt-0.5 shadow-sm ${
                            isMissedCall
                              ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                              : isTaskSubmission
                              ? 'bg-orange-500/20 text-orange-500'
                              : isTransfer
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : isGuide
                              ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                              : 'bg-orange-500/15 text-orange-600 dark:text-orange-400'
                          }`}
                        >
                          {isMissedCall ? (
                            <PhoneMissed className="h-4 w-4" />
                          ) : isTaskSubmission ? (
                            <ClipboardList className="h-4 w-4" />
                          ) : isTransfer ? (
                            <ArrowDownLeft className="h-4 w-4" />
                          ) : isGuide ? (
                            <BookOpen className="h-4 w-4" />
                          ) : (
                            <Bell className="h-4 w-4" />
                          )}
                        </div>

                        {/* Text */}
                        <div
                          className="flex-1 min-w-0 cursor-pointer"
                          onClick={() => handleClick(n)}
                        >
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {!n.is_read ? (
                              <Badge className="bg-orange-500 text-white border-0 text-[9px] font-black px-1.5 py-0 flex items-center gap-1">
                                <span className="h-1 w-1 rounded-full bg-white animate-pulse" />
                                NEW
                              </Badge>
                            ) : (
                              <Badge className="bg-muted text-muted-foreground border-border/60 text-[9px] font-bold px-1.5 py-0 flex items-center gap-0.5">
                                <Check className="h-2.5 w-2.5 text-emerald-500" />
                                SEEN
                              </Badge>
                            )}
                            <h4 className={`text-xs sm:text-sm leading-tight ${!n.is_read ? 'font-black text-foreground' : 'font-semibold text-foreground/80'}`}>
                              {n.title}
                            </h4>
                            {isMissedCall && (
                              <Badge className="bg-red-500/15 text-red-600 dark:text-red-300 border-none text-[9px] font-black px-1.5 py-0">
                                Missed Call
                              </Badge>
                            )}
                            {isTaskSubmission && (
                              <Badge className="bg-orange-500/15 text-orange-600 dark:text-orange-300 border-none text-[9px] font-black px-1.5 py-0">
                                📋 Submission
                              </Badge>
                            )}
                            {isTransfer && (
                              <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-none text-[9px] font-black px-1.5 py-0">
                                💰 Money
                              </Badge>
                            )}
                            {isGuide && (
                              <Badge className="bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-none text-[9px] font-black px-1.5 py-0">
                                📘 Guide
                              </Badge>
                            )}
                          </div>

                          {n.message && (
                            <p className="text-xs text-muted-foreground mt-1 leading-relaxed whitespace-pre-wrap break-words">
                              {n.message.replace(/\n*🔗\s*https?:\/\/\S+/g, '').trim()}
                            </p>
                          )}

                          <div className="flex items-center gap-2 mt-2 flex-wrap">
                            <span className="text-[10px] text-muted-foreground font-medium">
                              {new Date(n.created_at).toLocaleString(undefined, {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>

                            {isMissedCall && missedContact && (
                              <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={callStatus !== 'idle'}
                                  onClick={() => {
                                    markAsRead(n.id);
                                    setOpen(false);
                                    startCall({
                                      calleeId: missedContact.callerId,
                                      calleeName: missedContact.callerName,
                                      calleeAvatar: missedContact.callerAvatar,
                                      callType: missedContact.callType,
                                    });
                                  }}
                                  className="h-7 rounded-lg px-2.5 text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                                >
                                  {missedContact.callType === 'video' ? (
                                    <Video className="h-3 w-3" />
                                  ) : (
                                    <Phone className="h-3 w-3" />
                                  )}
                                  Call Back
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() => {
                                    markAsRead(n.id);
                                    setOpen(false);
                                    dispatchOpenDirectChat({
                                      userId: missedContact.callerId,
                                      name: missedContact.callerName,
                                      avatar: missedContact.callerAvatar,
                                    });
                                  }}
                                  className="h-7 rounded-lg px-2.5 text-[11px] font-bold bg-orange-600 hover:bg-orange-700 text-white gap-1"
                                >
                                  <MessageCircle className="h-3 w-3" />
                                  Chat
                                </Button>
                              </div>
                            )}

                            {isTaskSubmission && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-orange-500 hover:underline">
                                <ClipboardList className="h-3 w-3" /> Manage Task &amp; Review <ArrowRight className="h-3 w-3" />
                              </span>
                            )}

                            {isTransfer && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 hover:underline">
                                <Receipt className="h-3 w-3" /> View Receipt
                              </span>
                            )}

                            {isGuide && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:underline">
                                <BookOpen className="h-3 w-3" /> Go to Guide
                              </span>
                            )}

                            {!isMissedCall && !isTaskSubmission && !isTransfer && !isGuide && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-orange-600 hover:underline">
                                Read full message <ArrowRight className="h-3 w-3" />
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Actions: Mark read/unread & Delete */}
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (n.is_read) markAsUnread(n.id);
                              else markAsRead(n.id);
                            }}
                            className="text-muted-foreground hover:text-foreground p-1 rounded-lg hover:bg-muted/60 transition-colors opacity-70 hover:opacity-100"
                            title={n.is_read ? 'Mark unread' : 'Mark seen'}
                            aria-label={n.is_read ? 'Mark unread' : 'Mark seen'}
                          >
                            {n.is_read ? <Mail className="h-3.5 w-3.5 text-orange-500" /> : <Check className="h-3.5 w-3.5 text-emerald-500" />}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeNotification(n.id);
                            }}
                            className="text-muted-foreground hover:text-destructive p-1 rounded-lg hover:bg-muted/60 transition-colors opacity-60 hover:opacity-100"
                            aria-label="Delete notification"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer with Dedicated Page Button */}
            <div className="p-3 border-t border-border/70 bg-gradient-to-r from-neutral-50 to-neutral-100 dark:from-neutral-900 dark:to-neutral-850">
              <Button
                variant="outline"
                onClick={navigateToAllNotifications}
                className="w-full h-10 rounded-xl text-xs font-bold bg-background hover:bg-muted text-foreground border-border/80 shadow-sm justify-center gap-2 group"
              >
                <span>View All Notifications Page</span>
                <ArrowRight className="h-3.5 w-3.5 text-orange-500 group-hover:translate-x-0.5 transition-transform" />
              </Button>
            </div>
          </div>
        </>
      )}

      {/* Transaction Receipt Modal */}
      <TransactionReceiptModal
        open={receiptModalOpen}
        onOpenChange={setReceiptModalOpen}
        receipt={selectedReceipt}
      />
    </div>
  );
};

export default NotificationBell;
