/**
 * Client-Side Instant 1920x1080 Flipkart Review Screenshot Generator
 * Matches authentic Flipkart desktop layout + ONE centered PDF-style "AspireMint™ Verified Proof" watermark.
 * Zero overlapping text/photos, CORS-proof image loading via cache-busted fetch + proxy fallback.
 */

export interface ReviewProofData {
  authorName: string;
  rating: number | string;
  reviewTitle: string;
  reviewText: string;
  reviewDate: string;
  helpfulCount?: number | string;
  dislikesCount?: number | string;
  verified?: boolean;
  images?: string[];
  productTitle: string;
  productImageUrl: string;
  price?: number | string;
  mrp?: number | string;
  discount?: string;
  fAssured?: boolean;
}

export async function generateFlipkartProofBlob(
  data: ReviewProofData
): Promise<Blob> {
  if (typeof window === "undefined") {
    throw new Error("Canvas generator is only available in browser context");
  }

  const canvas = document.createElement("canvas");
  canvas.width = 1920;
  canvas.height = 1080;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not initialize 2D canvas context");
  }

  const fontBase =
    'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

  // 1. White Canvas Base
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 1920, 1080);

  // 2. Top Official Flipkart Blue Navbar (y: 0..58)
  ctx.fillStyle = "#2874f0";
  ctx.fillRect(0, 0, 1920, 58);

  // Flipkart Logo + Explore Plus
  ctx.fillStyle = "#ffffff";
  ctx.font = `italic 900 22px ${fontBase}`;
  ctx.fillText("Flipkart", 260, 31);

  ctx.font = `italic 600 11.5px ${fontBase}`;
  ctx.fillStyle = "#f0f0f0";
  ctx.fillText("Explore", 260, 47);
  ctx.fillStyle = "#ffe500";
  ctx.font = `italic 700 11.5px ${fontBase}`;
  ctx.fillText("Plus", 304, 47);
  drawStar(ctx, 334, 43, 4.5, "#ffe500");

  // Search Bar
  const searchX = 400;
  const searchW = 620;
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, searchX, 10, searchW, 38, 2);
  ctx.fill();

  ctx.fillStyle = "#878787";
  ctx.font = `400 14.5px ${fontBase}`;
  ctx.fillText("Search for products, brands and more", searchX + 18, 34);

  ctx.strokeStyle = "#2874f0";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(searchX + searchW - 26, 27, 6.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(searchX + searchW - 21, 32);
  ctx.lineTo(searchX + searchW - 14, 39);
  ctx.stroke();

  // Top Nav Right Links
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, 1080, 13, 128, 32, 2);
  ctx.fill();
  ctx.fillStyle = "#2874f0";
  ctx.font = `700 14.5px ${fontBase}`;
  ctx.textAlign = "center";
  ctx.fillText("Login", 1144, 34);
  ctx.textAlign = "left";

  ctx.fillStyle = "#ffffff";
  ctx.font = `600 14.5px ${fontBase}`;
  ctx.fillText("Become a Seller", 1244, 34);
  ctx.fillText("More ⌄", 1404, 34);
  drawCartIcon(ctx, 1498, 22, "#ffffff");
  ctx.fillText("Cart", 1522, 34);

  // 3. Subheader Categories Row (y: 58..100)
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 58, 1920, 42);
  ctx.strokeStyle = "#e0e0e0";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 100);
  ctx.lineTo(1920, 100);
  ctx.stroke();

  ctx.fillStyle = "#212121";
  ctx.font = `600 13.5px ${fontBase}`;
  const categories = [
    "Electronics ⌄",
    "TVs & Appliances ⌄",
    "Men ⌄",
    "Women ⌄",
    "Baby & Kids ⌄",
    "Home & Furniture ⌄",
    "Sports, Books & More ⌄",
    "Flights",
    "Offer Zone",
  ];
  let catX = 110;
  for (const cat of categories) {
    ctx.fillText(cat, catX, 84);
    catX += cat.length > 16 ? 215 : cat.length > 11 ? 185 : 158;
  }

  // 4. Main White Desktop Content Area (y: 100..862)
  const contentY = 100;
  const footerY = 862;
  const colDividerX = 485;

  ctx.strokeStyle = "#f0f0f0";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(colDividerX, contentY);
  ctx.lineTo(colDividerX, footerY);
  ctx.stroke();

  // Single Centered PDF-Style Anti-Crop Trademark Underlay (spans review text & buyer row so it cannot be cropped)
  drawAspireMintCenterWatermark(ctx, 1000, 355, fontBase);

  // LEFT COLUMN: Product Photo, Title, Strict fAssured Badge, Pricing
  const leftPad = 36;
  let imageDrawn = false;
  if (data.productImageUrl) {
    try {
      const img = await loadImageCorsSafe(data.productImageUrl);
      const maxW = 340;
      const maxH = 310;
      let drawW = img.width || maxW;
      let drawH = img.height || maxH;
      const scale = Math.min(maxW / drawW, maxH / drawH);
      drawW *= scale;
      drawH *= scale;
      const imgX = leftPad + (410 - drawW) / 2;
      const imgY = contentY + 34 + (maxH - drawH) / 2;
      ctx.drawImage(img, imgX, imgY, drawW, drawH);
      imageDrawn = true;
    } catch (err) {
      console.warn("Product image draw error:", err);
    }
  }

  if (!imageDrawn) {
    ctx.strokeStyle = "#93c5fd";
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    roundRect(ctx, leftPad + 75, contentY + 60, 260, 250, 14);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#2874f0";
    ctx.font = `700 16px ${fontBase}`;
    ctx.textAlign = "center";
    ctx.fillText("Flipkart Product", leftPad + 205, contentY + 190);
    ctx.textAlign = "left";
  }

  // Product Title (max 2 lines)
  const prodTitleY = contentY + 390;
  ctx.fillStyle = "#212121";
  ctx.font = `500 16.5px ${fontBase}`;
  const afterTitleY = wrapText(
    ctx,
    data.productTitle || "Flipkart Product",
    leftPad,
    prodTitleY,
    415,
    24,
    2
  );

  // Strict Flipkart Assured Badge (only when explicitly true)
  let pricingAnchorY = afterTitleY + 34;
  if (data.fAssured === true) {
    drawFlipkartAssuredBadge(ctx, leftPad, afterTitleY + 12, fontBase);
    pricingAnchorY = afterTitleY + 56;
  }

  // Pricing row
  const cleanPrice = String(data.price || "").replace(/[^0-9]/g, "");
  if (cleanPrice) {
    const formattedPrice = "₹" + parseInt(cleanPrice, 10).toLocaleString("en-IN");
    ctx.font = `700 22px ${fontBase}`;
    ctx.fillStyle = "#212121";
    ctx.fillText(formattedPrice, leftPad, pricingAnchorY);

    let priceOffset = leftPad + ctx.measureText(formattedPrice).width + 12;

    const cleanMrp = String(data.mrp || "").replace(/[^0-9]/g, "");
    if (cleanMrp && parseInt(cleanMrp, 10) > parseInt(cleanPrice, 10)) {
      const formattedMrp = "₹" + parseInt(cleanMrp, 10).toLocaleString("en-IN");
      ctx.font = `400 15.5px ${fontBase}`;
      ctx.fillStyle = "#878787";
      ctx.fillText(formattedMrp, priceOffset, pricingAnchorY - 1);
      const mrpWidth = ctx.measureText(formattedMrp).width;
      ctx.strokeStyle = "#878787";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(priceOffset, pricingAnchorY - 5.5);
      ctx.lineTo(priceOffset + mrpWidth, pricingAnchorY - 5.5);
      ctx.stroke();
      priceOffset += mrpWidth + 12;
    }

    if (data.discount) {
      ctx.font = `700 15px ${fontBase}`;
      ctx.fillStyle = "#388e3c";
      ctx.fillText(data.discount, priceOffset, pricingAnchorY - 1);
    }
  }

  // RIGHT COLUMN: Customer Review (Dynamic vertical positioning — zero overlap)
  const rightX = colDividerX + 42;
  const headingY = contentY + 58;
  ctx.fillStyle = "#212121";
  ctx.font = `600 25px ${fontBase}`;
  ctx.fillText("Customer Review", rightX, headingY);

  const ratingY = headingY + 48;
  const numRating = parseInt(String(data.rating), 10) || 5;
  const ratingBg =
    numRating >= 4 ? "#388e3c" : numRating === 3 ? "#ff9f00" : "#d32f2f";

  ctx.fillStyle = ratingBg;
  roundRect(ctx, rightX, ratingY - 19, 48, 25, 4);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.font = `700 14px ${fontBase}`;
  ctx.fillText(`${numRating}`, rightX + 10, ratingY - 1);
  drawStar(ctx, rightX + 32, ratingY - 6, 5.5, "#ffffff");

  ctx.fillStyle = "#212121";
  ctx.font = `700 18px ${fontBase}`;
  ctx.fillText(data.reviewTitle || "Super!", rightX + 62, ratingY);

  // Review Body Text (allow up to 6 lines if no photos, 4-5 lines if photos present)
  const reviewPhotos = Array.isArray(data.images) ? data.images.slice(0, 4) : [];
  const maxBodyLines = reviewPhotos.length > 0 ? 5 : 7;
  const bodyY = ratingY + 38;
  ctx.fillStyle = "#212121";
  ctx.font = `400 16.5px ${fontBase}`;
  const bodyText =
    data.reviewText || "Quality meets expectations. Recommended purchase.";
  const afterBodyY = wrapText(ctx, bodyText, rightX, bodyY, 1320, 26, maxBodyLines);

  // Photo Thumbnails (loaded via CORS-safe loader)
  let currentCursorY = afterBodyY + 36;
  if (reviewPhotos.length > 0) {
    const thumbSize = 80;
    const thumbY = afterBodyY + 18;
    const loadedThumbs = await Promise.all(
      reviewPhotos.map((u) => loadImageCorsSafe(u).catch(() => null))
    );
    let thumbX = rightX;
    let anyThumbDrawn = false;
    for (const tImg of loadedThumbs) {
      if (!tImg) continue;
      anyThumbDrawn = true;
      ctx.save();
      roundRect(ctx, thumbX, thumbY, thumbSize, thumbSize, 4);
      ctx.clip();
      ctx.drawImage(tImg, thumbX, thumbY, thumbSize, thumbSize);
      ctx.restore();
      ctx.strokeStyle = "#e0e0e0";
      ctx.lineWidth = 1;
      roundRect(ctx, thumbX, thumbY, thumbSize, thumbSize, 4);
      ctx.stroke();
      thumbX += thumbSize + 12;
    }
    if (anyThumbDrawn) {
      currentCursorY = thumbY + thumbSize + 32;
    }
  }

  // Reviewer Metadata Row (strictly positioned below text & photos, safely above footer)
  const reviewerY = Math.min(currentCursorY, footerY - 125);
  ctx.fillStyle = "#878787";
  ctx.font = `500 14.5px ${fontBase}`;
  const author = data.authorName || "Verified Customer";
  ctx.fillText(author, rightX, reviewerY);

  let metaOffset = rightX + ctx.measureText(author).width + 14;
  if (data.verified !== false) {
    ctx.fillStyle = "#878787";
    ctx.beginPath();
    ctx.arc(metaOffset + 7, reviewerY - 4.5, 7.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(metaOffset + 3.5, reviewerY - 4.5);
    ctx.lineTo(metaOffset + 6.5, reviewerY - 1.5);
    ctx.lineTo(metaOffset + 11, reviewerY - 7.5);
    ctx.stroke();

    metaOffset += 20;
    ctx.fillStyle = "#878787";
    ctx.font = `500 14.5px ${fontBase}`;
    ctx.fillText("Certified Buyer", metaOffset, reviewerY);
    metaOffset += ctx.measureText("Certified Buyer").width + 14;
  }

  ctx.fillStyle = "#878787";
  ctx.font = `400 14.5px ${fontBase}`;
  ctx.fillText(data.reviewDate || "Recent Order", metaOffset, reviewerY);

  // Thumbs up / down on right side
  const helpfulCount =
    data.helpfulCount !== undefined ? String(data.helpfulCount) : "0";
  const dislikesCount =
    data.dislikesCount !== undefined ? String(data.dislikesCount) : "0";
  const thumbsX = 1745;
  drawThumbIcon(ctx, thumbsX, reviewerY - 12, true, "#878787");
  ctx.fillStyle = "#878787";
  ctx.font = `500 14.5px ${fontBase}`;
  ctx.fillText(helpfulCount, thumbsX + 22, reviewerY);

  drawThumbIcon(ctx, thumbsX + 68, reviewerY - 11, false, "#878787");
  ctx.fillText(dislikesCount, thumbsX + 90, reviewerY);

  // Divider above "View all reviews of the product"
  const viewAllDividerY = Math.min(Math.max(reviewerY + 34, contentY + 495), footerY - 82);
  ctx.strokeStyle = "#f0f0f0";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(colDividerX, viewAllDividerY);
  ctx.lineTo(1920, viewAllDividerY);
  ctx.stroke();

  ctx.fillStyle = "#2874f0";
  ctx.font = `600 17.5px ${fontBase}`;
  ctx.fillText("View all reviews of the product", rightX, viewAllDividerY + 44);

  // 5. Full Official Flipkart Dark Navy Footer (y: 862..1080)
  const footerH = 218;
  ctx.fillStyle = "#172337";
  ctx.fillRect(0, footerY, 1920, footerH);

  const footerCols = [
    {
      x: 100,
      head: "ABOUT",
      lines: ["Contact Us", "About Us", "Careers", "Flipkart Stories", "Press"],
    },
    {
      x: 330,
      head: "GROUP COMPANIES",
      lines: ["Myntra", "Cleartrip", "Shopsy"],
    },
    {
      x: 560,
      head: "HELP",
      lines: ["Payments", "Shipping", "Cancellation & Returns", "FAQ"],
    },
    {
      x: 790,
      head: "CONSUMER POLICY",
      lines: ["Cancellation & Returns", "Terms Of Use", "Security", "Privacy"],
    },
  ];

  for (const col of footerCols) {
    ctx.fillStyle = "#878787";
    ctx.font = `600 12.5px ${fontBase}`;
    ctx.fillText(col.head, col.x, footerY + 38);
    ctx.fillStyle = "#ffffff";
    ctx.font = `500 12.5px ${fontBase}`;
    col.lines.forEach((line, idx) => {
      ctx.fillText(line, col.x, footerY + 66 + idx * 23);
    });
  }

  ctx.strokeStyle = "#454d5e";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(1010, footerY + 34);
  ctx.lineTo(1010, footerY + footerH - 26);
  ctx.stroke();

  const mailLines = [
    "Flipkart Internet Private Limited,",
    "Buildings Alyssa, Begonia &",
    "Clove Embassy Tech Village,",
    "Outer Ring Road, Devarabeesanahalli Village,",
    "Bengaluru, 560103, Karnataka, India",
  ];
  ctx.fillStyle = "#878787";
  ctx.font = `600 12.5px ${fontBase}`;
  ctx.fillText("Mail Us:", 1045, footerY + 38);
  ctx.fillStyle = "#ffffff";
  ctx.font = `400 12.5px ${fontBase}`;
  mailLines.forEach((l, i) => ctx.fillText(l, 1045, footerY + 66 + i * 22));

  const regLines = [
    "Flipkart Internet Private Limited,",
    "Buildings Alyssa, Begonia &",
    "Clove Embassy Tech Village,",
    "Outer Ring Road, Devarabeesanahalli Village,",
    "Bengaluru, 560103, Karnataka, India",
    "CIN : U51109KA2012PTC066107",
  ];
  ctx.fillStyle = "#878787";
  ctx.font = `600 12.5px ${fontBase}`;
  ctx.fillText("Registered Office Address:", 1460, footerY + 38);
  ctx.fillStyle = "#ffffff";
  ctx.font = `400 12.5px ${fontBase}`;
  regLines.forEach((l, i) => ctx.fillText(l, 1460, footerY + 66 + i * 22));

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Canvas toBlob produced null"));
      },
      "image/png",
      0.95
    );
  });
}

export async function generateFlipkartProofDataUrl(
  data: ReviewProofData
): Promise<string> {
  const blob = await generateFlipkartProofBlob(data);
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ""));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function drawAspireMintCenterWatermark(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  fontBase: string
) {
  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate((-16 * Math.PI) / 180);
  ctx.globalAlpha = 0.19;

  const stampW = 680;
  const stampH = 152;
  const stampX = -stampW / 2;
  const stampY = -stampH / 2;

  // Soft security tint & outer double-border trademark seal
  ctx.fillStyle = "#e0f2fe";
  roundRect(ctx, stampX, stampY, stampW, stampH, 24);
  ctx.fill();

  ctx.strokeStyle = "#0284c7";
  ctx.lineWidth = 3;
  roundRect(ctx, stampX, stampY, stampW, stampH, 24);
  ctx.stroke();

  ctx.save();
  ctx.strokeStyle = "#0ea5e9";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([7, 5]);
  roundRect(ctx, stampX + 8, stampY + 8, stampW - 16, stampH - 16, 18);
  ctx.stroke();
  ctx.restore();

  // Official AspireMint "M" Vector Emblem
  const iconSize = 84;
  const iconX = stampX + 34;
  const iconY = -iconSize / 2;
  const iconGrad = ctx.createLinearGradient(
    iconX,
    iconY,
    iconX + iconSize,
    iconY + iconSize
  );
  iconGrad.addColorStop(0, "#0ea5e9");
  iconGrad.addColorStop(1, "#2563eb");
  ctx.fillStyle = iconGrad;
  roundRect(ctx, iconX, iconY, iconSize, iconSize, 20);
  ctx.fill();

  const s = iconSize / 100;
  ctx.save();
  ctx.translate(iconX, iconY);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 10.5 * s;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(12 * s, 82 * s);
  ctx.lineTo(36 * s, 16 * s);
  ctx.lineTo(54 * s, 64 * s);
  ctx.lineTo(74 * s, 16 * s);
  ctx.lineTo(90 * s, 82 * s);
  ctx.stroke();
  ctx.strokeStyle = "#bae6fd";
  ctx.beginPath();
  ctx.moveTo(22 * s, 58 * s);
  ctx.lineTo(37 * s, 58 * s);
  ctx.stroke();
  ctx.restore();

  // Wordmark: AspireMint™
  const textX = iconX + iconSize + 24;
  const titleY = -2;
  ctx.textBaseline = "alphabetic";
  ctx.font = `900 54px ${fontBase}`;
  ctx.fillStyle = "#0f172a";
  ctx.fillText("Aspire", textX, titleY);
  const aspireW = ctx.measureText("Aspire").width;

  const mintGrad = ctx.createLinearGradient(textX + aspireW, titleY - 40, textX + aspireW + 140, titleY);
  mintGrad.addColorStop(0, "#0284c7");
  mintGrad.addColorStop(1, "#059669");
  ctx.fillStyle = mintGrad;
  ctx.fillText("Mint", textX + aspireW, titleY);
  const mintW = ctx.measureText("Mint").width;

  ctx.font = `800 22px ${fontBase}`;
  ctx.fillStyle = "#0284c7";
  ctx.fillText("™", textX + aspireW + mintW + 4, titleY - 26);

  // Verified Seal Sub-Label
  const subY = 34;
  ctx.fillStyle = "#059669";
  ctx.beginPath();
  ctx.arc(textX + 11, subY - 6, 11, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(textX + 5.5, subY - 6);
  ctx.lineTo(textX + 9.5, subY - 2);
  ctx.lineTo(textX + 16.5, subY - 10);
  ctx.stroke();

  ctx.fillStyle = "#065f46";
  ctx.font = `800 17.5px ${fontBase}`;
  ctx.fillText("VERIFIED PROOF  •  ASPIREMINT.IN", textX + 30, subY);

  ctx.restore();
}

/**
 * Loads an image safely into Canvas without tainting or hitting non-CORS browser cache poison.
 * Strategy: same-origin proxy first (0 CORS failure, CDN shard fallbacks) -> direct CORS no-store fallback.
 */
async function loadImageCorsSafe(url: string): Promise<HTMLImageElement> {
  if (!url) throw new Error("Empty image URL");

  if (url.startsWith("data:") || url.startsWith("blob:")) {
    return decodeBlobToImage(await (await fetch(url)).blob());
  }

  // 1. Try direct fetch bypassing non-CORS disk cache
  try {
    const res = await fetch(url, { mode: "cors", cache: "no-store" });
    if (res.ok) {
      const blob = await res.blob();
      if (blob.size > 200) {
        return await decodeBlobToImage(blob);
      }
    }
  } catch {}

  // 2. Same-origin resilient image proxy (with CDN shard fallbacks)
  const proxyUrl = `/api/tools/image-proxy?url=${encodeURIComponent(url)}`;
  const proxyRes = await fetch(proxyUrl);
  if (!proxyRes.ok) {
    throw new Error(`Image proxy returned ${proxyRes.status}`);
  }
  const proxyBlob = await proxyRes.blob();
  return decodeBlobToImage(proxyBlob);
}

function decodeBlobToImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const blobUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(blobUrl);
      resolve(img);
    };
    img.onerror = (e) => {
      URL.revokeObjectURL(blobUrl);
      reject(e);
    };
    img.src = blobUrl;
  });
}

function drawFlipkartAssuredBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  fontBase: string
) {
  ctx.fillStyle = "#2874f0";
  roundRect(ctx, x, y, 20, 22, 4);
  ctx.fill();
  ctx.fillStyle = "#ffe500";
  ctx.font = `italic 900 14px ${fontBase}`;
  ctx.fillText("f", x + 6, y + 16);
  ctx.fillStyle = "#2874f0";
  ctx.font = `italic 700 15px ${fontBase}`;
  ctx.fillText("Assured", x + 26, y + 16);
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerRadius: number,
  color: string
) {
  const innerRadius = outerRadius * 0.45;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

function drawCartIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string
) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + 4, y);
  ctx.lineTo(x + 7, y + 10);
  ctx.lineTo(x + 17, y + 10);
  ctx.lineTo(x + 19, y + 3);
  ctx.lineTo(x + 5, y + 3);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + 8, y + 14, 1.5, 0, Math.PI * 2);
  ctx.arc(x + 16, y + 14, 1.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawThumbIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  up: boolean,
  color: string
) {
  ctx.save();
  ctx.fillStyle = color;
  if (!up) {
    ctx.translate(x + 7, y + 8);
    ctx.scale(1, -1);
    ctx.translate(-(x + 7), -(y + 8));
  }
  ctx.fillRect(x, y + 6, 3.5, 9);
  ctx.beginPath();
  ctx.moveTo(x + 5, y + 6);
  ctx.lineTo(x + 8.5, y);
  ctx.lineTo(x + 10.5, y);
  ctx.lineTo(x + 10, y + 5);
  ctx.lineTo(x + 15, y + 5);
  ctx.lineTo(x + 13.5, y + 15);
  ctx.lineTo(x + 5, y + 15);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number = 4
): number {
  const words = text.split(/\s+/);
  let line = "";
  let currentY = y;
  let lineCount = 0;

  for (let n = 0; n < words.length; n++) {
    const testLine = line + words[n] + " ";
    const testWidth = ctx.measureText(testLine).width;

    if (testWidth > maxWidth && n > 0) {
      lineCount++;
      if (lineCount >= maxLines) {
        ctx.fillText(line.trim() + "...", x, currentY);
        return currentY;
      }
      ctx.fillText(line, x, currentY);
      line = words[n] + " ";
      currentY += lineHeight;
    } else {
      line = testLine;
    }
  }

  if (lineCount < maxLines && line) {
    ctx.fillText(line.trim(), x, currentY);
  }

  return currentY;
}
