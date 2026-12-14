import React, { useState, useEffect } from 'react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  Plus, Trash2, Upload, Edit, ExternalLink, Globe, Layout, Check,
  Sparkles, Store, Images, Youtube, Star, Eye, ChevronDown, ChevronUp, Loader2, X
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  EnrichedMarketingApp,
  MARKETING_APPS_PLACEMENTS_KEY,
  extractYouTubeVideoId,
  fetchMarketingAppsBundle,
  formatSalesHighlightsInput,
  getMarketingAppPath,
  getYouTubeThumbnailUrl,
  parseSalesHighlightsInput,
  removeMarketingAppMediaMeta,
  saveMarketingAppMediaMeta,
} from "@/lib/marketingApps";

const PLACEMENT_OPTIONS = [
  { id: 'marketplace', label: 'Marketplace', icon: Layout, desc: 'Apps Hub tab' },
  { id: 'landing', label: 'Home Landing Page', icon: Globe, desc: 'Visible to public visitors & users' },
  { id: 'dashboard', label: 'Dashboard Home', icon: Sparkles, desc: 'Quick tools for logged-in users' },
  { id: 'directory', label: 'Business Directory', icon: Store, desc: 'Alongside business listings' },
];

interface AppFormState {
  id?: string;
  title: string;
  description: string;
  app_link: string;
  images: string[];
  imageUrlInput: string;
  youtube_url: string;
  sales_headline: string;
  sales_subheadline: string;
  sales_highlights_text: string;
  sales_cta_label: string;
  sales_guarantee: string;
  sales_badge: string;
  is_free: boolean;
  credit_cost: number;
  sort_order: number;
  is_active: boolean;
  placements: string[];
}

const createEmptyForm = (): AppFormState => ({
  title: '',
  description: '',
  app_link: '',
  images: [],
  imageUrlInput: '',
  youtube_url: '',
  sales_headline: '',
  sales_subheadline: '',
  sales_highlights_text: '',
  sales_cta_label: '',
  sales_guarantee: '',
  sales_badge: '',
  is_free: true,
  credit_cost: 0,
  sort_order: 0,
  is_active: true,
  placements: ['marketplace', 'landing'],
});

const AdminMarketingApps = () => {
  const [apps, setApps] = useState<EnrichedMarketingApp[]>([]);
  const [placementsMap, setPlacementsMap] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(true);

  const [newApp, setNewApp] = useState<AppFormState>(createEmptyForm());
  const [showNewSalesCopy, setShowNewSalesCopy] = useState(false);
  const [uploadingNew, setUploadingNew] = useState(false);

  const [editingApp, setEditingApp] = useState<AppFormState | null>(null);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [showEditSalesCopy, setShowEditSalesCopy] = useState(true);
  const [uploadingEdit, setUploadingEdit] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [creatingApp, setCreatingApp] = useState(false);

  useEffect(() => {
    fetchApps();
  }, []);

  const fetchApps = async () => {
    setLoading(true);
    try {
      const { apps: enrichedApps, placementsMap: nextPlacements } = await fetchMarketingAppsBundle({
        activeOnly: false,
      });
      setPlacementsMap(nextPlacements);
      setApps(enrichedApps);
    } catch (err) {
      console.error('Failed to load marketing apps:', err);
      toast.error('Could not load marketing apps');
    } finally {
      setLoading(false);
    }
  };

  const savePlacements = async (updated: Record<string, string[]>) => {
    setPlacementsMap(updated);
    await supabase.from('app_settings').upsert({
      key: MARKETING_APPS_PLACEMENTS_KEY,
      value: JSON.stringify(updated),
    }, { onConflict: 'key' });
  };

  const uploadSingleFile = async (file: File): Promise<string | null> => {
    const ext = file.name.split('.').pop() || 'png';
    const rand = Math.random().toString(36).slice(2, 8);
    const fileName = `apps/${Date.now()}_${rand}.${ext}`;
    const { error } = await supabase.storage.from('slide-images').upload(fileName, file, { upsert: true });
    if (error) {
      return null;
    }
    const { data: { publicUrl } } = supabase.storage.from('slide-images').getPublicUrl(fileName);
    return publicUrl || null;
  };

  const handleMultiImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    isEdit = false
  ) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    if (isEdit) setUploadingEdit(true);
    else setUploadingNew(true);

    try {
      const results = await Promise.all(files.map(uploadSingleFile));
      const uploadedUrls = results.filter((u): u is string => Boolean(u));

      if (uploadedUrls.length === 0) {
        toast.error('Image upload failed');
        return;
      }

      if (isEdit) {
        setEditingApp(prev => {
          if (!prev) return prev;
          const merged = Array.from(new Set([...prev.images, ...uploadedUrls]));
          return { ...prev, images: merged };
        });
      } else {
        setNewApp(prev => {
          const merged = Array.from(new Set([...prev.images, ...uploadedUrls]));
          return { ...prev, images: merged };
        });
      }

      toast.success(
        uploadedUrls.length === 1
          ? 'Image added to gallery'
          : `${uploadedUrls.length} images added to gallery`
      );
    } finally {
      if (isEdit) setUploadingEdit(false);
      else setUploadingNew(false);
      e.target.value = '';
    }
  };

  const addImageByUrl = (isEdit = false) => {
    if (isEdit) {
      if (!editingApp) return;
      const url = editingApp.imageUrlInput.trim();
      if (!url) return;
      setEditingApp({
        ...editingApp,
        images: Array.from(new Set([...editingApp.images, url])),
        imageUrlInput: '',
      });
    } else {
      const url = newApp.imageUrlInput.trim();
      if (!url) return;
      setNewApp(prev => ({
        ...prev,
        images: Array.from(new Set([...prev.images, url])),
        imageUrlInput: '',
      }));
    }
  };

  const setPrimaryImage = (index: number, isEdit = false) => {
    if (index <= 0) return;
    if (isEdit) {
      setEditingApp(prev => {
        if (!prev) return prev;
        const copy = [...prev.images];
        const [picked] = copy.splice(index, 1);
        return { ...prev, images: [picked, ...copy] };
      });
    } else {
      setNewApp(prev => {
        const copy = [...prev.images];
        const [picked] = copy.splice(index, 1);
        return { ...prev, images: [picked, ...copy] };
      });
    }
  };

  const removeGalleryImage = (index: number, isEdit = false) => {
    if (isEdit) {
      setEditingApp(prev => {
        if (!prev) return prev;
        return { ...prev, images: prev.images.filter((_, i) => i !== index) };
      });
    } else {
      setNewApp(prev => ({
        ...prev,
        images: prev.images.filter((_, i) => i !== index),
      }));
    }
  };

  const toggleNewPlacement = (id: string) => {
    setNewApp(prev => {
      const exists = prev.placements.includes(id);
      const next = exists ? prev.placements.filter(p => p !== id) : [...prev.placements, id];
      return { ...prev, placements: next.length > 0 ? next : ['marketplace'] };
    });
  };

  const toggleEditPlacement = (id: string) => {
    if (!editingApp) return;
    const current = editingApp.placements || ['marketplace'];
    const exists = current.includes(id);
    const next = exists ? current.filter((p: string) => p !== id) : [...current, id];
    setEditingApp({ ...editingApp, placements: next.length > 0 ? next : ['marketplace'] });
  };

  const addApp = async () => {
    if (!newApp.title.trim() || !newApp.app_link.trim()) {
      toast.error('Title and app link are required');
      return;
    }

    if (newApp.youtube_url.trim() && !extractYouTubeVideoId(newApp.youtube_url)) {
      toast.error('Please enter a valid YouTube video URL (youtube.com or youtu.be)');
      return;
    }

    setCreatingApp(true);
    try {
      const primaryImage = newApp.images[0] || null;
      const extraImages = newApp.images.slice(1);

      const { data, error } = await supabase.from('marketing_apps').insert({
        title: newApp.title.trim(),
        description: newApp.description.trim() || null,
        app_link: newApp.app_link.trim(),
        image_url: primaryImage,
        is_free: newApp.is_free,
        credit_cost: newApp.is_free ? 0 : (Number(newApp.credit_cost) || 0),
        sort_order: Number(newApp.sort_order) || 0,
        is_active: true,
      }).select('id').single();

      if (error) {
        toast.error('Failed to create marketing app: ' + error.message);
        return;
      }

      if (data?.id) {
        const nextPlacements = {
          ...placementsMap,
          [data.id]: newApp.placements.length > 0 ? newApp.placements : ['marketplace', 'landing'],
        };
        await Promise.all([
          savePlacements(nextPlacements),
          saveMarketingAppMediaMeta(
            data.id,
            {
              extra_images: extraImages,
              youtube_url: newApp.youtube_url.trim(),
              sales_headline: newApp.sales_headline.trim(),
              sales_subheadline: newApp.sales_subheadline.trim(),
              sales_highlights: parseSalesHighlightsInput(newApp.sales_highlights_text),
              sales_cta_label: newApp.sales_cta_label.trim(),
              sales_guarantee: newApp.sales_guarantee.trim(),
              sales_badge: newApp.sales_badge.trim(),
            },
            primaryImage
          ),
        ]);
      }

      toast.success('Marketing App published with full sales page!');
      setNewApp(createEmptyForm());
      setShowNewSalesCopy(false);
      await fetchApps();
    } finally {
      setCreatingApp(false);
    }
  };

  const openEditModal = async (app: EnrichedMarketingApp) => {
    // Load raw saved metadata so auto-generated defaults don't overwrite intentionally empty custom fields unless edited
    const { data: latestMetaRes } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', 'marketing_apps_media_meta')
      .maybeSingle();

    let rawMeta: Record<string, any> = {};
    if (latestMetaRes?.value) {
      try { rawMeta = JSON.parse(latestMetaRes.value); } catch {}
    }
    const saved = rawMeta[app.id] || {};
    const currentPlacements = placementsMap[app.id] || ['marketplace', 'landing'];

    setEditingApp({
      id: app.id,
      title: app.title || '',
      description: app.description || '',
      app_link: app.app_link || '',
      images: app.gallery_images || (app.image_url ? [app.image_url] : []),
      imageUrlInput: '',
      youtube_url: saved.youtube_url || app.youtube_url || '',
      sales_headline: saved.sales_headline || '',
      sales_subheadline: saved.sales_subheadline || '',
      sales_highlights_text: formatSalesHighlightsInput(saved.sales_highlights),
      sales_cta_label: saved.sales_cta_label || '',
      sales_guarantee: saved.sales_guarantee || '',
      sales_badge: saved.sales_badge || '',
      is_free: !!app.is_free,
      credit_cost: app.credit_cost || 0,
      sort_order: app.sort_order || 0,
      is_active: app.is_active !== false,
      placements: currentPlacements,
    });
    setIsEditOpen(true);
  };

  const saveEdit = async () => {
    if (!editingApp || !editingApp.id || !editingApp.title.trim() || !editingApp.app_link.trim()) {
      toast.error('Title and app link are required');
      return;
    }

    if (editingApp.youtube_url.trim() && !extractYouTubeVideoId(editingApp.youtube_url)) {
      toast.error('Please enter a valid YouTube video URL (youtube.com or youtu.be)');
      return;
    }

    setSavingEdit(true);
    try {
      const primaryImage = editingApp.images[0] || null;
      const extraImages = editingApp.images.slice(1);

      const { error } = await supabase.from('marketing_apps').update({
        title: editingApp.title.trim(),
        description: editingApp.description.trim() || null,
        app_link: editingApp.app_link.trim(),
        image_url: primaryImage,
        is_free: editingApp.is_free,
        credit_cost: editingApp.is_free ? 0 : (Number(editingApp.credit_cost) || 0),
        sort_order: Number(editingApp.sort_order) || 0,
        is_active: editingApp.is_active,
      }).eq('id', editingApp.id);

      if (error) {
        toast.error('Failed to update marketing app: ' + error.message);
        return;
      }

      const updatedPlacements = {
        ...placementsMap,
        [editingApp.id]: editingApp.placements && editingApp.placements.length > 0
          ? editingApp.placements
          : ['marketplace'],
      };

      await Promise.all([
        savePlacements(updatedPlacements),
        saveMarketingAppMediaMeta(
          editingApp.id,
          {
            extra_images: extraImages,
            youtube_url: editingApp.youtube_url.trim(),
            sales_headline: editingApp.sales_headline.trim(),
            sales_subheadline: editingApp.sales_subheadline.trim(),
            sales_highlights: parseSalesHighlightsInput(editingApp.sales_highlights_text),
            sales_cta_label: editingApp.sales_cta_label.trim(),
            sales_guarantee: editingApp.sales_guarantee.trim(),
            sales_badge: editingApp.sales_badge.trim(),
          },
          primaryImage
        ),
      ]);

      toast.success('App & sales page updated successfully!');
      setIsEditOpen(false);
      setEditingApp(null);
      await fetchApps();
    } finally {
      setSavingEdit(false);
    }
  };

  const deleteApp = async (id: string) => {
    if (!confirm('Are you sure you want to delete this marketing app?')) return;
    const { error } = await supabase.from('marketing_apps').delete().eq('id', id);
    if (error) {
      toast.error('Failed to delete: ' + error.message);
      return;
    }
    const updated = { ...placementsMap };
    delete updated[id];
    await Promise.all([
      savePlacements(updated),
      removeMarketingAppMediaMeta(id),
    ]);
    toast.success('Marketing app deleted');
    fetchApps();
  };

  const toggleActive = async (id: string, currentActive: boolean) => {
    await supabase.from('marketing_apps').update({ is_active: !currentActive }).eq('id', id);
    toast.success(!currentActive ? 'App activated' : 'App deactivated');
    fetchApps();
  };

  const renderGalleryEditor = (
    form: AppFormState,
    setFormUrlInput: (val: string) => void,
    isEdit: boolean,
    uploading: boolean,
    fileInputId: string
  ) => (
    <div className="space-y-3 p-3.5 rounded-xl border bg-card">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <Label className="text-xs font-bold flex items-center gap-1.5">
            <Images className="h-3.5 w-3.5 text-orange-500" />
            App Showcase Gallery ({form.images.length} {form.images.length === 1 ? 'image' : 'images'})
          </Label>
          <p className="text-[11px] text-muted-foreground">
            Upload multiple screenshots or banners. The first image is used as the cover card image.
          </p>
        </div>
        <div>
          <input
            type="file"
            id={fileInputId}
            accept="image/*"
            multiple
            onChange={e => handleMultiImageUpload(e, isEdit)}
            className="hidden"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={uploading}
            onClick={() => document.getElementById(fileInputId)?.click()}
            className="gap-1.5 font-bold border-orange-500/40 text-orange-600 hover:bg-orange-500/10"
          >
            {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            {uploading ? 'Uploading...' : 'Upload Images'}
          </Button>
        </div>
      </div>

      {/* Add Image by URL */}
      <div className="flex gap-2">
        <Input
          placeholder="Or paste an image URL and click Add..."
          value={form.imageUrlInput}
          onChange={e => setFormUrlInput(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addImageByUrl(isEdit);
            }
          }}
          className="flex-1 text-xs h-9"
        />
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => addImageByUrl(isEdit)}
          className="h-9 px-3 text-xs font-bold"
        >
          Add URL
        </Button>
      </div>

      {/* Gallery Grid */}
      {form.images.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
          {form.images.map((imgUrl, idx) => (
            <div
              key={`${imgUrl}-${idx}`}
              className={`group relative rounded-xl overflow-hidden border bg-muted aspect-[4/3] ${
                idx === 0 ? 'ring-2 ring-orange-500 border-orange-500' : 'border-border'
              }`}
            >
              <img
                src={imgUrl}
                alt={`App screenshot ${idx + 1}`}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-x-0 bottom-0 p-1.5 bg-gradient-to-t from-black/80 via-black/45 to-transparent flex items-center justify-between gap-1">
                {idx === 0 ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-300">
                    <Star className="h-3 w-3 fill-amber-300" /> Cover
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPrimaryImage(idx, isEdit)}
                    className="text-[10px] font-bold text-white/90 hover:text-amber-300 underline cursor-pointer"
                  >
                    Set Cover
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => removeGalleryImage(idx, isEdit)}
                  aria-label="Remove image"
                  className="h-6 w-6 rounded-md bg-black/60 hover:bg-red-600 text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const renderYouTubeField = (
    youtubeUrl: string,
    onChange: (val: string) => void
  ) => {
    const trimmed = youtubeUrl.trim();
    const ytId = extractYouTubeVideoId(trimmed);
    const thumb = getYouTubeThumbnailUrl(trimmed);

    return (
      <div className="space-y-2 p-3.5 rounded-xl border bg-card">
        <Label className="text-xs font-bold flex items-center gap-1.5">
          <Youtube className="h-4 w-4 text-red-600" />
          YouTube Demo / Promo Video URL (Optional)
        </Label>
        <Input
          placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
          value={youtubeUrl}
          onChange={e => onChange(e.target.value)}
          className="text-xs"
        />
        {trimmed && ytId && thumb && (
          <div className="flex items-center gap-3 p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
            <img
              src={thumb}
              alt="YouTube thumbnail"
              className="h-12 w-20 rounded-md object-cover border shrink-0"
              referrerPolicy="no-referrer"
            />
            <div className="min-w-0">
              <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                YouTube video connected
              </p>
              <p className="text-[11px] text-muted-foreground truncate">
                Embedded automatically on this app&apos;s sales page (ID: {ytId})
              </p>
            </div>
          </div>
        )}
        {trimmed && !ytId && (
          <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
            Enter a valid YouTube watch, youtu.be share, Shorts, or embed URL.
          </p>
        )}
      </div>
    );
  };

  const renderSalesCopyFields = (
    form: AppFormState,
    updateFields: (patch: Partial<AppFormState>) => void,
    isOpen: boolean,
    toggleOpen: () => void
  ) => (
    <div className="rounded-xl border bg-secondary/20 overflow-hidden">
      <button
        type="button"
        onClick={toggleOpen}
        className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-secondary/30 transition-colors cursor-pointer"
      >
        <div>
          <p className="text-xs font-bold text-foreground flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-orange-500" />
            High-Converting Sales Page Copy (Optional Overrides)
          </p>
          <p className="text-[11px] text-muted-foreground">
            Customize the sales headline, hook, benefit bullets, CTA text &amp; guarantee — or leave blank to auto-generate persuasive copy.
          </p>
        </div>
        {isOpen ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
      </button>

      {isOpen && (
        <div className="p-3.5 pt-2 border-t space-y-3 bg-card/60">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Hero Sales Headline</Label>
              <Input
                placeholder="e.g. Capture & Convert WhatsApp Leads 3x Faster"
                value={form.sales_headline}
                onChange={e => updateFields({ sales_headline: e.target.value })}
                className="text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Offer Eyebrow / Tag</Label>
              <Input
                placeholder="e.g. Official Growth Suite"
                value={form.sales_badge}
                onChange={e => updateFields({ sales_badge: e.target.value })}
                className="text-xs"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Persuasive Subheadline / Value Hook</Label>
            <Textarea
              rows={2}
              placeholder="Explain the concrete business outcome in 1-2 compelling sentences..."
              value={form.sales_subheadline}
              onChange={e => updateFields({ sales_subheadline: e.target.value })}
              className="text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Key Outcomes &amp; Benefits (one per line)</Label>
            <Textarea
              rows={3}
              placeholder={"Launch ready-to-share promo funnels in 60 seconds\nWorks cleanly on Android, iPhone, and Desktop\nInstant access saved to your GGD account"}
              value={form.sales_highlights_text}
              onChange={e => updateFields({ sales_highlights_text: e.target.value })}
              className="text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Primary CTA Button Label</Label>
              <Input
                placeholder="e.g. Launch Free App Now"
                value={form.sales_cta_label}
                onChange={e => updateFields({ sales_cta_label: e.target.value })}
                className="text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Guarantee / Assurance Line</Label>
              <Input
                placeholder="e.g. Instant account activation · Zero setup delay"
                value={form.sales_guarantee}
                onChange={e => updateFields({ sales_guarantee: e.target.value })}
                className="text-xs"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Create New App */}
      <Card className="border shadow-md">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-black flex items-center justify-between">
            <span>Add New Marketing App</span>
            <Badge variant="outline" className="text-xs">Full Sales Page &amp; Multi-Media</Badge>
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            Configure tools and growth apps with multiple images, a YouTube demo video, and dedicated high-converting sales page copy.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">App Title *</Label>
              <Input
                placeholder="e.g. AI Content Writer Pro"
                value={newApp.title}
                onChange={e => setNewApp(p => ({ ...p, title: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">App Link (URL) *</Label>
              <Input
                placeholder="https://..."
                value={newApp.app_link}
                onChange={e => setNewApp(p => ({ ...p, app_link: e.target.value }))}
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Full Description &amp; Story</Label>
            <Textarea
              placeholder="Describe what this app delivers, how businesses use it, and why it stands out..."
              rows={3}
              value={newApp.description}
              onChange={e => setNewApp(p => ({ ...p, description: e.target.value }))}
            />
          </div>

          {/* Pricing & Order */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end p-3 rounded-xl bg-secondary/40 border">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Access Model</Label>
              <div className="flex items-center gap-2 pt-1">
                <Switch
                  checked={newApp.is_free}
                  onCheckedChange={c => setNewApp(p => ({ ...p, is_free: c }))}
                />
                <span className={`text-xs font-bold ${newApp.is_free ? 'text-emerald-600' : 'text-purple-600'}`}>
                  {newApp.is_free ? 'Free (Immediate Access)' : 'Paid (Requires Credits)'}
                </span>
              </div>
            </div>

            {!newApp.is_free && (
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Credit Cost</Label>
                <Input
                  type="number"
                  min={1}
                  placeholder="e.g. 50"
                  value={newApp.credit_cost}
                  onChange={e => setNewApp(p => ({ ...p, credit_cost: parseInt(e.target.value) || 0 }))}
                />
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Sort Order</Label>
              <Input
                type="number"
                placeholder="0"
                value={newApp.sort_order}
                onChange={e => setNewApp(p => ({ ...p, sort_order: parseInt(e.target.value) || 0 }))}
              />
            </div>
          </div>

          {/* Display Placements */}
          <div className="space-y-2 p-3 rounded-xl bg-secondary/20 border">
            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Display On Pages (Choose Where App Appears)
            </Label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {PLACEMENT_OPTIONS.map(opt => {
                const active = newApp.placements.includes(opt.id);
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleNewPlacement(opt.id)}
                    className={`flex flex-col items-start p-2.5 rounded-xl border text-left transition-all ${
                      active
                        ? 'bg-orange-500/10 border-orange-500 text-foreground shadow-sm'
                        : 'bg-card border-border/60 text-muted-foreground hover:border-border'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full mb-1">
                      <Icon className={`h-4 w-4 ${active ? 'text-orange-600' : 'text-muted-foreground'}`} />
                      {active && <Check className="h-3.5 w-3.5 text-orange-600 font-bold" />}
                    </div>
                    <span className="text-xs font-bold leading-tight">{opt.label}</span>
                    <span className="text-[10px] text-muted-foreground mt-0.5">{opt.desc}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Multi-Image Gallery */}
          {renderGalleryEditor(
            newApp,
            val => setNewApp(p => ({ ...p, imageUrlInput: val })),
            false,
            uploadingNew,
            'newAppImagesInput'
          )}

          {/* YouTube Video URL */}
          {renderYouTubeField(newApp.youtube_url, val => setNewApp(p => ({ ...p, youtube_url: val })))}

          {/* Optional Sales Copy Overrides */}
          {renderSalesCopyFields(
            newApp,
            patch => setNewApp(p => ({ ...p, ...patch })),
            showNewSalesCopy,
            () => setShowNewSalesCopy(s => !s)
          )}

          <Button
            onClick={addApp}
            disabled={creatingApp || uploadingNew}
            className="w-full bg-gradient-to-r from-orange-500 to-red-600 text-white font-bold h-11"
          >
            {creatingApp ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <Plus className="h-4 w-4 mr-1.5" />}
            {creatingApp ? 'Publishing Marketing App...' : 'Add Marketing App'}
          </Button>
        </CardContent>
      </Card>

      {/* Existing Apps List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-black text-foreground">
            Manage Existing Marketing Apps ({apps.length})
          </h3>
          <p className="text-xs text-muted-foreground">
            Each app automatically gets a dedicated single-product sales page
          </p>
        </div>

        {apps.map(app => {
          const appPlacements = app.placements || ['marketplace', 'landing'];
          return (
            <Card key={app.id} className="border shadow-sm overflow-hidden hover:border-orange-500/40 transition-all">
              <CardContent className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  {app.image_url ? (
                    <img
                      src={app.image_url}
                      alt={app.title}
                      className="h-14 w-14 rounded-xl object-cover border flex-shrink-0"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="h-14 w-14 rounded-xl bg-orange-500/10 text-orange-600 flex items-center justify-center flex-shrink-0 font-bold text-lg">
                      {app.title?.charAt(0) || 'A'}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="font-bold text-sm text-foreground truncate">{app.title}</h4>
                      <Badge className={app.is_free ? 'bg-emerald-600 text-white text-[10px]' : 'bg-purple-600 text-white text-[10px]'}>
                        {app.is_free ? 'Free' : `${app.credit_cost} Credits`}
                      </Badge>
                      {app.gallery_images.length > 0 && (
                        <Badge variant="outline" className="text-[10px] gap-1">
                          <Images className="h-3 w-3" />
                          {app.gallery_images.length} {app.gallery_images.length === 1 ? 'Photo' : 'Photos'}
                        </Badge>
                      )}
                      {app.youtube_video_id && (
                        <Badge variant="outline" className="text-[10px] gap-1 border-red-500/40 text-red-600 dark:text-red-400">
                          <Youtube className="h-3 w-3" />
                          Video Demo
                        </Badge>
                      )}
                      {!app.is_active && (
                        <Badge variant="outline" className="text-muted-foreground text-[10px] border-dashed">
                          Inactive
                        </Badge>
                      )}
                    </div>

                    {app.description && (
                      <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">{app.description}</p>
                    )}

                    {/* Placements Badges */}
                    <div className="flex items-center gap-1.5 flex-wrap mt-2">
                      <span className="text-[10px] text-muted-foreground font-semibold">Displays on:</span>
                      {appPlacements.map((pId: string) => {
                        const opt = PLACEMENT_OPTIONS.find(o => o.id === pId);
                        return (
                          <Badge
                            key={pId}
                            variant="secondary"
                            className="text-[9px] px-1.5 py-0 bg-secondary/80 text-foreground font-semibold"
                          >
                            {opt?.label || pId}
                          </Badge>
                        );
                      })}
                      <span className="text-[10px] text-muted-foreground ml-2">Order: #{app.sort_order || 0}</span>
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 self-end sm:self-center flex-wrap">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => window.open(getMarketingAppPath(app.id), '_blank')}
                    className="h-8 px-2.5 text-xs gap-1 font-semibold"
                    title="View Single-Product Sales Page"
                  >
                    <Eye className="h-3.5 w-3.5 text-orange-500" />
                    <span className="hidden md:inline">Sales Page</span>
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => window.open(app.app_link, '_blank')}
                    className="h-8 px-2.5 text-xs gap-1"
                    title="Open App URL"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openEditModal(app)}
                    className="h-8 px-3 text-xs gap-1.5 font-bold border-orange-500/40 text-orange-600 hover:bg-orange-500/10"
                  >
                    <Edit className="h-3.5 w-3.5" /> Edit
                  </Button>

                  <div className="flex items-center gap-1.5 pl-2 border-l">
                    <Switch
                      checked={app.is_active !== false}
                      onCheckedChange={() => toggleActive(app.id, app.is_active !== false)}
                      title={app.is_active !== false ? 'Deactivate' : 'Activate'}
                    />
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-destructive hover:bg-destructive/10"
                      onClick={() => deleteApp(app.id)}
                      title="Delete app"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}

        {apps.length === 0 && !loading && (
          <div className="text-center py-12 border-2 border-dashed rounded-2xl">
            <p className="text-sm font-semibold text-muted-foreground">No marketing apps configured yet.</p>
            <p className="text-xs text-muted-foreground mt-1">Use the form above to add your first marketing app.</p>
          </div>
        )}
      </div>

      {/* Edit App Dialog */}
      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg font-black flex items-center gap-2">
              <Edit className="h-5 w-5 text-orange-500" /> Edit Marketing App &amp; Sales Page
            </DialogTitle>
          </DialogHeader>

          {editingApp && (
            <div className="space-y-4 py-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">App Title *</Label>
                  <Input
                    value={editingApp.title}
                    onChange={e => setEditingApp({ ...editingApp, title: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">App Link (URL) *</Label>
                  <Input
                    value={editingApp.app_link}
                    onChange={e => setEditingApp({ ...editingApp, app_link: e.target.value })}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Full Description &amp; Story</Label>
                <Textarea
                  rows={3}
                  value={editingApp.description}
                  onChange={e => setEditingApp({ ...editingApp, description: e.target.value })}
                />
              </div>

              {/* Pricing & Order */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-secondary/40 border">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Access Model</Label>
                  <div className="flex items-center gap-2 pt-1">
                    <Switch
                      checked={editingApp.is_free}
                      onCheckedChange={c => setEditingApp({ ...editingApp, is_free: c })}
                    />
                    <span className={`text-xs font-bold ${editingApp.is_free ? 'text-emerald-600' : 'text-purple-600'}`}>
                      {editingApp.is_free ? 'Free' : 'Paid'}
                    </span>
                  </div>
                </div>

                {!editingApp.is_free && (
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Credit Cost</Label>
                    <Input
                      type="number"
                      min={1}
                      value={editingApp.credit_cost}
                      onChange={e => setEditingApp({ ...editingApp, credit_cost: parseInt(e.target.value) || 0 })}
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Sort Order</Label>
                  <Input
                    type="number"
                    value={editingApp.sort_order}
                    onChange={e => setEditingApp({ ...editingApp, sort_order: parseInt(e.target.value) || 0 })}
                  />
                </div>
              </div>

              {/* Display Placements */}
              <div className="space-y-2 p-3 rounded-xl bg-secondary/20 border">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Display On Pages
                </Label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {PLACEMENT_OPTIONS.map(opt => {
                    const active = (editingApp.placements || []).includes(opt.id);
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleEditPlacement(opt.id)}
                        className={`flex flex-col items-start p-2.5 rounded-xl border text-left transition-all ${
                          active
                            ? 'bg-orange-500/10 border-orange-500 text-foreground shadow-sm'
                            : 'bg-card border-border/60 text-muted-foreground hover:border-border'
                        }`}
                      >
                        <div className="flex items-center justify-between w-full mb-1">
                          <Icon className={`h-4 w-4 ${active ? 'text-orange-600' : 'text-muted-foreground'}`} />
                          {active && <Check className="h-3.5 w-3.5 text-orange-600 font-bold" />}
                        </div>
                        <span className="text-xs font-bold leading-tight">{opt.label}</span>
                        <span className="text-[10px] text-muted-foreground mt-0.5">{opt.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Multi-Image Gallery Editor */}
              {renderGalleryEditor(
                editingApp,
                val => setEditingApp(prev => (prev ? { ...prev, imageUrlInput: val } : prev)),
                true,
                uploadingEdit,
                'editAppImagesInput'
              )}

              {/* YouTube Video URL */}
              {renderYouTubeField(
                editingApp.youtube_url,
                val => setEditingApp(prev => (prev ? { ...prev, youtube_url: val } : prev))
              )}

              {/* Sales Copy Overrides */}
              {renderSalesCopyFields(
                editingApp,
                patch => setEditingApp(prev => (prev ? { ...prev, ...patch } : prev)),
                showEditSalesCopy,
                () => setShowEditSalesCopy(s => !s)
              )}

              {/* Active Toggle */}
              <div className="flex items-center justify-between p-3 rounded-xl border bg-card">
                <div>
                  <p className="text-xs font-bold">App Status</p>
                  <p className="text-[10px] text-muted-foreground">Toggle whether users can discover this app</p>
                </div>
                <div className="flex items-center gap-2">
                  <Switch
                    checked={editingApp.is_active}
                    onCheckedChange={c => setEditingApp({ ...editingApp, is_active: c })}
                  />
                  <span className="text-xs font-semibold">{editingApp.is_active ? 'Active' : 'Hidden'}</span>
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setIsEditOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={saveEdit}
              disabled={savingEdit || uploadingEdit}
              className="bg-gradient-to-r from-orange-500 to-red-600 text-white font-bold"
            >
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminMarketingApps;
