import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import connectToDatabase from '@/lib/db';
import { ActiveDeal } from '@/modules/brand/deal.model';
import { Brand } from '@/modules/brand/brand.model';
import { invalidateDealsCache } from '@/lib/redis';

const parsePayoutValue = (val: any) => {
  if (val === undefined || val === null || val === "" || String(val).trim().toUpperCase() === "N/A") {
    return "N/A";
  }
  const num = Number(val);
  return isNaN(num) ? "N/A" : num;
};

export async function GET(req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });

    const user = session.user as any;
    const { id } = params;
    await connectToDatabase();

    const isJuhi = user.name?.toLowerCase().includes("juhi");
    const isAdmin = user.role === 'ADMIN' || isJuhi;

    let deal = null;
    const mongoose = (await import('mongoose')).default;
    if (mongoose.Types.ObjectId.isValid(id)) {
      deal = await ActiveDeal.findById(id).lean();
    }
    
    if (!deal) {
      deal = await ActiveDeal.findOne({ productCode: id }).lean();
    }

    if (!deal) {
      return NextResponse.json({ success: false, message: 'Deal not found' }, { status: 404 });
    }

    // Allow all authenticated users with the direct link to view the deal details,
    // so they can see if it is sold out or unavailable, with buttons disabled and Notify Me enabled.
    if (user.role === 'MEDIATOR' && !isJuhi && (deal as any).isActive) {
      const isAssigned = (deal as any).assignedMediators?.some((m: any) => m.mediatorId?.toString() === user.id || m.isAll);
      if (!isAssigned) {
        return NextResponse.json({ success: false, message: 'Access denied for this deal' }, { status: 403 });
      }
    }

    let displayPayout: any = "N/A";
    if (user.role === 'MEDIATOR') {
      const medConfig = (deal as any).assignedMediators?.find((m: any) => m.mediatorId?.toString() === user.id);
      displayPayout = medConfig ? medConfig.commission : (deal as any).commission;
    } else {
      displayPayout = (deal as any).assignedMediators?.[0]?.commission;
      if (displayPayout === undefined || displayPayout === null) displayPayout = (deal as any).commission;
    }
    if (isJuhi) {
      displayPayout = (deal as any).juhiCommission;
    }

    if (displayPayout === undefined || displayPayout === null) displayPayout = "N/A";

    // Fetch up to 4 related active deals with active stock (remainingSlots > 0)
    let relatedDealsQuery: any = {
      _id: { $ne: (deal as any)._id },
      isActive: true,
      remainingSlots: { $gt: 0 }
    };

    if (user.role === 'MEDIATOR' && !isJuhi) {
      relatedDealsQuery.$or = [
        { "assignedMediators.mediatorId": user.id },
        { "assignedMediators.isAll": true }
      ];
    }

    // 1. Same brand deals first
    let relatedDocs: any[] = await ActiveDeal.find({
      ...relatedDealsQuery,
      brandName: (deal as any).brandName
    })
      .sort({ createdAt: -1 })
      .limit(4)
      .lean();

    // 2. If fewer than 4, fill with same marketplace deals
    if (relatedDocs.length < 4) {
      const existingIds = [(deal as any)._id, ...relatedDocs.map((d: any) => d._id)];
      const moreDocs = await ActiveDeal.find({
        ...relatedDealsQuery,
        _id: { $nin: existingIds },
        marketplace: (deal as any).marketplace
      })
        .sort({ remainingSlots: -1, createdAt: -1 })
        .limit(4 - relatedDocs.length)
        .lean();

      relatedDocs = [...relatedDocs, ...moreDocs];
    }

    // 3. If still fewer than 4, fill with any other active deals
    if (relatedDocs.length < 4) {
      const existingIds = [(deal as any)._id, ...relatedDocs.map((d: any) => d._id)];
      const generalDocs = await ActiveDeal.find({
        ...relatedDealsQuery,
        _id: { $nin: existingIds }
      })
        .sort({ remainingSlots: -1, createdAt: -1 })
        .limit(4 - relatedDocs.length)
        .lean();

      relatedDocs = [...relatedDocs, ...generalDocs];
    }

    const sanitizedRelatedDeals = relatedDocs.map((rel: any) => {
      let relDisplayPayout: any = "N/A";
      if (user.role === 'MEDIATOR') {
        const medConfig = rel.assignedMediators?.find((m: any) => m.mediatorId?.toString() === user.id);
        relDisplayPayout = medConfig ? medConfig.commission : rel.commission;
      } else {
        relDisplayPayout = rel.assignedMediators?.[0]?.commission;
        if (relDisplayPayout === undefined || relDisplayPayout === null) relDisplayPayout = rel.commission;
      }
      if (isJuhi) {
        relDisplayPayout = rel.juhiCommission;
      }
      if (relDisplayPayout === undefined || relDisplayPayout === null) relDisplayPayout = "N/A";

      return {
        _id: rel._id.toString(),
        productCode: rel.productCode,
        productDetails: rel.productDetails,
        brandName: rel.brandName,
        marketplace: rel.marketplace,
        dealType: rel.dealType,
        reviewType: rel.reviewType,
        productImage: rel.productImage || "",
        productLink: rel.productLink || "",
        totalSlots: rel.totalSlots,
        remainingSlots: rel.remainingSlots,
        createdAt: rel.createdAt,
        userRemarks: rel.userRemarks || "",
        mediatorRemarks: rel.mediatorRemarks || "",
        displayPayout: user.role === 'USER' ? undefined : relDisplayPayout,
        juhiCommission: rel.juhiCommission === undefined || rel.juhiCommission === null ? "N/A" : rel.juhiCommission
      };
    });

    const sanitizedDeal = {
      ...deal,
      commission: isAdmin ? (deal as any).commission : undefined,
      productImage: (deal as any).productImage || "",
      displayPayout: user.role === 'USER' ? undefined : displayPayout,
      juhiCommission: (deal as any).juhiCommission === undefined || (deal as any).juhiCommission === null ? "N/A" : (deal as any).juhiCommission,
      isSubscribed: Boolean((deal as any).notifySubscribers?.some((s: any) => s.toString() === user.id)),
      relatedDeals: sanitizedRelatedDeals
    };

    return NextResponse.json({ success: true, data: sanitizedDeal });
  } catch (error) {
    console.error('Fetch single deal error:', error);
    return NextResponse.json({ success: false, message: 'Failed to fetch deal details' }, { status: 500 });
  }
}

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions);
    if ((session?.user as any)?.role !== 'ADMIN') {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const { id } = params;
    const body = await req.json();
    await connectToDatabase();

    const oldDeal = await ActiveDeal.findById(id);
    if (!oldDeal) return NextResponse.json({ success: false, message: 'Deal not found' }, { status: 404 });

    // Handle Granular Stock Updates
    let finalBody: any = { ...body };

    const effectiveDealType = body.dealType !== undefined ? body.dealType : oldDeal.dealType;
    if (body.emptyBoxPayoutType !== undefined || body.dealType !== undefined) {
      if (effectiveDealType === "Empty Box") {
        const candidate = body.emptyBoxPayoutType !== undefined ? body.emptyBoxPayoutType : oldDeal.emptyBoxPayoutType;
        finalBody.emptyBoxPayoutType =
          candidate === "TOGETHER" || candidate === "SEPARATE" ? candidate : "NONE";
      } else {
        finalBody.emptyBoxPayoutType = "NONE";
      }
    }

    if (body.commission !== undefined) {
      finalBody.commission = parsePayoutValue(body.commission);
    }
    if (body.juhiCommission !== undefined) {
      finalBody.juhiCommission = parsePayoutValue(body.juhiCommission);
    }
    if (body.originalCommission !== undefined) {
      finalBody.originalCommission = parsePayoutValue(body.originalCommission);
    }
    if (body.assignedMediators !== undefined && Array.isArray(body.assignedMediators)) {
      finalBody.assignedMediators = body.assignedMediators.map((m: any) => ({
        ...m,
        commission: parsePayoutValue(m.commission)
      }));
    }
    
    if (body.reviewSlots !== undefined || body.ratingSlots !== undefined || body.onlyOrderSlots !== undefined) {
      const newReviewSlots = body.reviewSlots !== undefined ? parseInt(body.reviewSlots) : oldDeal.reviewSlots;
      const newRatingSlots = body.ratingSlots !== undefined ? parseInt(body.ratingSlots) : oldDeal.ratingSlots;
      const newOnlyOrderSlots = body.onlyOrderSlots !== undefined ? parseInt(body.onlyOrderSlots) : oldDeal.onlyOrderSlots;
      const newSubmittedSlots = body.submittedSlots !== undefined ? parseInt(body.submittedSlots) : oldDeal.submittedSlots;

      const reviewDelta = newReviewSlots - oldDeal.reviewSlots;
      const ratingDelta = newRatingSlots - oldDeal.ratingSlots;
      const onlyOrderDelta = newOnlyOrderSlots - oldDeal.onlyOrderSlots;
      const submittedDelta = newSubmittedSlots - oldDeal.submittedSlots;

      finalBody.reviewSlots = newReviewSlots;
      finalBody.remainingReview = Math.max(0, oldDeal.remainingReview + reviewDelta);
      
      finalBody.ratingSlots = newRatingSlots;
      finalBody.remainingRating = Math.max(0, oldDeal.remainingRating + ratingDelta);
      
      finalBody.onlyOrderSlots = newOnlyOrderSlots;
      finalBody.remainingOnly = Math.max(0, oldDeal.remainingOnly + onlyOrderDelta);

      finalBody.submittedSlots = newSubmittedSlots;
      finalBody.remainingSubmitted = Math.max(0, oldDeal.remainingSubmitted + submittedDelta);

      // Re-calculate Totals
      finalBody.totalSlots = finalBody.reviewSlots + finalBody.ratingSlots + finalBody.onlyOrderSlots + finalBody.submittedSlots;
      finalBody.remainingSlots = finalBody.remainingReview + finalBody.remainingRating + finalBody.remainingOnly + finalBody.remainingSubmitted;
    } else {
      // If none of the granular ones are present, use the old values
      finalBody.totalSlots = oldDeal.totalSlots;
      finalBody.remainingSlots = oldDeal.remainingSlots;
    }

    // Reactivate the deal automatically if it was archived but stocks were added
    if (!oldDeal.isActive && finalBody.remainingSlots > 0) {
      finalBody.isActive = true;
    }

    // 1. Sync global commission to all assigned mediators if commission is being updated
    if (body.commission !== undefined && oldDeal.assignedMediators) {
      const currentMediators = JSON.parse(JSON.stringify(oldDeal.assignedMediators));
      finalBody.assignedMediators = currentMediators.map((m: any) => ({
        ...m,
        commission: parsePayoutValue(body.commission)
      }));
    }

    const updatedDeal = await ActiveDeal.findByIdAndUpdate(
      id,
      { $set: finalBody },
      { new: true, runValidators: true }
    );

    // If stock was updated, sync total and segments with Brand registry
    if (finalBody.totalSlots !== undefined) {
      await Brand.findOneAndUpdate(
        { name: oldDeal.brandName, "productCodes.code": oldDeal.productCode },
        { $set: { 
            "productCodes.$.stock": finalBody.remainingSlots,
            "productCodes.$.stockReview": finalBody.remainingReview,
            "productCodes.$.stockRating": finalBody.remainingRating,
            "productCodes.$.stockOnly": finalBody.remainingOnly,
            "productCodes.$.stockSubmitted": finalBody.remainingSubmitted
        } }
      );
    }
    
    await invalidateDealsCache(); // Blocking/Awaited

    // Check if the deal was previously unavailable/sold-out and is now LIVE (active with stock > 0)
    const wasUnavailable = !oldDeal.isActive || (oldDeal.remainingSlots || 0) <= 0;
    const isNowLive = Boolean(updatedDeal && updatedDeal.isActive && (updatedDeal.remainingSlots || 0) > 0);
    if (wasUnavailable && isNowLive) {
      import('@/services/dealNotification.service').then(({ notifyDealSubscribers }) => {
        notifyDealSubscribers(updatedDeal);
      }).catch(err => console.error('Failed to notify deal subscribers:', err));
    }

    return NextResponse.json({ success: true, data: updatedDeal });
  } catch (error: any) {
    console.error('Deal update error:', error);
    return NextResponse.json({ success: false, message: 'Failed to update deal' }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions);
    if ((session?.user as any)?.role !== 'ADMIN') {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const mode = searchParams.get("mode") || "delete"; // default to delete

    await connectToDatabase();
    const deal = await ActiveDeal.findById(params.id);
    if (!deal) return NextResponse.json({ success: false, message: 'Deal not found' }, { status: 404 });

    if (mode === "archive") {
      // 1. Mark deal as inactive, but preserve the remaining stocks
      await ActiveDeal.findByIdAndUpdate(params.id, {
        $set: {
          isActive: false
        }
      });

      // (We no longer zero out the brand registry so the remaining stock is preserved upon restore)
    } else {
      // FULL DELETE MODE
      // 1. Remove from Brand Inventory entirely
      if (deal.brandName && deal.productCode) {
        await Brand.findOneAndUpdate(
          { name: new RegExp(`^${deal.brandName.trim()}$`, "i") },
          { $pull: { productCodes: { code: deal.productCode } } }
        );
      }

      // 2. Delete the deal record
      await ActiveDeal.findByIdAndDelete(params.id);
    }
    
    await invalidateDealsCache(); // Blocking/Awaited

    return NextResponse.json({ 
      success: true, 
      message: mode === "archive" ? 'Deal archived successfully' : 'Deal permanently removed from registry' 
    });
  } catch (error: any) {
    console.error('Deal delete/archive error:', error);
    return NextResponse.json({ success: false, message: 'Failed to process request' }, { status: 500 });
  }
}
