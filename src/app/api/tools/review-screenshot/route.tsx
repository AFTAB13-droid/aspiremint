import { NextRequest } from "next/server";
import { ImageResponse } from "next/og";
import {
  FlipkartReviewService,
  parseFlipkartRef,
} from "@/services/flipkartReview.service";

export const runtime = "edge";
export const dynamic = "force-dynamic";

const imageBase64Cache = new Map<string, string>();

async function fetchVerifiedJpegOrPngBase64(imageUrl: string): Promise<string> {
  if (!imageUrl) return "";
  if (imageUrl.startsWith("data:image/jpeg") || imageUrl.startsWith("data:image/png")) {
    return imageUrl;
  }
  if (!imageUrl.startsWith("http")) return "";
  if (imageBase64Cache.has(imageUrl)) return imageBase64Cache.get(imageUrl)!;

  const toBase64 = (ab: ArrayBuffer): string => {
    if (typeof Buffer !== "undefined") {
      return Buffer.from(ab).toString("base64");
    }
    const bytes = new Uint8Array(ab);
    let binary = "";
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  };

  const candidates = [
    imageUrl,
    imageUrl.replace(/rukmini[m12]+\.flixcart\.com/i, "rukmini1.flixcart.com"),
    imageUrl.replace(/rukmini[m12]+\.flixcart\.com/i, "rukminim2.flixcart.com"),
  ];

  for (const candidate of candidates) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      // Request strictly JPEG/PNG so Flipkart CDN never sends WebP to Satori
      const imgRes = await fetch(candidate, {
        signal: controller.signal,
        headers: {
          "User-Agent": "curl/8.0",
          Accept: "image/jpeg,image/png,*/*;q=0.5",
        },
      });
      clearTimeout(timeout);
      if (!imgRes.ok) continue;

      const ab = await imgRes.arrayBuffer();
      const bytes = new Uint8Array(ab.slice(0, 4));
      const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
      const isPng =
        bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;

      // Never pass WebP ("RIFF") into Satori ImageResponse
      if (!isJpeg && !isPng) continue;

      const mime = isPng ? "image/png" : "image/jpeg";
      const dataUri = `data:${mime};base64,${toBase64(ab)}`;
      if (imageBase64Cache.size > 100) imageBase64Cache.clear();
      imageBase64Cache.set(imageUrl, dataUri);
      return dataUri;
    } catch {}
  }

  return "";
}

async function handleScreenshotRequest(req: NextRequest) {
  let searchParams: URLSearchParams;
  let bodyData: Record<string, any> = {};

  if (req.method === "POST") {
    try {
      bodyData = await req.json();
    } catch {}
    searchParams = new URL(req.url).searchParams;
  } else {
    searchParams = new URL(req.url).searchParams;
  }

  const getParam = (key: string): string => {
    if (bodyData[key] !== undefined && bodyData[key] !== null) {
      return String(bodyData[key]).trim();
    }
    return searchParams.get(key)?.trim() || "";
  };

  const targetUrl = getParam("url");
  const shouldDownload = getParam("download") === "true";

  let name = getParam("name");
  let rating = getParam("rating") || "5";
  let title = getParam("title");
  let text = getParam("text");
  let date = getParam("date");
  let helpful = getParam("helpful") || "0";
  let dislikes = getParam("dislikes") || "0";
  let productTitle = getParam("productTitle");
  let productImage = getParam("productImage");
  let price = getParam("price");
  let mrp = getParam("mrp");
  let discount = getParam("discount");
  let fAssured = getParam("fAssured") === "true";
  const verified = getParam("verified") !== "false";

  let photos: string[] = [];
  try {
    if (Array.isArray(bodyData.images)) {
      photos = bodyData.images;
    } else {
      const imagesParam = searchParams.get("images");
      if (imagesParam) photos = JSON.parse(imagesParam);
    }
  } catch {}

  if (targetUrl && (!name || !productTitle || !productImage || !price)) {
    const parsedRef = parseFlipkartRef(targetUrl);
    if (parsedRef.ref) {
      try {
        const probe = await FlipkartReviewService.fetchReviewByPermalinkRef(parsedRef.ref);
        if (probe.status === "found" && probe.review) {
          if (!name && probe.review.name) name = probe.review.name;
          if (probe.review.rating) rating = String(probe.review.rating);
          if (!title && probe.review.title) title = probe.review.title;
          if (!text && probe.review.text) text = probe.review.text;
          if (!date && probe.review.date) date = probe.review.date;
          if (probe.review.helpful !== undefined) helpful = String(probe.review.helpful);
          if (probe.review.dislikes !== undefined) dislikes = String(probe.review.dislikes);
          if (probe.review.images?.length && photos.length === 0) {
            photos = probe.review.images.slice(0, 4);
          }
        }
        if (probe.productMeta) {
          if (!productTitle && probe.productMeta.title) productTitle = probe.productMeta.title;
          if (!productImage && probe.productMeta.imageUrl) productImage = probe.productMeta.imageUrl;
          if (!price && probe.productMeta.price) price = String(probe.productMeta.price);
          if (!mrp && probe.productMeta.mrp) mrp = String(probe.productMeta.mrp);
          if (!discount && probe.productMeta.discount) discount = probe.productMeta.discount;
          if (probe.productMeta.fAssured !== undefined) fAssured = probe.productMeta.fAssured;
        }
      } catch {}
    }

    if (!name || !productTitle || !productImage || !price) {
      try {
        const urlInfo = await FlipkartReviewService.resolveUrl(targetUrl);
        if (urlInfo?.pid) {
          if (!productTitle || !productImage || !price) {
            const productMeta = await FlipkartReviewService.fetchProductMeta(
              urlInfo.pid,
              urlInfo.slug,
              urlInfo.itm
            );
            if (productMeta) {
              if (!productTitle && productMeta.title) productTitle = productMeta.title;
              if (!productImage && productMeta.imageUrl) productImage = productMeta.imageUrl;
              if (!price && productMeta.price) price = String(productMeta.price);
              if (!mrp && productMeta.mrp) mrp = String(productMeta.mrp);
              if (!discount && productMeta.discount) discount = productMeta.discount;
              if (productMeta.fAssured !== undefined) fAssured = productMeta.fAssured;
            }
          }

          if (!name) {
            const page1 = await FlipkartReviewService.fetchPage(
              urlInfo.pid,
              urlInfo.slug,
              urlInfo.itm,
              1
            );
            const reviewIdMatch = targetUrl.match(/reviewId=([a-zA-Z0-9_-]+)/);
            const reviewId = reviewIdMatch ? reviewIdMatch[1] : "";
            const matched =
              page1.reviews.find(
                (r) => r.id === reviewId || r.permalink?.includes(reviewId)
              ) || page1.reviews[0];

            if (matched) {
              name = matched.name || name;
              rating = String(matched.rating || rating);
              title = matched.title || title;
              text = matched.text || text;
              date = matched.date || date;
              helpful = String(matched.helpful || helpful);
              if (matched.dislikes !== undefined) dislikes = String(matched.dislikes);
              if (matched.images && matched.images.length > 0 && photos.length === 0) {
                photos = matched.images.slice(0, 4);
              }
            }
          }
        }
      } catch {}
    }
  }

  if (!name) name = "Verified Customer";
  if (!text) text = "Great product! Quality meets expectations.";
  if (!title) title = "Super!";
  if (!date) date = "Recent Order";
  if (!productTitle) productTitle = "Marketplace Verified Item";

  const [base64ProductImage, ...base64PhotosRaw] = await Promise.all([
    fetchVerifiedJpegOrPngBase64(productImage),
    ...photos.slice(0, 4).map((p) => fetchVerifiedJpegOrPngBase64(p)),
  ]);
  const base64Photos = base64PhotosRaw.filter(Boolean);

  const cleanPrice = price.replace(/[^0-9]/g, "");
  const displayPrice = cleanPrice ? parseInt(cleanPrice, 10).toLocaleString("en-IN") : "";

  const cleanMrp = mrp.replace(/[^0-9]/g, "");
  const displayMrp =
    cleanMrp && cleanPrice && parseInt(cleanMrp, 10) > parseInt(cleanPrice, 10)
      ? parseInt(cleanMrp, 10).toLocaleString("en-IN")
      : "";

  let displayDiscount = discount;
  if (!displayDiscount && cleanMrp && cleanPrice) {
    const p = parseInt(cleanPrice, 10);
    const m = parseInt(cleanMrp, 10);
    if (m > p) displayDiscount = `${Math.round(((m - p) / m) * 100)}% off`;
  }

  const numRating = parseInt(String(rating), 10) || 5;

  const response = new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          backgroundColor: "#ffffff",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        {/* 1. FLIPKART TOP BLUE NAVBAR */}
        <div
          style={{
            height: "58px",
            backgroundColor: "#2874f0",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 180px",
            width: "100%",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
            <span
              style={{
                fontSize: "22px",
                fontWeight: 900,
                fontStyle: "italic",
                color: "#ffffff",
                lineHeight: "1",
              }}
            >
              Flipkart
            </span>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "3px",
                fontSize: "11px",
                fontStyle: "italic",
                color: "#ffffff",
                marginTop: "2px",
              }}
            >
              <span>Explore</span>
              <span style={{ color: "#ffe500", fontWeight: 700 }}>Plus</span>
              <svg width="10" height="10" viewBox="0 0 24 24" fill="#ffe500">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
              </svg>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              backgroundColor: "#ffffff",
              borderRadius: "2px",
              height: "38px",
              width: "620px",
              padding: "0 16px",
            }}
          >
            <span style={{ color: "#878787", fontSize: "14px" }}>
              Search for products, brands and more
            </span>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#2874f0" strokeWidth="2.4">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "34px" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: "#ffffff",
                color: "#2874f0",
                fontSize: "14px",
                fontWeight: 700,
                padding: "6px 38px",
                borderRadius: "2px",
              }}
            >
              Login
            </div>
            <span style={{ color: "#ffffff", fontSize: "14px", fontWeight: 600 }}>
              Become a Seller
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: "4px", color: "#ffffff", fontSize: "14px", fontWeight: 600 }}>
              <span>More</span>
              <svg width="10" height="7" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="3">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "7px", color: "#ffffff", fontSize: "14px", fontWeight: 600 }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="#ffffff">
                <path d="M7 18c-1.1 0-1.99.9-1.99 2S5.9 22 7 22s2-.9 2-2-.9-2-2-2zM1 2v2h2l3.6 7.59-1.35 2.45c-.16.28-.25.61-.25.96 0 1.1.9 2 2 2h12v-2H7.42c-.14 0-.25-.11-.25-.25l.03-.12.9-1.63h7.45c.75 0 1.41-.41 1.75-1.03l3.58-6.49c.08-.14.12-.31.12-.48 0-.55-.45-1-1-1H5.21l-.94-2H1zm16 16c-1.1 0-1.99.9-1.99 2s.89 2 1.99 2 2-.9 2-2-.9-2-2-2z" />
              </svg>
              <span>Cart</span>
            </div>
          </div>
        </div>

        {/* 2. SUBHEADER CATEGORIES */}
        <div
          style={{
            height: "42px",
            backgroundColor: "#ffffff",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 110px",
            borderBottom: "1px solid #e0e0e0",
            fontSize: "13.5px",
            fontWeight: 600,
            color: "#212121",
          }}
        >
          <span>Electronics</span>
          <span>TVs &amp; Appliances</span>
          <span>Men</span>
          <span>Women</span>
          <span>Baby &amp; Kids</span>
          <span>Home &amp; Furniture</span>
          <span>Sports, Books &amp; More</span>
          <span>Flights</span>
          <span>Offer Zone</span>
        </div>

        {/* 3. MAIN DESKTOP CONTENT AREA */}
        <div
          style={{
            position: "relative",
            display: "flex",
            flex: 1,
            backgroundColor: "#ffffff",
            width: "100%",
            overflow: "hidden",
          }}
        >
          {/* Single Centered PDF-Style Anti-Crop Trademark Underlay */}
          <div
            style={{
              position: "absolute",
              left: "660px",
              top: "195px",
              width: "680px",
              height: "152px",
              transform: "rotate(-16deg)",
              opacity: 0.19,
              backgroundColor: "#e0f2fe",
              border: "3px solid #0284c7",
              borderRadius: "24px",
              display: "flex",
              alignItems: "center",
              padding: "0 34px",
              gap: "24px",
            }}
          >
            <div
              style={{
                width: "84px",
                height: "84px",
                borderRadius: "20px",
                background: "linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <svg width="60" height="60" viewBox="0 0 100 100" fill="none">
                <path
                  d="M12 82L36 16L54 64L74 16L90 82"
                  stroke="#ffffff"
                  strokeWidth="10.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path d="M22 58H37" stroke="#bae6fd" strokeWidth="10.5" strokeLinecap="round" />
              </svg>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ display: "flex", alignItems: "flex-start" }}>
                <span style={{ fontSize: "52px", fontWeight: 900, color: "#0f172a", lineHeight: "1" }}>
                  Aspire
                </span>
                <span style={{ fontSize: "52px", fontWeight: 900, color: "#0284c7", lineHeight: "1" }}>
                  Mint
                </span>
                <span style={{ fontSize: "20px", fontWeight: 800, color: "#0284c7", marginLeft: "4px" }}>
                  ™
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <div
                  style={{
                    width: "22px",
                    height: "22px",
                    borderRadius: "9999px",
                    backgroundColor: "#059669",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </div>
                <span style={{ fontSize: "17px", fontWeight: 800, color: "#065f46" }}>
                  VERIFIED PROOF  •  ASPIREMINT.IN
                </span>
              </div>
            </div>
          </div>

          {/* Left Product Column */}
          <div
            style={{
              position: "relative",
              width: "485px",
              display: "flex",
              flexDirection: "column",
              padding: "32px 36px",
              borderRight: "1px solid #f0f0f0",
            }}
          >
            <div
              style={{
                width: "100%",
                height: "310px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: "22px",
              }}
            >
              {base64ProductImage ? (
                <img
                  src={base64ProductImage}
                  width="300"
                  height="300"
                  style={{ maxHeight: "300px", maxWidth: "300px", objectFit: "contain" }}
                />
              ) : (
                <div
                  style={{
                    width: "240px",
                    height: "240px",
                    borderRadius: "14px",
                    border: "2px dashed #93c5fd",
                    backgroundColor: "#f8fafc",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#2874f0",
                    fontSize: "16px",
                    fontWeight: 700,
                  }}
                >
                  Flipkart Product
                </div>
              )}
            </div>

            <span
              style={{
                fontSize: "16.5px",
                fontWeight: 500,
                color: "#212121",
                marginBottom: "10px",
                lineHeight: "1.4",
              }}
            >
              {productTitle}
            </span>

            {fAssured && (
              <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "10px" }}>
                <div
                  style={{
                    width: "20px",
                    height: "22px",
                    borderRadius: "4px",
                    backgroundColor: "#2874f0",
                    color: "#ffe500",
                    fontSize: "14px",
                    fontWeight: 900,
                    fontStyle: "italic",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  f
                </div>
                <span style={{ color: "#2874f0", fontSize: "15px", fontWeight: 700, fontStyle: "italic" }}>
                  Assured
                </span>
              </div>
            )}

            {displayPrice && (
              <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "4px" }}>
                <div style={{ display: "flex", alignItems: "center", fontSize: "22px", fontWeight: 800, color: "#212121" }}>
                  <svg width="15" height="20" viewBox="0 0 24 24" fill="none" stroke="#212121" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: "2px" }}>
                    <path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8" />
                  </svg>
                  <span>{displayPrice}</span>
                </div>
                {displayMrp && (
                  <div style={{ display: "flex", alignItems: "center", fontSize: "15.5px", color: "#878787", textDecoration: "line-through" }}>
                    <svg width="11" height="14" viewBox="0 0 24 24" fill="none" stroke="#878787" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: "1px" }}>
                      <path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8" />
                    </svg>
                    <span>{displayMrp}</span>
                  </div>
                )}
                {displayDiscount && (
                  <span style={{ fontSize: "15px", fontWeight: 700, color: "#388e3c" }}>{displayDiscount}</span>
                )}
              </div>
            )}
          </div>

          {/* Right Review Column */}
          <div style={{ position: "relative", flex: 1, display: "flex", flexDirection: "column", padding: "36px 44px" }}>
            <span style={{ fontSize: "25px", fontWeight: 600, color: "#212121", marginBottom: "22px" }}>
              Customer Review
            </span>

            <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "16px" }}>
              <div
                style={{
                  backgroundColor: numRating >= 4 ? "#388e3c" : numRating === 3 ? "#ff9f00" : "#d32f2f",
                  color: "#ffffff",
                  fontSize: "14px",
                  fontWeight: 700,
                  padding: "3px 10px",
                  borderRadius: "4px",
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                <span>{rating}</span>
                <svg width="11" height="11" viewBox="0 0 24 24" fill="#ffffff">
                  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                </svg>
              </div>
              <span style={{ fontSize: "18px", fontWeight: 700, color: "#212121" }}>{title}</span>
            </div>

            <div
              style={{
                display: "flex",
                fontSize: "16.5px",
                lineHeight: "1.55",
                color: "#212121",
                marginBottom: "18px",
                whiteSpace: "pre-wrap",
                maxHeight: "140px",
                overflow: "hidden",
              }}
            >
              {text}
            </div>

            {base64Photos.length > 0 && (
              <div style={{ display: "flex", gap: "12px", marginBottom: "18px" }}>
                {base64Photos.map((pUrl, idx) => (
                  <img
                    key={idx}
                    src={pUrl}
                    width="80"
                    height="80"
                    style={{
                      width: "80px",
                      height: "80px",
                      borderRadius: "4px",
                      objectFit: "cover",
                      border: "1px solid #e0e0e0",
                    }}
                  />
                ))}
              </div>
            )}

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                fontSize: "14.5px",
                color: "#878787",
                paddingTop: "12px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <span style={{ fontWeight: 500, color: "#878787" }}>{name}</span>
                {verified && (
                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <div
                      style={{
                        width: "15px",
                        height: "15px",
                        borderRadius: "9999px",
                        backgroundColor: "#878787",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="4">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    </div>
                    <span>Certified Buyer</span>
                  </div>
                )}
                <span>{date}</span>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "20px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#878787" strokeWidth="2">
                    <path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3" />
                  </svg>
                  <span>{helpful}</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#878787" strokeWidth="2">
                    <path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3zm7-13h3a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-3" />
                  </svg>
                  <span>{dislikes}</span>
                </div>
              </div>
            </div>

            <div style={{ display: "flex", borderTop: "1px solid #f0f0f0", marginTop: "auto", paddingTop: "22px" }}>
              <span style={{ color: "#2874f0", fontSize: "17.5px", fontWeight: 600 }}>
                View all reviews of the product
              </span>
            </div>
          </div>
        </div>

        {/* 4. FLIPKART FOOTER */}
        <div
          style={{
            height: "218px",
            backgroundColor: "#172337",
            display: "flex",
            justifyContent: "space-between",
            padding: "28px 100px",
            color: "#ffffff",
            fontSize: "12.5px",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <span style={{ color: "#878787", fontWeight: 600, marginBottom: "5px" }}>ABOUT</span>
            <span>Contact Us</span>
            <span>About Us</span>
            <span>Careers</span>
            <span>Flipkart Stories</span>
            <span>Press</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <span style={{ color: "#878787", fontWeight: 600, marginBottom: "5px" }}>GROUP COMPANIES</span>
            <span>Myntra</span>
            <span>Cleartrip</span>
            <span>Shopsy</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <span style={{ color: "#878787", fontWeight: 600, marginBottom: "5px" }}>HELP</span>
            <span>Payments</span>
            <span>Shipping</span>
            <span>Cancellation &amp; Returns</span>
            <span>FAQ</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <span style={{ color: "#878787", fontWeight: 600, marginBottom: "5px" }}>CONSUMER POLICY</span>
            <span>Cancellation &amp; Returns</span>
            <span>Terms Of Use</span>
            <span>Security</span>
            <span>Privacy</span>
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "5px",
              width: "340px",
              borderLeft: "1px solid #454d5e",
              paddingLeft: "28px",
            }}
          >
            <span style={{ color: "#878787", fontWeight: 600, marginBottom: "5px" }}>Mail Us:</span>
            <span style={{ lineHeight: "1.45" }}>
              Flipkart Internet Private Limited, Buildings Alyssa, Begonia &amp; Clove Embassy Tech Village,
              Outer Ring Road, Devarabeesanahalli Village, Bengaluru, 560103, Karnataka, India
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "5px", width: "340px", paddingLeft: "16px" }}>
            <span style={{ color: "#878787", fontWeight: 600, marginBottom: "5px" }}>Registered Office Address:</span>
            <span style={{ lineHeight: "1.45" }}>
              Flipkart Internet Private Limited, Buildings Alyssa, Begonia &amp; Clove Embassy Tech Village,
              Outer Ring Road, Devarabeesanahalli Village, Bengaluru, 560103, Karnataka, India. CIN : U51109KA2012PTC066107
            </span>
          </div>
        </div>
      </div>
    ),
    {
      width: 1920,
      height: 1080,
    }
  );

  response.headers.set(
    "Cache-Control",
    "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800"
  );

  if (shouldDownload) {
    response.headers.set(
      "Content-Disposition",
      `attachment; filename="aspiremint-flipkart-review-${Date.now()}.png"`
    );
  }

  return response;
}

export async function GET(req: NextRequest) {
  return handleScreenshotRequest(req);
}

export async function POST(req: NextRequest) {
  return handleScreenshotRequest(req);
}
