import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const ALLOWED_DOMAINS = [
  "flixcart.com",
  "shopsy.in",
  "cloudinary.com",
  "res.cloudinary.com",
];

function buildImageFallbackUrls(originalUrl: string): string[] {
  const candidates = [originalUrl];

  // Auto-recover across Flipkart CDN shards and resolutions if one fails
  if (originalUrl.includes("flixcart.com")) {
    const subdomains = ["rukminim2.flixcart.com", "rukmini1.flixcart.com", "rukminim1.flixcart.com"];
    for (const sub of subdomains) {
      const swapped = originalUrl.replace(/rukmini[m12]+\.flixcart\.com/i, sub);
      if (!candidates.includes(swapped)) candidates.push(swapped);
    }
    const cleanNoQuery = originalUrl.split("?")[0];
    if (!candidates.includes(cleanNoQuery)) candidates.push(cleanNoQuery);
  }

  return candidates;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const imageUrl = searchParams.get("url")?.trim();
  const format = searchParams.get("format")?.trim().toLowerCase();

  if (!imageUrl) {
    return NextResponse.json({ error: "Missing url parameter" }, { status: 400 });
  }

  try {
    const parsed = new URL(imageUrl);
    const isAllowed = ALLOWED_DOMAINS.some((domain) =>
      parsed.hostname.endsWith(domain)
    );

    if (!isAllowed) {
      return NextResponse.json({ error: "Domain not allowed" }, { status: 403 });
    }

    const acceptHeader =
      format === "jpeg"
        ? "image/jpeg,image/png,*/*;q=0.8"
        : "image/avif,image/webp,image/apng,image/jpeg,image/png,*/*;q=0.8";

    const candidates = buildImageFallbackUrls(imageUrl);

    for (const candidate of candidates) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        const response = await fetch(candidate, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            Accept: acceptHeader,
          },
          signal: controller.signal,
          cache: "force-cache",
        });
        clearTimeout(timeout);

        if (response.ok) {
          const contentType = response.headers.get("content-type") || "image/jpeg";
          const arrayBuffer = await response.arrayBuffer();
          if (arrayBuffer.byteLength > 200) {
            return new NextResponse(arrayBuffer, {
              status: 200,
              headers: {
                "Content-Type": contentType,
                "Cache-Control": "public, max-age=86400, s-maxage=86400, immutable",
                "Access-Control-Allow-Origin": "*",
              },
            });
          }
        }
      } catch {}
    }

    return NextResponse.json({ error: "Upstream image unavailable" }, { status: 404 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Proxy error" },
      { status: 500 }
    );
  }
}
