import { describe, it, expect } from "vitest";
import {
  buildDefaultSalesCopy,
  buildMarketingAppGallery,
  cleanMediaMetaForSave,
  enrichMarketingApp,
  extractYouTubeVideoId,
  getMarketingAppPath,
  getYouTubeEmbedUrl,
  getYouTubeThumbnailUrl,
  isRedeemOnlyPlacement,
  parseMarketingAppsMediaMeta,
  parseMarketingAppsPlacements,
  parseSalesHighlightsInput,
  splitHeadlineEmphasis,
} from "./marketingApps";

describe("marketingApps helpers", () => {
  it("extracts YouTube video IDs across watch, short, share, and embed formats", () => {
    expect(extractYouTubeVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeVideoId("https://youtu.be/dQw4w9WgXcQ?si=abc123")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeVideoId("https://youtube.com/shorts/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeVideoId("https://www.youtube.com/embed/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeVideoId("dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeVideoId("https://example.com/video.mp4")).toBeNull();
  });

  it("builds YouTube embed and thumbnail URLs cleanly", () => {
    expect(getYouTubeEmbedUrl("https://youtu.be/dQw4w9WgXcQ")).toBe(
      "https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1&playsinline=1"
    );
    expect(getYouTubeThumbnailUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe(
      "https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
    );
  });

  it("merges and deduplicates primary and extra images in order", () => {
    expect(
      buildMarketingAppGallery("https://img.test/cover.jpg", [
        "https://img.test/cover.jpg",
        "https://img.test/2.jpg",
        "  ",
        "https://img.test/3.jpg",
        "https://img.test/2.jpg",
      ])
    ).toEqual([
      "https://img.test/cover.jpg",
      "https://img.test/2.jpg",
      "https://img.test/3.jpg",
    ]);
  });

  it("parses placements and distinguishes redeem-only entries", () => {
    const placements = parseMarketingAppsPlacements(
      JSON.stringify({
        a1: ["marketplace", "landing"],
        a2: ["airtime_data_redeem"],
      })
    );
    expect(isRedeemOnlyPlacement(placements.a1)).toBe(false);
    expect(isRedeemOnlyPlacement(placements.a2)).toBe(true);
  });

  it("parses sales highlights from multiline text cleanly", () => {
    expect(
      parseSalesHighlightsInput("- Instant WhatsApp capture\n* Real-time click analytics\n1. Zero coding needed\n\n")
    ).toEqual([
      "Instant WhatsApp capture",
      "Real-time click analytics",
      "Zero coding needed",
    ]);
  });

  it("enriches marketing apps with gallery, youtube embed, and persuasive defaults", () => {
    const metaMap = parseMarketingAppsMediaMeta(
      JSON.stringify({
        "app-1": {
          extra_images: ["https://cdn.test/screen2.png", "https://cdn.test/screen3.png"],
          youtube_url: "https://youtu.be/abc12345678",
          sales_headline: "Turn Every Click Into Paying Customers",
          sales_highlights: ["Launch in 60 seconds", "Works on mobile and desktop"],
        },
      })
    );

    const enriched = enrichMarketingApp(
      {
        id: "app-1",
        title: "Lead Magnet Studio",
        description: "Capture qualified WhatsApp leads fast.",
        app_link: "https://leads.example.com",
        image_url: "https://cdn.test/cover.png",
        is_free: false,
        credit_cost: 25,
        sort_order: 1,
        is_active: true,
      },
      metaMap,
      { "app-1": ["marketplace", "dashboard"] }
    );

    expect(enriched.gallery_images).toEqual([
      "https://cdn.test/cover.png",
      "https://cdn.test/screen2.png",
      "https://cdn.test/screen3.png",
    ]);
    expect(enriched.extra_images).toEqual([
      "https://cdn.test/screen2.png",
      "https://cdn.test/screen3.png",
    ]);
    expect(enriched.youtube_video_id).toBe("abc12345678");
    expect(enriched.youtube_embed_url).toContain("https://www.youtube.com/embed/abc12345678");
    expect(enriched.sales_headline).toBe("Turn Every Click Into Paying Customers");
    expect(enriched.sales_highlights).toEqual(["Launch in 60 seconds", "Works on mobile and desktop"]);
    expect(enriched.placements).toEqual(["marketplace", "dashboard"]);
    expect(getMarketingAppPath(enriched.id)).toBe("/marketing-app/app-1");
  });

  it("cleanly removes primary image duplicates when saving metadata", () => {
    const cleaned = cleanMediaMetaForSave(
      {
        extra_images: ["https://cdn.test/cover.png", "https://cdn.test/extra.png"],
        youtube_url: " https://youtu.be/abc12345678 ",
      },
      "https://cdn.test/cover.png"
    );
    expect(cleaned.extra_images).toEqual(["https://cdn.test/extra.png"]);
    expect(cleaned.youtube_url).toBe("https://youtu.be/abc12345678");
  });

  it("builds default sales copy and splits emphasis phrases reliably", () => {
    const defaults = buildDefaultSalesCopy({
      title: "WhatsApp Funnel Kit",
      description: "",
      is_free: true,
      credit_cost: 0,
    });
    expect(defaults.sales_cta_label).toBe("Launch Free App Now");
    expect(defaults.sales_highlights.length).toBeGreaterThanOrEqual(3);

    const split = splitHeadlineEmphasis("Turn Every Click Into Qualified Sales Fast");
    expect(split.prefix.length).toBeGreaterThan(0);
    expect(split.accent.length).toBeGreaterThan(0);
  });
});
