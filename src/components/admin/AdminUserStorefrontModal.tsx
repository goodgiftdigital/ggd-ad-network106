import React, { useEffect, useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Store,
  Package,
  Palette,
  ShieldCheck,
  ShieldAlert,
  ExternalLink,
  Loader2,
  CheckCircle2,
  MapPin,
  Phone,
  Globe,
  MessageCircle,
  MessageSquare,
  Crown,
  Eye,
  EyeOff,
  Save,
  Search,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import {
  DEFAULT_TEMPLATE_ID,
  WEBSITE_TEMPLATES,
  getWebsiteTemplate,
} from '@/utils/websiteTemplates';
import {
  adminDirectVerifyUser,
  getUserVerificationRecord,
} from '@/services/businessVerificationEngine';
import { VerificationSubmissionRecord } from '@/types/verification';
import { BusinessVerificationBadge } from '@/components/business/BusinessVerificationBadge';

export interface AdminUserStorefrontModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  initialProfile?: {
    display_name?: string | null;
    business_name?: string | null;
    email?: string | null;
    avatar_url?: string | null;
    business_logo_url?: string | null;
    business_slug?: string | null;
    business_category?: string | null;
    business_location?: string | null;
    business_phone?: string | null;
    business_website?: string | null;
    business_description?: string | null;
    is_verified?: boolean | null;
    verification_status?: string | null;
  } | null;
  initialBusinessProfile?: any | null;
  onUpdated?: () => void;
  showOpenUserManagerLink?: boolean;
}

export const AdminUserStorefrontModal: React.FC<AdminUserStorefrontModalProps> = ({
  open,
  onOpenChange,
  userId,
  initialProfile,
  initialBusinessProfile,
  onUpdated,
  showOpenUserManagerLink = false,
}) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);

  const [activeTab, setActiveTab] = useState<'details' | 'catalog' | 'appearance' | 'verification'>('details');
  const [profile, setProfile] = useState<any>(initialProfile || null);
  const [businessProfile, setBusinessProfile] = useState<any>(initialBusinessProfile || null);
  const [categoryName, setCategoryName] = useState<string>('');
  const [listings, setListings] = useState<any[]>([]);
  const [listingSearch, setListingSearch] = useState('');
  const [listingFilter, setListingFilter] = useState<'all' | 'product' | 'service'>('all');
  const [verificationRecord, setVerificationRecord] = useState<VerificationSubmissionRecord | null>(null);
  const [templateKey, setTemplateKey] = useState<string>(DEFAULT_TEMPLATE_ID);

  // Form state for business storefront fields
  const [formState, setFormState] = useState({
    business_name: '',
    phone_number: '',
    whatsapp_link: '',
    website_link: '',
    address: '',
    description: '',
    paystack_enabled: false,
    is_directory_listed: true,
  });

  useEffect(() => {
    if (!open || !userId) return;
    let active = true;
    setConfirmRevoke(false);

    const loadStorefrontData = async () => {
      setLoading(true);
      try {
        const [profRes, bpRes, userTplRes, defaultTplRes, verifRes] = await Promise.all([
          supabase
            .from('profiles')
            .select(
              'user_id, display_name, business_name, email, avatar_url, business_logo_url, business_slug, business_category, business_location, business_phone, business_website, business_description, is_verified, verification_status'
            )
            .eq('user_id', userId)
            .maybeSingle(),
          (supabase.from('business_profiles') as any)
            .select('*')
            .eq('user_id', userId)
            .maybeSingle(),
          supabase
            .from('app_settings')
            .select('value')
            .eq('key', `biz_template_${userId}`)
            .maybeSingle(),
          supabase
            .from('app_settings')
            .select('value')
            .eq('key', 'default_business_website_template')
            .maybeSingle(),
          getUserVerificationRecord(userId),
        ]);

        if (!active) return;

        const mergedProfile = profRes.data || initialProfile || null;
        const bp = bpRes.data || initialBusinessProfile || null;

        setProfile(mergedProfile);
        setBusinessProfile(bp);
        setVerificationRecord(verifRes);
        setTemplateKey(
          userTplRes.data?.value || defaultTplRes.data?.value || DEFAULT_TEMPLATE_ID
        );

        setFormState({
          business_name:
            bp?.business_name || mergedProfile?.business_name || mergedProfile?.display_name || '',
          phone_number: bp?.phone_number || mergedProfile?.business_phone || '',
          whatsapp_link: bp?.whatsapp_link || '',
          website_link: bp?.website_link || mergedProfile?.business_website || '',
          address: bp?.address || mergedProfile?.business_location || '',
          description: bp?.description || mergedProfile?.business_description || '',
          paystack_enabled: Boolean(bp?.paystack_enabled),
          is_directory_listed: bp ? bp.is_directory_listed !== false : true,
        });

        if (bp?.category_id) {
          const { data: catData } = await (supabase.from('business_categories') as any)
            .select('name')
            .eq('id', bp.category_id)
            .maybeSingle();
          if (active) setCategoryName(catData?.name || mergedProfile?.business_category || '');
        } else {
          setCategoryName(mergedProfile?.business_category || '');
        }

        let listingQuery = (supabase.from('business_listings') as any).select('*');
        if (bp?.id) {
          listingQuery = listingQuery.or(`business_profile_id.eq.${bp.id},user_id.eq.${userId}`);
        } else {
          listingQuery = listingQuery.eq('user_id', userId);
        }
        const { data: listData } = await listingQuery
          .order('is_featured', { ascending: false })
          .order('created_at', { ascending: false });

        if (active) {
          setListings(listData || []);
        }
      } catch (err: any) {
        if (active) {
          toast.error(err?.message || 'Unable to load storefront details');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    loadStorefrontData();
    return () => {
      active = false;
    };
  }, [open, userId]);

  const effectiveName =
    formState.business_name ||
    businessProfile?.business_name ||
    profile?.business_name ||
    profile?.display_name ||
    profile?.email ||
    'Business Storefront';

  const isVerified = Boolean(
    businessProfile?.is_verified === true ||
      profile?.is_verified === true ||
      (verificationRecord &&
        verificationRecord.status === 'VERIFIED' &&
        verificationRecord.verified_badge_granted === true)
  );

  const logoUrl =
    businessProfile?.logo_url || profile?.business_logo_url || profile?.avatar_url || '';

  const storefrontPath = profile?.business_slug
    ? `/b/${profile.business_slug}`
    : `/user/${userId}`;

  const activeTemplate = getWebsiteTemplate(templateKey);

  const filteredListings = useMemo(() => {
    return listings.filter((item) => {
      if (listingFilter === 'product' && item.listing_type === 'service') return false;
      if (listingFilter === 'service' && item.listing_type !== 'service') return false;
      if (!listingSearch.trim()) return true;
      const q = listingSearch.toLowerCase();
      return (
        item.title?.toLowerCase().includes(q) ||
        item.description?.toLowerCase().includes(q)
      );
    });
  }, [listings, listingFilter, listingSearch]);

  const productCount = listings.filter((l) => l.listing_type !== 'service').length;
  const serviceCount = listings.filter((l) => l.listing_type === 'service').length;
  const activeCount = listings.filter((l) => l.is_active !== false).length;

  const handleSaveDetails = async () => {
    if (!formState.business_name.trim()) {
      toast.error('Business name is required');
      return;
    }
    setSaving(true);
    try {
      const bpPayload = {
        business_name: formState.business_name.trim(),
        phone_number: formState.phone_number.trim() || null,
        whatsapp_link: formState.whatsapp_link.trim() || null,
        website_link: formState.website_link.trim() || null,
        address: formState.address.trim() || null,
        description: formState.description.trim() || null,
        paystack_enabled: formState.paystack_enabled,
        is_directory_listed: formState.is_directory_listed,
      };

      if (businessProfile?.id) {
        const { data: updatedBp, error: bpErr } = await (
          supabase.from('business_profiles') as any
        )
          .update(bpPayload)
          .eq('id', businessProfile.id)
          .select()
          .maybeSingle();
        if (bpErr) throw bpErr;
        if (updatedBp) setBusinessProfile(updatedBp);
      } else {
        const { data: createdBp, error: createErr } = await (
          supabase.from('business_profiles') as any
        )
          .insert({
            user_id: userId,
            ...bpPayload,
            logo_url: logoUrl || null,
            is_verified: isVerified,
            verification_status: isVerified ? 'VERIFIED' : 'UNVERIFIED',
          })
          .select()
          .maybeSingle();
        if (createErr) throw createErr;
        if (createdBp) setBusinessProfile(createdBp);
      }

      await supabase
        .from('profiles')
        .update({
          business_name: formState.business_name.trim(),
          business_phone: formState.phone_number.trim() || null,
          business_website: formState.website_link.trim() || null,
          business_location: formState.address.trim() || null,
          business_description: formState.description.trim() || null,
        })
        .eq('user_id', userId);

      toast.success('Storefront business details saved');
      onUpdated?.();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save storefront changes');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePaystack = async (nextValue: boolean) => {
    setFormState((prev) => ({ ...prev, paystack_enabled: nextValue }));
    if (!businessProfile?.id) return;
    const { error } = await (supabase.from('business_profiles') as any)
      .update({ paystack_enabled: nextValue })
      .eq('id', businessProfile.id);
    if (error) {
      toast.error('Failed to update Paystack status');
      setFormState((prev) => ({ ...prev, paystack_enabled: !nextValue }));
      return;
    }
    setBusinessProfile((prev: any) => (prev ? { ...prev, paystack_enabled: nextValue } : prev));
    toast.success(nextValue ? 'Paystack payments enabled' : 'Paystack payments disabled');
    onUpdated?.();
  };

  const handleToggleDirectory = async (nextValue: boolean) => {
    setFormState((prev) => ({ ...prev, is_directory_listed: nextValue }));
    if (!businessProfile?.id) return;
    const { error } = await (supabase.from('business_profiles') as any)
      .update({ is_directory_listed: nextValue })
      .eq('id', businessProfile.id);
    if (error) {
      toast.error('Failed to update directory visibility');
      setFormState((prev) => ({ ...prev, is_directory_listed: !nextValue }));
      return;
    }
    setBusinessProfile((prev: any) =>
      prev ? { ...prev, is_directory_listed: nextValue } : prev
    );
    toast.success(nextValue ? 'Storefront listed in directory' : 'Storefront hidden from directory');
    onUpdated?.();
  };

  const handleToggleListingField = async (
    listing: any,
    field: 'is_active' | 'is_featured'
  ) => {
    const nextVal = !(listing[field] ?? (field === 'is_active'));
    setListings((prev) =>
      prev.map((item) => (item.id === listing.id ? { ...item, [field]: nextVal } : item))
    );
    const { error } = await (supabase.from('business_listings') as any)
      .update({ [field]: nextVal })
      .eq('id', listing.id);
    if (error) {
      setListings((prev) =>
        prev.map((item) => (item.id === listing.id ? { ...item, [field]: !nextVal } : item))
      );
      toast.error('Failed to update listing status');
      return;
    }
    toast.success(
      field === 'is_active'
        ? nextVal
          ? 'Listing published to storefront'
          : 'Listing hidden from storefront'
        : nextVal
        ? 'Listing marked as featured'
        : 'Listing removed from featured'
    );
  };

  const handleSaveTemplate = async (newKey: string, setAsDefault = false) => {
    setSavingTemplate(true);
    try {
      if (setAsDefault) {
        const { error } = await supabase
          .from('app_settings')
          .upsert({ key: 'default_business_website_template', value: newKey }, { onConflict: 'key' });
        if (error) throw error;
        toast.success(`Set ${WEBSITE_TEMPLATES[newKey]?.name} as platform default`);
      } else {
        const { error } = await supabase
          .from('app_settings')
          .upsert({ key: `biz_template_${userId}`, value: newKey }, { onConflict: 'key' });
        if (error) throw error;
        toast.success(`Applied ${WEBSITE_TEMPLATES[newKey]?.name} to ${effectiveName}`);
      }
      setTemplateKey(newKey);
      window.dispatchEvent(
        new CustomEvent('ggd_storefront_template_updated', {
          detail: { userId, templateKey: newKey },
        })
      );
    } catch (err: any) {
      toast.error(err?.message || 'Could not save template');
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleVerifyToggle = async (verify: boolean) => {
    if (!verify && !confirmRevoke) {
      setConfirmRevoke(true);
      return;
    }
    setConfirmRevoke(false);
    setVerifying(true);
    try {
      const { data: authData } = await supabase.auth.getUser();
      const adminUser = authData?.user;
      await adminDirectVerifyUser({
        userId,
        businessProfileId: businessProfile?.id,
        verify,
        profileName: effectiveName,
        adminId: adminUser?.id || 'admin_portal',
        adminEmail: adminUser?.email || undefined,
        adminNote: verify
          ? `Directly verified in Storefront Manager by ${adminUser?.email || 'admin'}`
          : `Verification revoked in Storefront Manager by ${adminUser?.email || 'admin'}`,
      });
      setProfile((prev: any) =>
        prev
          ? {
              ...prev,
              is_verified: verify,
              verification_status: verify ? 'VERIFIED' : 'UNVERIFIED',
            }
          : prev
      );
      setBusinessProfile((prev: any) =>
        prev
          ? {
              ...prev,
              is_verified: verify,
              verification_status: verify ? 'VERIFIED' : 'UNVERIFIED',
            }
          : prev
      );
      toast.success(
        verify ? `${effectiveName} is now verified` : `Verification revoked for ${effectiveName}`
      );
      onUpdated?.();
    } catch (err: any) {
      toast.error(err?.message || 'Verification update failed');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] max-w-3xl max-h-[90vh] flex flex-col overflow-hidden p-0 gap-0 bg-background text-foreground border border-border rounded-2xl shadow-2xl">
        {/* Top Header */}
        <DialogHeader className="px-5 py-4 border-b border-border bg-card shrink-0 text-left">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pr-7">
            <div className="flex items-center gap-3 min-w-0">
              <Avatar className="h-12 w-12 rounded-xl border border-border shrink-0">
                <AvatarImage src={logoUrl} className="object-cover" />
                <AvatarFallback className="bg-orange-600 text-white font-bold text-sm">
                  {effectiveName.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <DialogTitle className="text-base sm:text-lg font-extrabold text-foreground truncate">
                    {effectiveName}
                  </DialogTitle>
                  <BusinessVerificationBadge
                    status={isVerified ? 'VERIFIED' : verificationRecord?.status || 'UNVERIFIED'}
                    isVerified={isVerified}
                    size="sm"
                  />
                </div>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5 flex items-center gap-2 flex-wrap">
                  <span>{categoryName || 'Business Storefront'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{storefrontPath}</span>
                  {profile?.email && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{profile.email}</span>
                    </>
                  )}
                </DialogDescription>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {showOpenUserManagerLink && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    window.open(`/admin?section=users&userId=${userId}&openStorefront=1`, '_blank')
                  }
                  className="h-9 px-3 text-xs font-semibold rounded-xl gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Users className="h-3.5 w-3.5" />
                  User Management
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => window.open(storefrontPath, '_blank')}
                className="h-9 px-3 text-xs font-semibold rounded-xl gap-1.5 whitespace-nowrap shrink-0"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Public Site
              </Button>
            </div>
          </div>
        </DialogHeader>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-muted-foreground">
            <Loader2 className="h-7 w-7 animate-spin text-orange-500" />
            <p className="text-xs font-medium">Loading storefront &amp; business details...</p>
          </div>
        ) : (
          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as any)}
            className="flex-1 flex flex-col min-h-0 overflow-hidden"
          >
            {/* Segmented Window Navigation */}
            <div className="px-5 py-2.5 border-b border-border bg-muted/30 shrink-0 overflow-x-auto">
              <TabsList className="h-10 p-1 bg-muted rounded-xl inline-flex w-full sm:w-auto gap-1">
                <TabsTrigger
                  value="details"
                  className="rounded-lg text-xs font-semibold px-3.5 h-8 gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Store className="h-3.5 w-3.5" />
                  Business Details
                </TabsTrigger>
                <TabsTrigger
                  value="catalog"
                  className="rounded-lg text-xs font-semibold px-3.5 h-8 gap-1.5 whitespace-nowrap shrink-0 tabular-nums"
                >
                  <Package className="h-3.5 w-3.5" />
                  Catalog ({listings.length})
                </TabsTrigger>
                <TabsTrigger
                  value="appearance"
                  className="rounded-lg text-xs font-semibold px-3.5 h-8 gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Palette className="h-3.5 w-3.5" />
                  Template
                </TabsTrigger>
                <TabsTrigger
                  value="verification"
                  className="rounded-lg text-xs font-semibold px-3.5 h-8 gap-1.5 whitespace-nowrap shrink-0"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Verification
                </TabsTrigger>
              </TabsList>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* TAB 1: BUSINESS DETAILS */}
              <TabsContent value="details" className="m-0 space-y-5">
                {/* Summary Metric Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-border bg-card p-3">
                    <span className="text-[11px] font-medium text-muted-foreground">Products</span>
                    <p className="text-lg font-extrabold text-foreground tabular-nums mt-0.5">
                      {productCount}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3">
                    <span className="text-[11px] font-medium text-muted-foreground">Services</span>
                    <p className="text-lg font-extrabold text-foreground tabular-nums mt-0.5">
                      {serviceCount}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3">
                    <span className="text-[11px] font-medium text-muted-foreground">Live Listings</span>
                    <p className="text-lg font-extrabold text-emerald-600 tabular-nums mt-0.5">
                      {activeCount}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3">
                    <span className="text-[11px] font-medium text-muted-foreground">Template</span>
                    <p className="text-xs font-bold text-foreground truncate mt-1.5">
                      {activeTemplate.name.replace(' (Default)', '')}
                    </p>
                  </div>
                </div>

                {/* Quick Visibility & Checkout Toggles */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-border bg-card p-3.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-foreground">Paystack Checkout</p>
                      <p className="text-[11px] text-muted-foreground">
                        Accept card &amp; transfer payments on storefront
                      </p>
                    </div>
                    <Switch
                      checked={formState.paystack_enabled}
                      onCheckedChange={handleTogglePaystack}
                    />
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-foreground">Directory Visibility</p>
                      <p className="text-[11px] text-muted-foreground">
                        Show business inside public GGD Directory
                      </p>
                    </div>
                    <Switch
                      checked={formState.is_directory_listed}
                      onCheckedChange={handleToggleDirectory}
                    />
                  </div>
                </div>

                {/* Business Storefront Form */}
                <div className="rounded-xl border border-border bg-card p-4 space-y-4">
                  <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
                    <div>
                      <h3 className="text-sm font-bold text-foreground">
                        Storefront Contact &amp; Profile Details
                      </h3>
                      <p className="text-[11px] text-muted-foreground">
                        Updates sync directly with the public business website and directory.
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleSaveDetails}
                      disabled={saving}
                      className="h-9 px-4 text-xs font-bold bg-orange-600 hover:bg-orange-700 text-white rounded-xl gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {saving ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      Save Details
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Business Name</Label>
                      <Input
                        value={formState.business_name}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, business_name: e.target.value }))
                        }
                        placeholder="Business storefront name"
                        className="h-9 text-xs rounded-lg"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold flex items-center gap-1">
                        <Phone className="h-3 w-3 text-muted-foreground" /> Phone Number
                      </Label>
                      <Input
                        value={formState.phone_number}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, phone_number: e.target.value }))
                        }
                        placeholder="+234..."
                        className="h-9 text-xs rounded-lg"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold flex items-center gap-1">
                        <MessageCircle className="h-3 w-3 text-emerald-600" /> WhatsApp Link
                      </Label>
                      <Input
                        value={formState.whatsapp_link}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, whatsapp_link: e.target.value }))
                        }
                        placeholder="https://wa.me/..."
                        className="h-9 text-xs rounded-lg"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold flex items-center gap-1">
                        <Globe className="h-3 w-3 text-blue-600" /> Official Website
                      </Label>
                      <Input
                        value={formState.website_link}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, website_link: e.target.value }))
                        }
                        placeholder="https://..."
                        className="h-9 text-xs rounded-lg"
                      />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label className="text-xs font-semibold flex items-center gap-1">
                        <MapPin className="h-3 w-3 text-rose-500" /> Location / Address
                      </Label>
                      <Input
                        value={formState.address}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, address: e.target.value }))
                        }
                        placeholder="City, State or street address"
                        className="h-9 text-xs rounded-lg"
                      />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label className="text-xs font-semibold">About Business</Label>
                      <Textarea
                        value={formState.description}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, description: e.target.value }))
                        }
                        rows={3}
                        placeholder="Business overview shown on the storefront..."
                        className="text-xs rounded-lg resize-none"
                      />
                    </div>
                  </div>
                </div>
              </TabsContent>

              {/* TAB 2: CATALOG */}
              <TabsContent value="catalog" className="m-0 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      value={listingSearch}
                      onChange={(e) => setListingSearch(e.target.value)}
                      placeholder="Filter storefront products or services..."
                      className="pl-9 h-9 text-xs rounded-lg"
                    />
                  </div>
                  <div className="flex items-center gap-1 p-1 bg-muted rounded-lg self-start">
                    {(['all', 'product', 'service'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setListingFilter(mode)}
                        className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                          listingFilter === mode
                            ? 'bg-background text-foreground shadow-xs'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {mode === 'all' ? 'All' : mode === 'product' ? 'Products' : 'Services'}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredListings.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border p-10 text-center space-y-1.5">
                    <Package className="h-8 w-8 text-muted-foreground mx-auto opacity-60" />
                    <p className="text-sm font-semibold text-foreground">No storefront listings found</p>
                    <p className="text-xs text-muted-foreground">
                      Products and services created by this business will appear here for moderation.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-border rounded-xl border border-border bg-card overflow-hidden">
                    {filteredListings.map((item) => {
                      const isActive = item.is_active !== false;
                      const isFeatured = Boolean(item.is_featured);
                      return (
                        <div
                          key={item.id}
                          className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-muted/30 transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="h-12 w-12 rounded-lg border border-border bg-muted overflow-hidden shrink-0 flex items-center justify-center">
                              {item.image_url ? (
                                <img
                                  src={item.image_url}
                                  alt={item.title}
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <Store className="h-5 w-5 text-muted-foreground" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-bold text-foreground truncate">
                                {item.title}
                              </p>
                              <div className="flex items-center gap-2 text-[11px] text-muted-foreground mt-0.5 flex-wrap">
                                <span>{item.listing_type === 'service' ? 'Service' : 'Product'}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-foreground tabular-nums">
                                  {Number(item.price) > 0
                                    ? `₦${Number(item.price).toLocaleString()}`
                                    : 'Quote on Request'}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className={isActive ? 'text-emerald-600 font-medium' : 'text-amber-600 font-medium'}>
                                  {isActive ? 'Published' : 'Hidden'}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                            <Button
                              type="button"
                              size="sm"
                              variant={isFeatured ? 'default' : 'outline'}
                              onClick={() => handleToggleListingField(item, 'is_featured')}
                              className={`h-8 px-2.5 text-xs rounded-lg gap-1 whitespace-nowrap ${
                                isFeatured ? 'bg-amber-500 hover:bg-amber-600 text-white' : ''
                              }`}
                            >
                              <Crown className="h-3 w-3" />
                              {isFeatured ? 'Featured' : 'Feature'}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleToggleListingField(item, 'is_active')}
                              className="h-8 px-2.5 text-xs rounded-lg gap-1 whitespace-nowrap"
                            >
                              {isActive ? (
                                <>
                                  <EyeOff className="h-3 w-3" /> Hide
                                </>
                              ) : (
                                <>
                                  <Eye className="h-3 w-3" /> Publish
                                </>
                              )}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => window.open(`/product/${item.id}`, '_blank')}
                              className="h-8 w-8 p-0 rounded-lg"
                              title="View listing page"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </TabsContent>

              {/* TAB 3: TEMPLATE APPEARANCE */}
              <TabsContent value="appearance" className="m-0 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
                  <div>
                    <p className="text-xs font-bold text-foreground">
                      Active Storefront Theme: {activeTemplate.name}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Select a website template for this storefront or assign it as the network default.
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={savingTemplate}
                    onClick={() => handleSaveTemplate(templateKey, true)}
                    className="h-8 px-3 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
                  >
                    Set Selected as Platform Default
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {Object.values(WEBSITE_TEMPLATES).map((tpl) => {
                    const selected = templateKey === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        disabled={savingTemplate}
                        onClick={() => handleSaveTemplate(tpl.id, false)}
                        className={`text-left rounded-xl border p-4 transition-all cursor-pointer ${
                          selected
                            ? 'border-orange-500 bg-orange-50/40 dark:bg-orange-950/20 ring-1 ring-orange-500'
                            : 'border-border bg-card hover:border-foreground/30'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="h-4 w-4 rounded-full shrink-0 border border-black/10"
                              style={{ backgroundColor: tpl.swatchPrimary }}
                            />
                            <span className="text-xs font-bold text-foreground truncate">
                              {tpl.name}
                            </span>
                          </div>
                          {selected && (
                            <CheckCircle2 className="h-4 w-4 text-orange-600 shrink-0" />
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-1.5 leading-relaxed">
                          {tpl.subtitle}
                        </p>
                        <p className="text-[10px] font-medium text-muted-foreground mt-2">
                          {tpl.tag}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </TabsContent>

              {/* TAB 4: VERIFICATION & ACCESS */}
              <TabsContent value="verification" className="m-0 space-y-4">
                <div className="rounded-xl border border-border bg-card p-4 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div
                        className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
                          isVerified
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400'
                            : 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400'
                        }`}
                      >
                        {isVerified ? (
                          <ShieldCheck className="h-5 w-5" />
                        ) : (
                          <ShieldAlert className="h-5 w-5" />
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-bold text-foreground">
                          {isVerified
                            ? 'Storefront Officially Verified'
                            : 'Storefront Pending Verification'}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {isVerified
                            ? 'Verified badge, commercial product catalog, and reviews are unlocked.'
                            : 'Granting verification unlocks public catalog listings, reviews, and full storefront access.'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      {!isVerified ? (
                        <Button
                          type="button"
                          size="sm"
                          disabled={verifying}
                          onClick={() => handleVerifyToggle(true)}
                          className="h-9 px-4 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl gap-1.5 whitespace-nowrap"
                        >
                          {verifying ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          Directly Verify Storefront
                        </Button>
                      ) : confirmRevoke ? (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            disabled={verifying}
                            onClick={() => handleVerifyToggle(false)}
                            className="h-9 px-3 text-xs font-bold rounded-xl whitespace-nowrap"
                          >
                            Confirm Revoke
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setConfirmRevoke(false)}
                            className="h-9 px-3 text-xs rounded-xl whitespace-nowrap"
                          >
                            Cancel
                          </Button>
                        </>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={verifying}
                          onClick={() => handleVerifyToggle(false)}
                          className="h-9 px-4 text-xs font-semibold text-rose-700 border-rose-300 hover:bg-rose-50 rounded-xl whitespace-nowrap"
                        >
                          Revoke Verification
                        </Button>
                      )}
                    </div>
                  </div>

                  {verificationRecord && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-border text-xs">
                      <div>
                        <span className="text-[11px] text-muted-foreground block">Document</span>
                        <span className="font-semibold text-foreground">
                          {verificationRecord.document_type} · {verificationRecord.document_number}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-muted-foreground block">
                          Submitted Legal Name
                        </span>
                        <span className="font-semibold text-foreground">
                          {verificationRecord.submitted_name}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-muted-foreground block">
                          Match Confidence
                        </span>
                        <span className="font-semibold text-foreground">
                          {verificationRecord.match_confidence || 'N/A'}
                        </span>
                      </div>
                      {verificationRecord.admin_note && (
                        <div className="sm:col-span-3">
                          <span className="text-[11px] text-muted-foreground block">
                            Admin Note
                          </span>
                          <span className="text-foreground">{verificationRecord.admin_note}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => window.open(`/admin?section=chat&userId=${userId}`, '_blank')}
                    className="h-9 px-3.5 text-xs font-semibold rounded-xl gap-1.5"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Direct Chat with Owner
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => window.open(storefrontPath, '_blank')}
                    className="h-9 px-3.5 text-xs font-semibold rounded-xl gap-1.5"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Inspect Live Storefront
                  </Button>
                </div>
              </TabsContent>
            </div>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default AdminUserStorefrontModal;
