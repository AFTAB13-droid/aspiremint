import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import connectToDatabase from "@/lib/db";
import { WhatsAppQueue } from "@/modules/whatsapp/whatsappQueue.model";
import {
  getWhatsAppConfigStatus,
  sendWhatsAppMessage,
  getServiceConfig,
  flushWhatsAppQueue,
} from "@/services/whatsappService";

export const dynamic = "force-dynamic";

async function getQueueStats() {
  try {
    await connectToDatabase();
    const [pending, sent, failed, recent] = await Promise.all([
      WhatsAppQueue.countDocuments({ status: "PENDING" }),
      WhatsAppQueue.countDocuments({ status: "SENT" }),
      WhatsAppQueue.countDocuments({ status: "FAILED" }),
      WhatsAppQueue.find({})
        .sort({ createdAt: -1 })
        .limit(8)
        .select("phone buyerName eventType orderId status attempts lastError createdAt")
        .lean(),
    ]);
    return { pending, sent, failed, recent };
  } catch (err) {
    return { pending: 0, sent: 0, failed: 0, recent: [] };
  }
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    const role = (session?.user as any)?.role;
    if (!session || (role !== "ADMIN" && role !== "SUBADMIN")) {
      return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    const [status, queue] = await Promise.all([getWhatsAppConfigStatus(), getQueueStats()]);

    return NextResponse.json({
      success: true,
      data: {
        ...status,
        queue,
      },
    });
  } catch (error: any) {
    console.error("Admin WhatsApp Status API Error:", error);
    return NextResponse.json(
      { success: false, message: error.message || "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    const role = (session?.user as any)?.role;
    if (!session || (role !== "ADMIN" && role !== "SUBADMIN")) {
      return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { action } = body;

    if (action === "check") {
      const [status, queue] = await Promise.all([getWhatsAppConfigStatus(), getQueueStats()]);
      return NextResponse.json({
        success: true,
        data: { ...status, queue },
      });
    }

    if (action === "pair") {
      const config = getServiceConfig();
      if (config.provider !== "OPENWA" || !config.openwaBaseUrl || !config.openwaApiKey) {
        return NextResponse.json(
          {
            success: false,
            message: "OPENWA_BASE_URL and OPENWA_API_KEY must be set in Vercel Environment Variables first.",
          },
          { status: 400 }
        );
      }

      const phone = String(body.phone || "").replace(/\D/g, "");
      if (phone.length < 10) {
        return NextResponse.json(
          { success: false, message: "Enter spare WhatsApp number with country code (e.g. 919876543210)." },
          { status: 400 }
        );
      }

      const res = await fetch(`${config.openwaBaseUrl}/api/pair`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": config.openwaApiKey,
        },
        body: JSON.stringify({ phone }),
        signal: AbortSignal.timeout(12000),
      });
      const json = await res.json().catch(() => ({}));
      return NextResponse.json(json, { status: res.ok ? 200 : res.status });
    }

    if (action === "logout") {
      const config = getServiceConfig();
      if (config.provider !== "OPENWA" || !config.openwaBaseUrl || !config.openwaApiKey) {
        return NextResponse.json(
          { success: false, message: "OpenWA gateway is not configured." },
          { status: 400 }
        );
      }

      const res = await fetch(`${config.openwaBaseUrl}/api/logout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": config.openwaApiKey,
        },
        signal: AbortSignal.timeout(10000),
      });
      const json = await res.json().catch(() => ({}));
      return NextResponse.json(json, { status: res.ok ? 200 : res.status });
    }

    if (action === "flush-queue") {
      const result = await flushWhatsAppQueue(25);
      const queue = await getQueueStats();
      return NextResponse.json({
        success: true,
        result,
        queue,
        message: `Processed ${result.processed} queued job(s): ${result.sent} sent, ${result.failed} failed.`,
      });
    }

    if (action === "send-test") {
      const { toPhone, message } = body;
      if (!toPhone || !message) {
        return NextResponse.json(
          { success: false, message: "Recipient phone and message text are required." },
          { status: 400 }
        );
      }

      const sendResult = await sendWhatsAppMessage(toPhone, message, "Admin Test", {
        skipQueueFallback: true,
      });
      return NextResponse.json(sendResult);
    }

    return NextResponse.json({ success: false, message: `Unknown action "${action}"` }, { status: 400 });
  } catch (error: any) {
    console.error("Admin WhatsApp Action API Error:", error);
    return NextResponse.json(
      { success: false, message: error.message || "Failed to process request" },
      { status: 500 }
    );
  }
}
